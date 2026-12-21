"""Saree-specific edit envelope and garment-only compositing."""
import cv2
import numpy as np
from PIL import Image


def drape_area(analysis, labels, clothing):
    """Allow a longer hem below the hips, including gaps between the legs."""
    from .vision import visible_saree_only
    if labels is None:
        raise ValueError("MASK_UNCERTAIN")
    if visible_saree_only(analysis):
        return clothing
    h, w = clothing.shape
    hips = analysis.pose[[23, 24]]
    waist = int(hips[:, 1].mean() * h)
    center = int(hips[:, 0].mean() * w)
    rows, cols = np.nonzero(clothing[waist:min(h, waist + max(4, h // 10))])
    if not rows.size:
        raise ValueError("MASK_UNCERTAIN")
    radius = max(int(np.percentile(abs(cols - center), 97)), int(.08 * w))
    lower = np.zeros_like(clothing, dtype=np.uint8)
    # Stop above footwear when ankles are visible. A crop may end mid-skirt.
    ankle = analysis.pose[[27, 28], 1]
    end = h if min(analysis.visibility[[27, 28]]) < .7 else min(h, int(h * ankle.mean()))
    if end <= waist:
        return clothing
    spread = int(radius * 1.22)
    cv2.fillConvexPoly(lower, np.array([
        [center-radius, waist], [center+radius, waist],
        [center+spread, end-1], [center-spread, end-1]], np.int32), 1)
    protected = np.isin(labels, [1, 2, 8, 9, 11, 12, 13, 15, 17])
    protected |= np.maximum(analysis.confidence[1], analysis.confidence[3]) > .12
    return (clothing | lower.astype(bool)) & ~protected


def fit_drape(aligned, area, clothing, generated_labels, generated, *, kurta=False):
    """Use only generated fabric. Keep original arm positions and background."""
    h, w = area.shape
    scale = min(w, h)
    cloth = np.isin(generated_labels, [3, 4] if kurta else [3, 4, 5, 6, 7, 10])
    cloth &= generated.confidence[4] > .34
    cloth &= np.max(generated.confidence[[1, 2, 3]], axis=0) < .25
    cloth &= area
    # Drop isolated fragments on the background before extending the skirt.
    _, components, stats, _ = cv2.connectedComponentsWithStats(cloth.astype(np.uint8))
    keep = stats[:, cv2.CC_STAT_AREA] >= max(12, int(h * w * .0006))
    if kurta:
        keep &= np.isin(np.arange(len(keep)), np.unique(components[clothing]))
    keep[0] = False
    cloth = keep[components]
    old = area & clothing
    if not old.any() or (old & cloth).sum() < old.sum() * .68:
        raise ValueError("ALIGNMENT_FAILED")
    # Candidate arms and grass can fall inside the old dress. Continue adjacent
    # fabric into these gaps by reflecting coordinates across the cloth edge.
    radius = max(1, round(scale * .002))
    core = cv2.erode(cloth.astype(np.uint8), np.ones((2*radius+1,)*2, np.uint8)).astype(bool)
    if not core.any():
        raise ValueError("ALIGNMENT_FAILED")
    distance, nearest = cv2.distanceTransformWithLabels(
        (~core).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    repair = old & ~core
    if np.any(repair & (distance > .11 * scale)):
        raise ValueError("ALIGNMENT_FAILED")
    pixels = np.array(aligned)
    y, x = np.nonzero(repair)
    cy, cx = np.nonzero(core)
    index = nearest[y, x] - 1
    sy, sx = cy[index], cx[index]
    ry, rx = np.clip(2*sy-y, 0, h-1), np.clip(2*sx-x, 0, w-1)
    ok = core[ry, rx]
    pixels[y, x] = pixels[np.where(ok, ry, sy), np.where(ok, rx, sx)]
    actual = (old | cloth) & area
    # Restrict sharpening to the generated textile, never the portrait.
    pixels = cv2.addWeighted(pixels, 1.32, cv2.GaussianBlur(pixels, (0, 0), 1.1), -.32, 0)
    return Image.fromarray(pixels), actual


def fabric_preview(person, fabric, analysis, area, clothing):
    """Retain the photographed silhouette and lighting when generation drifts."""
    source = np.asarray(person)
    scores = analysis.confidence
    mask = area & clothing & (scores[4] > .5)
    mask &= np.maximum(scores[2], scores[5]) < .22
    if mask.mean() < .02:
        raise ValueError("MASK_UNCERTAIN")
    x, y, w, h = cv2.boundingRect(mask.astype(np.uint8))
    region = mask[y:y+h, x:x+w]
    gray = cv2.cvtColor(source[y:y+h, x:x+w], cv2.COLOR_RGB2GRAY).astype(np.float32)
    # Normalized convolution prevents bright backgrounds bleeding into folds.
    weight = region.astype(np.float32)
    def smooth(radius):
        blur = lambda a: cv2.GaussianBlur(a, (0, 0), radius)
        return blur(gray * weight) / np.maximum(blur(weight), .001)

    detail = smooth(max(1., w / 320))
    broad = smooth(max(3., w / 40))
    mid = np.median(broad[region])
    light = np.clip(((broad + 18) / (mid + 18)) ** .55, .5, 1.32)
    light *= np.clip((detail + 24) / (broad + 24), .78, 1.18)
    # Bend the weave along local changes in the original fabric's shading.
    dy, dx = np.gradient(broad)
    v, u = np.indices((h, w), dtype=np.float32)
    u = (u + w * .014 * np.tanh(dx)) * ((fabric.width - 1) / w)
    v = (v + h * .008 * np.tanh(dy)) * ((fabric.height - 1) / h)
    sample = cv2.remap(np.asarray(fabric), u, v, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT_101)
    result = source.copy()
    result[y:y+h, x:x+w][region] = np.clip(sample[region] * light[region, None], 0, 255).astype(np.uint8)
    return Image.fromarray(result), mask


def kurta_area(analysis, labels, shirt):
    """Allow the generated hem to cover trousers, stopping above the knees."""
    from .vision import upper_crop
    if labels is None or upper_crop(analysis):
        return shirt
    h, w = shirt.shape
    pose = analysis.pose
    hip = pose[[23, 24]].mean(axis=0)
    shoulders = pose[[11, 12]]
    length = hip[1] - shoulders[:, 1].mean()
    knee = pose[[25, 26], 1].mean() if min(analysis.visibility[[25, 26]]) > .65 else hip[1] + length
    end = min(h, int((hip[1] + .86 * (knee - hip[1])) * h))
    start = max(0, int((hip[1] - .3 * length) * h))
    radius = int(abs(shoulders[0, 0] - shoulders[1, 0]) * w * .72)
    center = int(hip[0] * w)
    zone = np.zeros_like(shirt)
    if end > start:
        zone[start:end, max(0, center-radius):center+radius] = True
    zone &= np.isin(labels, [0, 3, 4, 5, 6, 7])
    zone &= np.max(analysis.confidence[[1, 2, 3, 5]], axis=0) < .2
    return shirt | zone
