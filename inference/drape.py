"""Saree-specific edit envelope and garment-only compositing."""
import cv2
import numpy as np
from PIL import Image


def drape_area(analysis, labels, clothing):
    """Allow a longer hem below the hips, including gaps between the legs."""
    from .vision import upper_crop
    if labels is None:
        raise ValueError("MASK_UNCERTAIN")
    if upper_crop(analysis):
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


def fit_drape(aligned, area, clothing, generated_labels, generated):
    """Use only generated fabric. Keep original arm positions and background."""
    h, w = area.shape
    scale = min(w, h)
    cloth = np.isin(generated_labels, [3, 4, 5, 6, 7, 10])
    cloth &= generated.confidence[4] > .34
    cloth &= np.max(generated.confidence[[1, 2, 3]], axis=0) < .25
    cloth &= area
    # Drop isolated fragments on the background before extending the skirt.
    _, components, stats, _ = cv2.connectedComponentsWithStats(cloth.astype(np.uint8))
    keep = stats[:, cv2.CC_STAT_AREA] >= max(12, int(h * w * .0006))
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
