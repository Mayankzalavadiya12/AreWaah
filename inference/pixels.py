"""Image validation and lossless protected-pixel composition."""
from io import BytesIO

import numpy as np
from PIL import Image, ImageOps, UnidentifiedImageError

MAX_BYTES = 10 * 1024 * 1024
MAX_PIXELS = 12_000_000


def decode_image(data: bytes) -> Image.Image:
    if not data or len(data) > MAX_BYTES:
        raise ValueError("INVALID_PHOTO")
    try:
        with Image.open(BytesIO(data)) as image:
            if image.format not in {"JPEG", "PNG", "WEBP"} or getattr(image, "n_frames", 1) != 1:
                raise ValueError("INVALID_PHOTO")
            if min(image.size) < 128 or image.width * image.height > MAX_PIXELS:
                raise ValueError("INVALID_PHOTO")
            image.load()
            return ImageOps.exif_transpose(image).convert("RGB")
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as exc:
        raise ValueError("INVALID_PHOTO") from exc


def compose_verified(original: Image.Image, candidate: Image.Image,
                     editable: np.ndarray, protected: np.ndarray) -> bytes:
    """Only call with independently verified masks and aligned candidate pixels."""
    if original.mode != "RGB" or candidate.mode != "RGB" or original.size != candidate.size:
        raise ValueError("ALIGNMENT_FAILED")
    shape = (original.height, original.width)
    if (editable.shape != shape or protected.shape != shape or
            editable.dtype != np.bool_ or protected.dtype != np.bool_ or
            not editable.any() or not protected.any() or np.any(editable & protected)):
        raise ValueError("MASK_UNCERTAIN")
    source = np.asarray(original)
    output = source.copy()
    output[editable] = np.asarray(candidate)[editable]
    stream = BytesIO()
    Image.fromarray(output).save(stream, format="PNG")
    data = stream.getvalue()
    with Image.open(BytesIO(data)) as reopened:
        if reopened.size != original.size or reopened.mode != "RGB":
            raise ValueError("FACE_PIXEL_CHECK_FAILED")
        if not np.array_equal(np.asarray(reopened)[protected], source[protected]):
            raise ValueError("FACE_PIXEL_CHECK_FAILED")
    return data
