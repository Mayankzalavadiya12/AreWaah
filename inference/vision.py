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


def usable_face(a: Analysis) -> bool:
    """Use facial landmarks only if they provide a reliable alignment anchor."""
    face = a.face
    if (face.ndim != 2 or face.shape[0] < 468 or face.shape[1] != 2 or
            not np.isfinite(face).all() or np.any(face < 0) or np.any(face > 1)):
        return False
    fw, fh = np.ptp(face, axis=0)
    left, right, nose = face[[33, 263, 1], 0]
    span = abs(right - left)
    return (.055 <= fw <= .55 and .055 <= fh <= .55 and span >= fw * .35
            and abs(nose - (left + right) / 2) <= span * .18
            and face[:, 1].max() < a.pose[[11, 12], 1].min())


def upper_crop(analysis: Analysis) -> bool:
    hips = analysis.pose[[23, 24], 1]
    return bool(np.all(hips >= .92) and
                (np.any(hips > 1) or np.any(analysis.visibility[[23, 24]] < .8)))


def visible_saree_only(analysis):
    """Use the existing silhouette when a drape hides arm or hip landmarks."""
    return (upper_crop(analysis) or np.any(analysis.visibility[[13, 14, 15, 16]] < .55)
            or np.any(analysis.visibility[[23, 24]] < .8))


def visible_bodice(analysis, labels, size, *, saree=False):
    """Restrict a waist-up preview to visible, shoulder-connected fabric."""
    import cv2
    width, height = size
    pose, scores = analysis.pose, analysis.confidence
    if labels is None or labels.shape != (height, width):
        raise ValueError("MASK_UNCERTAIN")
    left, right = pose[[11, 12]]
    if (np.min(analysis.visibility[[11, 12]]) < .8 or abs(left[0] - right[0]) < .15
            or max(left[1], right[1]) > .78):
        raise ValueError("MASK_UNCERTAIN")
    garment = np.isin(labels, [3, 4, 5, 10] if saree else [3, 4]) & (scores[4] > .55)
    garment &= np.max(scores[[1, 2, 3, 5]], axis=0) < .2
    cutoff = max(left[1], right[1]) + .04
    if usable_face(analysis):
        cutoff = analysis.face[:, 1].max() + .015
    garment[:int(np.ceil(cutoff * height))] = False
    guard = np.isin(labels, [1, 2, 9, 11, 13]) | (scores[1] > .12) | (scores[3] > .12)
    radius = max(2, int(min(size) * .009))
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * radius + 1,) * 2)
    garment[cv2.dilate(guard.astype(np.uint8), kernel) != 0] = False
    _, regions = cv2.connectedComponents(garment.astype(np.uint8))
    x0, x1 = sorted(int(p[0] * width) for p in (left, right))
    y = int(max(left[1], right[1]) * height)
    ids = regions[y:(height if saree else min(height, y + height // 4)), x0:x1]
    editable = garment & np.isin(regions, np.unique(ids[ids > 0]))
    if not .02 <= editable.mean() <= .75:
        raise ValueError("MASK_UNCERTAIN")
    return editable, ~editable


def propose_tops_masks(analysis: Analysis, size: tuple[int, int], labels=None, category="tops"):
    """Propose a narrow torso edit region. Reject missing or ambiguous evidence."""
    width, height = size
    face, pose, vis, scores = analysis.face, analysis.pose, analysis.visibility, analysis.confidence
    if (pose.shape != (33, 2) or vis.shape != (33,) or scores.shape != (6, height, width)
            or not all(np.isfinite(a).all() for a in (pose, vis, scores))
            or np.any(pose[[11, 12]] < 0) or np.any(pose[[11, 12]] > 1)):
        raise ValueError("MASK_UNCERTAIN")
    if category == "saree" and visible_saree_only(analysis):
        return visible_bodice(analysis, labels, size, saree=True)
    if upper_crop(analysis) and category in ("one-pieces", "tops"):
        return visible_bodice(analysis, labels, size)
    if category == "saree":
        category = "one-pieces"
    if np.any(pose[[23, 24]] < 0) or np.any(pose[[23, 24]] > 1):
        raise ValueError("MASK_UNCERTAIN")
    anchored = usable_face(analysis)
    if anchored:
        low, high = face.min(axis=0), face.max(axis=0)
        fw, fh = high - low
    if np.any(vis[[11, 12, 23, 24]] < .8):
        raise ValueError("MASK_UNCERTAIN")
    ls, rs, lh, rh = pose[[11, 12, 23, 24]]
    shoulder_y = min(ls[1], rs[1])
    hip_y = max(lh[1], rh[1])
    if hip_y - shoulder_y < .12 or abs(ls[0] - rs[0]) < (fw * .7 if anchored else .10):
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
    if labels is not None:
        # Expand beyond the torso only where both independent segmenters
        # agree on clothing. Exclude uncertain hands, hair and neck edges.
        if labels.shape != clothes.shape:
            raise ValueError("MASK_UNCERTAIN")
        if category not in ("tops", "bottoms", "one-pieces"):
            raise ValueError("UNSUPPORTED_STYLE")
        top = np.isin(labels, {"tops": [3, 4], "bottoms": [5, 6],
                               "one-pieces": [3, 4, 5, 6, 7]}[category])
        if category != "bottoms" and (top & editable).sum() < max(1, editable.sum() * .6):
            raise ValueError("MASK_UNCERTAIN")
        height_limit = min(height, int((hip_y + .12) * height))
        # Recover the shirt border lost to conservative erosion without
        # admitting pixels classified as face, hair, skin or accessories.
        near_top = cv2.dilate(top.astype(np.uint8), kernel).astype(bool)
        skin_or_hair = np.max(scores[[1, 2, 3, 5]], axis=0) > .3
        editable = near_top & (scores[4] > .22) & ~skin_or_hair
        if category != "tops":
            # A cropped dress can end above the knees. Require evidence of
            # clothing below the hips instead of depending on knee landmarks.
            if np.any(vis[[25, 26]] < .55):
                below = int((hip_y + .06) * height)
                if (top & clothes)[below:].sum() < .015 * height * width:
                    raise ValueError("MASK_UNCERTAIN")
            height_limit = height
        editable[height_limit:] = False
        if anchored:
            editable[:int((high[1] - fh * .15) * height)] = False
        # Keep only contiguous shirt regions anchored to the torso.
        _, components = cv2.connectedComponents(editable.astype(np.uint8))
        anchors = components[np.asarray(polygon, dtype=bool) & editable]
        if category != "tops":
            lower = np.zeros_like(editable)
            center = int((lh[0] + rh[0]) * .5 * width)
            radius = int(shoulder_span * .7)
            lower[int((hip_y - .06) * height):int((hip_y + .18) * height),
                  max(0, center-radius):center+radius] = True
            if (lower & editable).sum() < .005 * height * width:
                raise ValueError("MASK_UNCERTAIN")
            anchors = np.concatenate([anchors, components[lower & editable]])
        editable &= np.isin(components, np.unique(anchors))
        # The expanded outfit mask must never include bare arms or hands.
        editable[np.isin(labels, [1, 2, 9, 11, 12, 13, 14, 15, 17])] = False
    if not anchored:
        # Without a dependable face, lock the entire frame through both
        # shoulders, with an extra neck margin scaled to the torso.
        cutoff = max(ls[1], rs[1]) + .08 * (hip_y - shoulder_y)
        if labels is not None and len(face) >= 468 and np.isfinite(face).all():
            # Side-facing landmarks can fail the frontal check. Use the
            # lowest detected chin plus a margin to retain covered shoulders.
            chin = face[:, 1].max()
            if 0 < chin < shoulder_y and (labels == 1).any():
                cutoff = chin + .04 * (hip_y - shoulder_y)
        # On distant portraits a missing face anchor used to slice across
        # the chest. Admit shoulder cloth only with independent agreement.
        if labels is not None and category == "tops":
            band = np.arange(height)[:, None] < cutoff * height
            above = np.arange(height)[:, None] < (shoulder_y - .24 * (hip_y - shoulder_y)) * height
            verified = np.isin(labels, [3, 4]) & (scores[4] > .62)
            verified &= np.max(scores[[1, 2, 3, 5]], axis=0) < .18
            editable[above | (band & ~verified)] = False
        else:
            editable[:int(np.ceil(cutoff * height))] = False
        if labels is not None:
            editable[np.isin(labels, [1, 2, 9, 11, 13])] = False
        head = (scores[1] > .12) | (scores[3] > .12)
        editable[cv2.dilate(head.astype(np.uint8), kernel, iterations=3) != 0] = False
    else:
        # Protect an expanded head rectangle even when segmentation mislabels it.
        x0 = max(0, int((low[0] - fw * .45) * width))
        x1 = min(width, int((high[0] + fw * .45) * width) + 1)
        y0 = max(0, int((low[1] - fh * .8) * height))
        y1 = min(height, int((high[1] + fh * (.15 if labels is not None else .5)) * height) + 1)
        if labels is None:
            editable[y0:y1, x0:x1] = False
        else:
            outline = cv2.convexHull((face * [width, height]).astype(np.int32))
            face_mask = np.zeros_like(labels, dtype=np.uint8)
            cv2.fillConvexPoly(face_mask, outline, 1)
            guard = max(3, int(fw * width * .09))
            face_mask = cv2.dilate(face_mask, cv2.getStructuringElement(
                cv2.MORPH_ELLIPSE, (2 * guard + 1, 2 * guard + 1)))
            editable[(face_mask != 0) | np.isin(labels, [1, 2, 9, 11, 13])] = False
    if editable.sum() < width * height * .01 or editable.sum() > width * height * (.35 if category == "tops" else .65):
        raise ValueError("MASK_UNCERTAIN")
    # Every pixel outside the proposed garment region remains unchanged.
    return editable, ~editable


def validate_alignment(original: Analysis, candidate: Analysis):
    """Compare normalized geometry only. No facial identity embeddings are used."""
    anchored = usable_face(original) and candidate.face.shape[0] >= 468
    indices = [0, 11, 12, 13, 14, 23, 24, 25, 26] if anchored else [11, 12, 23, 24, 13, 14, 25, 26]
    visible = (original.visibility[indices] >= .8) & (candidate.visibility[indices] >= .8)
    if upper_crop(original):
        indices = [0, 11, 12, 13, 14, 15, 16] if anchored else [11, 12, 13, 14, 15, 16]
        visible = (original.visibility[indices] >= .8) & (candidate.visibility[indices] >= .8)
        if not visible[:3 if anchored else 2].all() or (not anchored and visible.sum() < 4):
            raise ValueError("ALIGNMENT_FAILED")
    elif not visible[:3 if anchored else 4].all() or visible.sum() < 5:
        raise ValueError("ALIGNMENT_FAILED")
    points = np.asarray(indices)[visible]
    offsets = original.pose[points] - candidate.pose[points]
    delta = np.linalg.norm(offsets, axis=1)
    # A drape changes the apparent width at the hips. For a cropped lower
    # body, verify pelvis centre, each axis and both wrists independently.
    if anchored and not upper_crop(original) and np.all(original.visibility[[25, 26]] < .55):
        required = [15, 16, 23, 24]
        if np.all(original.visibility[required] >= .8) and np.all(candidate.visibility[required] >= .8):
            shift = original.pose[required] - candidate.pose[required]
            hips = np.isin(points, [23, 24])
            if (np.linalg.norm(shift[2:].mean(axis=0)) <= .025 and
                    np.max(np.linalg.norm(shift[:2], axis=1)) <= .025):
                delta[hips] = np.max(np.abs(offsets[hips]), axis=1)
    if not np.isfinite(delta).all() or np.max(delta) > .035:
        raise ValueError("ALIGNMENT_FAILED")
    # Face geometry is a positioning check, not an identity check.
    anchors = [1, 33, 263, 152]
    if not anchored:
        return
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
        if len(faces) > 1 or len(poses) != 1:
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
            np.array([(p.x, p.y) for p in faces[0]]) if faces else np.empty((0, 2)),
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
