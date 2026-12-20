"""Conservative local vision checks for research candidates. No images are stored."""
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

from .pixels import compose_verified


@dataclass
class Analysis:
    face: np.ndarray
    pose: np.ndarray
    visibility: np.ndarray
    confidence: np.ndarray


def propose_tops_masks(analysis: Analysis, size: tuple[int, int]):
    """Propose a narrow torso edit region. Reject missing or ambiguous evidence."""
    width, height = size
    face, pose, vis, scores = analysis.face, analysis.pose, analysis.visibility, analysis.confidence
    if (face.ndim != 2 or face.shape[0] < 468 or pose.shape != (33, 2) or
            vis.shape != (33,) or scores.shape != (6, height, width) or
            not all(np.isfinite(a).all() for a in (face, pose, vis, scores)) or
            np.any(face < 0) or np.any(face > 1) or
            np.any(pose[[11, 12, 23, 24]] < 0) or np.any(pose[[11, 12, 23, 24]] > 1)):
        raise ValueError("MASK_UNCERTAIN")
    low, high = face.min(axis=0), face.max(axis=0)
    fw, fh = high - low
    if fw < .055 or fh < .055 or fw > .55 or fh > .55:
        raise ValueError("MASK_UNCERTAIN")
    # Eyes and nose must be consistent with a near-frontal face.
    eye_a, eye_b, nose = face[33], face[263], face[1]
    eye_span = abs(eye_b[0] - eye_a[0])
    if eye_span < fw * .35 or abs(nose[0] - (eye_a[0] + eye_b[0]) / 2) > eye_span * .18:
        raise ValueError("MASK_UNCERTAIN")
    if np.any(vis[[11, 12, 23, 24]] < .8):
        raise ValueError("MASK_UNCERTAIN")
    ls, rs, lh, rh = pose[[11, 12, 23, 24]]
    shoulder_y = min(ls[1], rs[1])
    hip_y = max(lh[1], rh[1])
    if shoulder_y <= high[1] or hip_y - shoulder_y < .12 or abs(ls[0] - rs[0]) < fw * .7:
        raise ValueError("MASK_UNCERTAIN")
    # The polygon excludes arms and the head. Segmentation further restricts
    # edits to high-confidence clothing, away from uncertain class boundaries.
    def xy(p):
        return (int(p[0] * width), int(p[1] * height))
    polygon = Image.new("L", size)
    lower_left, lower_right = ls * .2 + lh * .8, rs * .2 + rh * .8
    points = [ls * .9 + rs * .1, rs * .9 + ls * .1,
              lower_right * .9 + lower_left * .1, lower_left * .9 + lower_right * .1]
    ImageDraw.Draw(polygon).polygon([xy(p) for p in points], fill=1)
    clothes = (scores[4] >= .85) & (np.max(scores[[0, 1, 2, 3, 5]], axis=0) < .12)
    import cv2
    radius = max(2, int(min(size) * .006))
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (radius * 2 + 1, radius * 2 + 1))
    clothes = cv2.erode(clothes.astype(np.uint8), kernel).astype(bool)
    editable = np.asarray(polygon, dtype=bool) & clothes
    # Segmentation can misclassify hands as clothing. Protect each arm and
    # hand using pose geometry as an additional exclusion.
    exclusion = Image.new("L", size)
    draw = ImageDraw.Draw(exclusion)
    shoulder_span = np.linalg.norm((ls - rs) * np.array([width, height]))
    arm_radius = max(5, int(shoulder_span * .14))
    hand_radius = max(6, int(shoulder_span * .19))
    for shoulder, elbow, wrist, tips in ((11, 13, 15, (17, 19, 21)), (12, 14, 16, (18, 20, 22))):
        # Unknown arm positions near the torso cannot be safely protected.
        if np.any(vis[[elbow, wrist]] < .55):
            raise ValueError("MASK_UNCERTAIN")
        arm = [xy(pose[i]) for i in (shoulder, elbow, wrist)]
        draw.line(arm, fill=1, width=arm_radius * 2, joint="curve")
        hand = [xy(pose[i]) for i in (wrist, *tips)]
        draw.line(hand, fill=1, width=hand_radius * 2, joint="curve")
        for x, y in [*arm, *hand]:
            radius = hand_radius if (x, y) in hand else arm_radius
            draw.ellipse((x-radius, y-radius, x+radius, y+radius), fill=1)
    editable &= ~np.asarray(exclusion, dtype=bool)
    # Protect an expanded head rectangle even when segmentation mislabels it.
    x0 = max(0, int((low[0] - fw * .45) * width))
    x1 = min(width, int((high[0] + fw * .45) * width) + 1)
    y0 = max(0, int((low[1] - fh * .8) * height))
    y1 = min(height, int((high[1] + fh * .5) * height) + 1)
    editable[y0:y1, x0:x1] = False
    if editable.sum() < width * height * .01 or editable.sum() > width * height * .35:
        raise ValueError("MASK_UNCERTAIN")
    # Every pixel outside the proposed garment region remains unchanged.
    return editable, ~editable


def validate_alignment(original: Analysis, candidate: Analysis):
    """Compare normalized geometry only. No facial identity embeddings are used."""
    indices = [0, 11, 12, 13, 14, 23, 24, 25, 26]
    visible = (original.visibility[indices] >= .8) & (candidate.visibility[indices] >= .8)
    if not visible[0:3].all() or visible.sum() < 5:
        raise ValueError("ALIGNMENT_FAILED")
    delta = np.linalg.norm(original.pose[indices][visible] - candidate.pose[indices][visible], axis=1)
    if not np.isfinite(delta).all() or np.max(delta) > .035:
        raise ValueError("ALIGNMENT_FAILED")
    # Face geometry is a positioning check, not an identity check.
    anchors = [1, 33, 263, 152]
    if original.face.shape[0] < 468 or candidate.face.shape[0] < 468:
        raise ValueError("ALIGNMENT_FAILED")
    face_delta = np.linalg.norm(original.face[anchors] - candidate.face[anchors], axis=1)
    if not np.isfinite(face_delta).all() or np.max(face_delta) > .025:
        raise ValueError("ALIGNMENT_FAILED")


class MediaPipeAnalyzer:
    """Load explicitly provisioned local model files. Never downloads models."""
    def __init__(self, model_dir: Path):
        import mediapipe as mp
        self.mp = mp
        vision = mp.tasks.vision
        base = mp.tasks.BaseOptions
        paths = [model_dir / name for name in (
            "face_landmarker.task", "pose_landmarker_lite.task", "selfie_multiclass_256x256.tflite")]
        if not all(path.is_file() for path in paths):
            raise ValueError("VISION_MODELS_MISSING")
        def options(path):
            return base(model_asset_path=str(path), delegate=base.Delegate.CPU)
        self.face = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(
            base_options=options(paths[0]), num_faces=2))
        try:
            self.pose = vision.PoseLandmarker.create_from_options(vision.PoseLandmarkerOptions(
                base_options=options(paths[1]), num_poses=2))
            self.segment = vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(
                base_options=options(paths[2]), output_confidence_masks=True))
            if self.segment.labels != ["background", "hair", "body-skin", "face-skin", "clothes", "others"]:
                raise ValueError("UNEXPECTED_SEGMENTATION_LABELS")
        except Exception:
            self.close()
            raise

    def close(self):
        for name in ("face", "pose", "segment"):
            resource = getattr(self, name, None)
            if resource is not None:
                resource.close()

    def analyze(self, image: Image.Image) -> Analysis:
        # Downsample inference only. Coordinates are normalized to the original.
        small = image.convert("RGB")
        small.thumbnail((1024, 1024))
        frame = self.mp.Image(image_format=self.mp.ImageFormat.SRGB, data=np.asarray(small).copy())
        faces = self.face.detect(frame).face_landmarks
        poses = self.pose.detect(frame).pose_landmarks
        if len(faces) != 1 or len(poses) != 1:
            raise ValueError("MASK_UNCERTAIN")
        result = self.segment.segment(frame)
        if len(result.confidence_masks or []) != 6:
            raise ValueError("MASK_UNCERTAIN")
        masks = []
        for mask in result.confidence_masks:
            array = np.asarray(mask.numpy_view()).squeeze().copy()
            resized = Image.fromarray(array.astype(np.float32)).resize(image.size, Image.Resampling.BILINEAR)
            masks.append(np.asarray(resized))
        return Analysis(
            np.array([(p.x, p.y) for p in faces[0]]),
            np.array([(p.x, p.y) for p in poses[0]]),
            np.array([p.visibility if p.visibility is not None else 0 for p in poses[0]]),
            np.stack(masks),
        )


def research_composite(original: Image.Image, candidate: Image.Image, analyzer: MediaPipeAnalyzer):
    """Produce a research PNG and mask only after geometric checks. Requires review."""
    if abs(original.width / original.height - candidate.width / candidate.height) > .01:
        raise ValueError("ALIGNMENT_FAILED")
    original_analysis = analyzer.analyze(original)
    editable, protected = propose_tops_masks(original_analysis, original.size)
    validate_alignment(original_analysis, analyzer.analyze(candidate))
    aligned = candidate.convert("RGB").resize(original.size, Image.Resampling.LANCZOS)
    return compose_verified(original, aligned, editable, protected), editable


def mask_overlay(image: Image.Image, editable: np.ndarray) -> Image.Image:
    """Overlay the proposed edit area for human review."""
    if editable.shape != (image.height, image.width):
        raise ValueError("MASK_UNCERTAIN")
    pixels = np.asarray(image.convert("RGB")).copy()
    pixels[editable] = (pixels[editable] * .65 + np.array([255, 80, 50]) * .35).astype(np.uint8)
    return Image.fromarray(pixels)
