"""Geometry tests use synthetic arrays, not customer photos."""
import numpy as np
import pytest
from PIL import Image

from inference.vision import Analysis, mask_overlay, propose_tops_masks, validate_alignment


def example():
    face = np.tile([.5, .18], (478, 1))
    face[0], face[2] = [.4, .1], [.6, .25]
    face[33], face[263], face[1], face[152] = [.45, .16], [.55, .16], [.5, .18], [.5, .25]
    pose = np.full((33, 2), .5)
    pose[[0, 11, 12, 13, 14, 23, 24, 25, 26]] = [
        [.5, .18], [.25, .35], [.75, .35], [.2, .5], [.8, .5],
        [.35, .7], [.65, .7], [.4, .9], [.6, .9]]
    scores = np.full((6, 256, 256), .001, dtype=np.float32)
    scores[4] = .99
    return Analysis(face, pose, np.ones(33), scores)


def test_mask_excludes_head_and_uncertain_pixels():
    data = example()
    data.confidence[1, 120:150, 120:150] = .9
    edit, protected = propose_tops_masks(data, (256, 256))
    assert edit.any() and not (edit & protected).any() and (edit | protected).all()
    assert not edit[:80].any() and not edit[120:150, 120:150].any()
    assert mask_overlay(Image.new("RGB", (256, 256)), edit).size == (256, 256)


def test_rejects_low_visibility_and_uncertain_clothing():
    data = example()
    data.visibility[11] = .2
    with pytest.raises(ValueError, match="MASK_UNCERTAIN"):
        propose_tops_masks(data, (256, 256))
    data = example()
    data.confidence[4] = .3
    with pytest.raises(ValueError, match="MASK_UNCERTAIN"):
        propose_tops_masks(data, (256, 256))


def test_alignment_rejects_shifted_candidate():
    original, candidate = example(), example()
    validate_alignment(original, candidate)
    candidate.pose += .08
    with pytest.raises(ValueError, match="ALIGNMENT_FAILED"):
        validate_alignment(original, candidate)
    candidate = example()
    candidate.face[1, 0] += .06
    with pytest.raises(ValueError, match="ALIGNMENT_FAILED"):
        validate_alignment(original, candidate)


def test_blurred_face_locks_entire_head_and_uses_body_alignment():
    original, candidate = example(), example()
    original.face = np.empty((0, 2))
    original.visibility[0] = 0
    candidate.pose[0] += .2
    validate_alignment(original, candidate)
    labels = np.zeros((256, 256), dtype=int)
    labels[70:185, 55:200] = 3
    labels[110:130, 110:130] = 2
    edit, protected = propose_tops_masks(original, (256, 256), labels)
    assert edit.any() and protected[:97].all()
    assert protected[110:130, 110:130].all()
    candidate.pose[23, 0] += .08
    with pytest.raises(ValueError, match='ALIGNMENT_FAILED'):
        validate_alignment(original, candidate)
    original.visibility[12] = .1
    with pytest.raises(ValueError, match='MASK_UNCERTAIN'):
        propose_tops_masks(original, (256, 256), labels)
