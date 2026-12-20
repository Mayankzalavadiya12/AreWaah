"""Synthetic, in-memory tests. No model, network or cloud accounts are used."""
from io import BytesIO
from functools import partial
from pathlib import Path
import sys
import types
import time
import tempfile
from uuid import uuid4

from anyio.from_thread import start_blocking_portal
import httpx
import numpy as np
from PIL import Image
import pytest

from inference.api import create_app
from inference.catalog import catalog_path
from inference.jobs import JobError, JobStore
from inference.pixels import compose_verified, decode_image, protected_pixels_equal

ORIGIN = {"Origin": "http://127.0.0.1:5173"}


class Client:
    """Exercise ASGI directly without Starlette's deprecated httpx test client."""
    def __init__(self, app):
        self.app = app

    def __enter__(self):
        self.portal_context = start_blocking_portal()
        self.portal = self.portal_context.__enter__()
        self.lifespan = self.app.router.lifespan_context(self.app)
        self.portal.call(self.lifespan.__aenter__)
        self.client = httpx.AsyncClient(transport=httpx.ASGITransport(app=self.app), base_url="http://test")
        return self

    def __exit__(self, *args):
        self.portal.call(self.client.aclose)
        self.portal.call(self.lifespan.__aexit__, *args)
        return self.portal_context.__exit__(*args)

    def get(self, path, **kwargs):
        return self.portal.call(partial(self.client.get, path, **kwargs))

    def post(self, path, **kwargs):
        return self.portal.call(partial(self.client.post, path, **kwargs))

    def delete(self, path, **kwargs):
        return self.portal.call(partial(self.client.delete, path, **kwargs))


def png(color="red"):
    out = BytesIO()
    Image.new("RGB", (128, 128), color).save(out, "PNG")
    return out.getvalue()


class TestRenderer:
    __test__ = False
    categories = ("tops",)

    def render(self, person, garment, category):
        mask = np.zeros((person.height, person.width), dtype=bool)
        mask[64:] = True
        return compose_verified(person, garment, mask, ~mask)


def submit(client, session, **overrides):
    data = {"type": "ready-made", "style": "Standard", "category": "tops",
            "request_id": str(uuid4()), "consent": "true", **overrides}
    return client.post("/v1/try-on", headers={**ORIGIN, "X-Session-Token": session},
                       data=data, files={"person": ("person.png", png(), "image/png"),
                                         "garment": ("garment.png", png("blue"), "image/png")})


def test_disabled_and_origin_guard():
    with Client(create_app()) as client:
        assert client.get("/v1/capabilities").json()["enabled"] is False
        assert client.post("/v1/session", headers=ORIGIN).status_code == 503
        assert client.post("/v1/session").status_code == 403


def test_paid_provider_is_rejected_by_project_policy(monkeypatch):
    monkeypatch.setenv("ENABLE_PAID_PROVIDERS", "true")
    monkeypatch.setenv("FIREBASE_PROJECT_ID", "arewaah")
    with pytest.raises(RuntimeError, match="disabled by project policy"):
        create_app()


def test_paid_provider_must_be_explicitly_false(monkeypatch):
    monkeypatch.setenv("ENABLE_PAID_PROVIDERS", "yes")
    with pytest.raises(RuntimeError, match="disabled by project policy"):
        create_app()


def test_local_provider_fails_closed_without_compatible_gpu(monkeypatch):
    with tempfile.TemporaryDirectory() as directory:
        weights = Path(directory)
        (weights / "model.safetensors").touch()
        (weights / "dwpose").mkdir()
        (weights / "dwpose/yolox_l.onnx").touch()
        (weights / "dwpose/dw-ll_ucoco_384.onnx").touch()
        fake_torch = types.SimpleNamespace(cuda=types.SimpleNamespace(is_available=lambda: False))
        monkeypatch.setitem(sys.modules, "torch", fake_torch)
        monkeypatch.setenv("ENABLE_PAID_PROVIDERS", "false")
        monkeypatch.setenv("AREWAAH_LOCAL_PROVIDER", "fashn-vton-1.5")
        monkeypatch.setenv("AREWAAH_LOCAL_MODEL_DIR", directory)
        monkeypatch.setenv("FIREBASE_PROJECT_ID", "arewaah")
        with pytest.raises(RuntimeError, match="GPU_UNAVAILABLE"):
            create_app()


def test_private_job_and_quota():
    with Client(create_app(renderer=TestRenderer())) as client:
        session = client.post("/v1/session", headers=ORIGIN).json()["token"]
        assert submit(client, session, consent="false").status_code == 400
        assert submit(client, session, type="saree").status_code == 422
        assert submit(client, "wrong").status_code == 403
        for _ in range(3):
            response = submit(client, session)
            assert response.status_code == 202
            job = response.json()
            path = "/v1/jobs/" + job["job_id"]
            auth = {"Authorization": "Bearer " + job["token"]}
            assert client.get(path, headers={"Authorization": "Bearer wrong"}).status_code == 404
            for _ in range(100):
                state = client.get(path, headers=auth).json()["state"]
                if state != "running":
                    break
                time.sleep(.01)
            assert state == "complete"
            result = client.get(path + "/result", headers=auth)
            assert result.headers["cache-control"] == "no-store"
            assert decode_image(result.content).getpixel((10, 10)) == (255, 0, 0)
            assert decode_image(result.content).getpixel((10, 100)) == (0, 0, 255)
            assert client.delete(path, headers={**ORIGIN, **auth}).status_code == 204
            assert client.get(path, headers=auth).status_code == 404
        assert submit(client, session).status_code == 429
        assert client.post("/v1/session", headers=ORIGIN).status_code == 429


def test_mask_and_catalog_validation():
    image = decode_image(png())
    mask = np.ones((128, 128), dtype=bool)
    with pytest.raises(ValueError, match="MASK_UNCERTAIN"):
        compose_verified(image, image, mask, mask)
    with pytest.raises(ValueError, match="ALIGNMENT_FAILED"):
        compose_verified(image, Image.new("RGB", (256, 128)), mask, ~mask)
    with pytest.raises(ValueError, match="INVALID_PHOTO"):
        decode_image(b"not an image")
    slug = "a" * 40
    document = {"active": True, "ownerUid": "merchant",
                "imageUrl": f"supabase://arewaah-catalog/merchants/merchant/catalog/{slug}.webp"}
    assert catalog_path(document, slug).endswith(slug + ".webp")
    with pytest.raises(ValueError, match="LINK_REVOKED"):
        catalog_path({**document, "active": False}, slug)
    with pytest.raises(ValueError, match="INVALID_LINK"):
        catalog_path({**document, "imageUrl": "https://example.com/private"}, slug)


def test_strict_protected_region_pixel_lock_round_trip():
    # Synthetic image with a face-like protected region and garment-only edit.
    yy, xx = np.mgrid[:128, :128]
    original = np.zeros((128, 128, 3), dtype=np.uint8)
    original[:] = (44, 90, 130)
    face = ((xx - 64) ** 2 + (yy - 32) ** 2) <= 18 ** 2
    original[face] = (220, 170, 130)
    source = Image.fromarray(original, "RGB")
    candidate = Image.new("RGB", source.size, (20, 210, 70))
    editable = np.zeros((128, 128), dtype=bool)
    editable[62:116, 30:99] = True
    protected = ~editable

    data = compose_verified(source, candidate, editable, protected)
    exported = decode_image(data)
    assert protected_pixels_equal(source, exported, protected)
    assert np.array_equal(np.asarray(source)[protected], np.asarray(exported)[protected])
    assert exported.getpixel((64, 32)) == source.getpixel((64, 32))
    assert exported.getpixel((64, 80)) == (20, 210, 70)

    tampered = exported.copy()
    tampered.putpixel((64, 32), (0, 0, 0))
    assert not protected_pixels_equal(source, tampered, protected)


def test_strict_pixel_lock_rejects_incomplete_mask_partition():
    source = Image.new("RGB", (128, 128), "white")
    editable = np.zeros((128, 128), dtype=bool)
    editable[60:, :] = True
    protected = ~editable
    protected[0, 0] = False
    with pytest.raises(ValueError, match="MASK_UNCERTAIN"):
        compose_verified(source, Image.new("RGB", source.size, "black"), editable, protected)


def test_expiry():
    now = [1000.0]
    store = JobStore(clock=lambda: now[0])
    token = store.session("address")
    now[0] += 901
    with pytest.raises(JobError) as error:
        store.submit(token, "address", lambda: png())
    assert error.value.code == "INVALID_SESSION"
    store.close()
