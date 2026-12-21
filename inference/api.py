"""Private inference API. Rendering is disabled until a verified renderer is installed."""
import asyncio
from contextlib import asynccontextmanager, suppress
import hashlib
import hmac
import os
import secrets
from typing import Protocol
from uuid import UUID

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel, ValidationError
from starlette.datastructures import UploadFile
from starlette.formparsers import MultiPartParser

from .catalog import FirebaseCatalog
from .jobs import JobError, JobStore
from .pixels import MAX_BYTES, decode_image

# Starlette otherwise spills larger uploads to disk. The request limit below
# is smaller than this threshold, so portrait bytes stay in memory.
MultiPartParser.spool_max_size = 24 * 1024 * 1024
MAX_REQUEST = 22 * 1024 * 1024
ERRORS = {"INVALID_PHOTO", "LINK_REVOKED", "INVALID_LINK", "UNSUPPORTED_STYLE",
          "MASK_UNCERTAIN", "ALIGNMENT_FAILED", "FACE_PIXEL_CHECK_FAILED"}


class VerifiedRenderer(Protocol):
    """An audited renderer must return a lossless PNG after all safety checks."""
    categories: tuple[str, ...]

    def render(self, person, garment, category: str) -> bytes: ...


class TrialRequest(BaseModel):
    type: str
    style: str
    category: str
    request_id: UUID
    consent: bool
    slug: str | None = None
    neckline: str | None = None
    sleeve: str | None = None


class LimitsMiddleware:
    def __init__(self, app, origins: set[str]):
        self.app, self.origins = app, origins
        self.slots = asyncio.Semaphore(4)

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        headers = dict(scope["headers"])
        method = scope["method"]
        if method in {"POST", "DELETE"}:
            origin = headers.get(b"origin", b"").decode("latin1")
            if origin not in self.origins:
                return await JSONResponse({"detail": "ORIGIN_DENIED"}, 403)(scope, receive, send)
        if method != "POST":
            return await self.app(scope, receive, send)
        try:
            size = int(headers.get(b"content-length", b"0"))
        except ValueError:
            size = -1
        if size < 0 or size > MAX_REQUEST:
            return await JSONResponse({"detail": "REQUEST_TOO_LARGE"}, 413)(scope, receive, send)
        if scope["path"] in {"/v1/try-on", "/v1/mask"} and b"content-length" not in headers:
            return await JSONResponse({"detail": "LENGTH_REQUIRED"}, 411)(scope, receive, send)
        if self.slots.locked():
            return await JSONResponse({"detail": "ENGINE_BUSY"}, 429)(scope, receive, send)
        async with self.slots:
            count = 0
            async def limited_receive():
                nonlocal count
                message = await receive()
                count += len(message.get("body", b""))
                if count > MAX_REQUEST:
                    raise HTTPException(413, "REQUEST_TOO_LARGE")
                return message
            await self.app(scope, limited_receive, send)


def create_app(renderer: VerifiedRenderer | None = None, catalog=None,
               store: JobStore | None = None, origins: set[str] | None = None):
    from fastapi.middleware.cors import CORSMiddleware

    paid_enabled = os.environ.get("ENABLE_PAID_PROVIDERS", "false").lower()
    if paid_enabled != "false":
        raise RuntimeError("Paid provider activation is disabled by project policy.")
    if os.environ.get("FIREBASE_PROJECT_ID", "arewaah") != "arewaah":
        raise RuntimeError("Only the arewaah Firebase project is permitted.")
    if renderer is None:
        local_provider_name = os.environ.get("AREWAAH_LOCAL_PROVIDER", "").strip().lower()
        if local_provider_name:
            model_dir = os.environ.get("AREWAAH_LOCAL_MODEL_DIR", "")
            if not model_dir:
                raise RuntimeError("AREWAAH_LOCAL_MODEL_DIR is required for a local provider.")
            vision_dir = os.environ.get("AREWAAH_VISION_MODELS", "inference/weights/vision")
            from pathlib import Path
            from .providers import FaceLockedCandidateRenderer, LocalFashnProvider, LocalQwenImageEditProvider
            from .vision import MediaPipeAnalyzer
            if local_provider_name == "fashn-vton-1.5":
                provider = LocalFashnProvider(Path(model_dir))
            elif local_provider_name == "qwen-image-edit-2509":
                provider = LocalQwenImageEditProvider(Path(model_dir))
            else:
                raise RuntimeError("Unsupported AREWAAH_LOCAL_PROVIDER.")
            try:
                provider.validate_runtime()
            except (ImportError, ValueError) as exc:
                raise RuntimeError(f"Local model runtime is unavailable: {exc}") from None
            analyzer = MediaPipeAnalyzer(Path(vision_dir))
            renderer = FaceLockedCandidateRenderer(provider, analyzer)
    origins = origins or {"http://127.0.0.1:5173", "http://localhost:5173"}
    if catalog is None and os.environ.get("AREWAAH_PUBLIC_CATALOG") == "true":
        catalog = FirebaseCatalog("https://rbnliqvuydqpgbobfbhk.supabase.co")
    activity = None
    if os.getenv("AREWAAH_ACTIVITY_DB"):
        from .activity import Activity
        activity = Activity(os.environ["AREWAAH_ACTIVITY_DB"])
    shop = None
    if os.environ.get("AREWAAH_LOCAL_SHOP") == "true":
        from .local_shop import LocalShop
        shop = LocalShop(catalog)
        catalog = shop
    store = store or JobStore()
    address_key = secrets.token_bytes(32)

    @asynccontextmanager
    async def lifespan(_app):
        async def prune():
            while True:
                await asyncio.sleep(15)
                store.prune()
                if shop:
                    shop.prune()
        async def sync_activity():
            import time
            while True:
                try:
                    if time.monotonic() >= activity.next_scan:
                        try:
                            await asyncio.to_thread(activity.reconcile)
                        except Exception:
                            import logging
                            logging.warning("Firebase account scan pending.")
                    await asyncio.to_thread(activity.sync)
                except Exception:
                    import logging
                    logging.warning("Merchant sync pending. Check Firestore credentials.")
                await asyncio.sleep(30)
        sync = asyncio.create_task(sync_activity()) if activity and activity.cloud else None
        task = asyncio.create_task(prune())
        yield
        if sync:
            sync.cancel()
            with suppress(asyncio.CancelledError):
                await sync
        task.cancel()
        with suppress(asyncio.CancelledError):
            await task
        store.close()
        analyzer = getattr(renderer, "analyzer", None)
        if analyzer is not None:
            analyzer.close()
        provider = getattr(renderer, "provider", None)
        client = getattr(provider, "client", None)
        if client is not None:
            client.close()

    app = FastAPI(title="AreyWaah inference", lifespan=lifespan, docs_url=None,
                  redoc_url=None, openapi_url=None)
    if activity:
        activity.mount(app)
    if shop:
        shop.mount(app)
    app.add_middleware(LimitsMiddleware, origins=origins)
    app.add_middleware(CORSMiddleware, allow_origins=list(origins),
                       allow_methods=["GET", "POST", "DELETE"],
                       allow_headers=["Authorization", "Content-Type", "X-Session-Token"],
                       expose_headers=["X-Mask-Confirmation"], allow_credentials=False)

    @app.exception_handler(JobError)
    async def job_error(_request, exc):
        return JSONResponse({"detail": exc.code}, exc.status, headers={"Cache-Control": "no-store"})

    @app.middleware("http")
    async def no_store(request, call_next):
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        return response

    def address(request):
        # The server must run without trusting arbitrary forwarded headers.
        host = request.client.host if request.client else "unknown"
        return hmac.new(address_key, host.encode(), hashlib.sha256).hexdigest()

    def bearer(request):
        value = request.headers.get("authorization", "")
        if not value.startswith("Bearer ") or len(value) > 200:
            raise JobError("JOB_NOT_FOUND", 404)
        return value[7:]

    @app.get("/health")
    def health():
        return {"status": "ok"}

    @app.get("/v1/capabilities")
    def capabilities():
        return {"enabled": renderer is not None, "categories": list(renderer.categories) if renderer else [],
                "types": ["ready-made"] if renderer else [], "max_concurrent": 1}

    @app.post("/v1/session")
    def session(request: Request):
        if renderer is None:
            raise HTTPException(503, "PROVIDER_NOT_CONFIGURED")
        return {"token": store.session(address(request)), "expires_in": 900}

    @app.post("/v1/category")
    async def category_hint(request: Request):
        if not shop or not hasattr(renderer, "suggest_category") or request.client.host != "127.0.0.1":
            raise HTTPException(404, "UNAVAILABLE")
        async with request.form(max_files=1, max_fields=0) as form:
            file = form.get("garment")
            if not isinstance(file, UploadFile):
                raise HTTPException(422, "INVALID_PHOTO")
            raw = await file.read(MAX_BYTES + 1)
        try:
            image = await asyncio.to_thread(decode_image, raw)
            return {"category": await asyncio.to_thread(renderer.suggest_category, image)}
        except ValueError:
            raise HTTPException(422, "INVALID_PHOTO") from None

    @app.post("/v1/mask")
    async def preview_mask(request: Request):
        if not hasattr(renderer, "preview_mask"):
            raise HTTPException(503, "PROVIDER_NOT_CONFIGURED")
        store.check_request(request.headers.get("x-session-token", ""), address(request))
        async with request.form(max_files=1, max_fields=2, max_part_size=4096) as form:
            if form.get("consent") != "true":
                raise HTTPException(400, "CONSENT_REQUIRED")
            category = form.get("category", "tops")
            if not isinstance(category, str) or {"saree": "one-pieces", "kurta": "tops"}.get(category, category) not in renderer.categories:
                raise HTTPException(422, "UNSUPPORTED_STYLE")
            photo = form.get("person")
            if not isinstance(photo, UploadFile):
                raise HTTPException(422, "INVALID_PHOTO")
            raw = await photo.read(MAX_BYTES + 1)
        try:
            person = await asyncio.to_thread(decode_image, raw)
            overlay, signature = await asyncio.to_thread(renderer.preview_mask, person, category)
        except ValueError as exc:
            raise HTTPException(422, str(exc) if str(exc) in ERRORS else "MASK_UNCERTAIN") from None
        confirmation = hmac.new(address_key, (request.headers["x-session-token"] + signature).encode(), hashlib.sha256)
        return Response(overlay, media_type="image/png",
                        headers={"X-Mask-Confirmation": signature + "." + confirmation.hexdigest()})

    @app.post("/v1/try-on", status_code=202)
    async def try_on(request: Request):
        if renderer is None:
            raise HTTPException(503, "PROVIDER_NOT_CONFIGURED")
        token = request.headers.get("x-session-token", "")
        store.check_request(token, address(request))
        async with request.form(max_files=4, max_fields=9, max_part_size=4096) as form:
            confirmation = form.get("confirmation", "")
            if hasattr(renderer, "preview_mask"):
                if not isinstance(confirmation, str) or len(confirmation) != 129:
                    raise HTTPException(422, "MASK_UNCERTAIN")
                signature, _, proof = confirmation.partition(".")
                expected = hmac.new(address_key, (token + signature).encode(), hashlib.sha256).hexdigest()
                if not proof.isascii() or not hmac.compare_digest(proof, expected):
                    raise HTTPException(422, "MASK_UNCERTAIN")
            quality = form.get("quality", "quality")
            if quality not in ("fast", "quality"):
                raise HTTPException(400, "INVALID_REQUEST")
            allowed = {"quality", "confirmation", "person", "garment", "type", "style", "category", "request_id", "consent", "slug", "neckline", "sleeve", "pallu", "blouse", "fabric"}
            if set(form) - allowed or any(len(form.getlist(k)) != 1 for k in form):
                raise HTTPException(400, "INVALID_REQUEST")
            try:
                meta = TrialRequest.model_validate({k: form.get(k) for k in
                    ("type", "style", "category", "request_id", "consent", "slug", "neckline", "sleeve")})
            except ValidationError:
                raise HTTPException(400, "INVALID_REQUEST") from None
            if not meta.consent:
                raise HTTPException(400, "CONSENT_REQUIRED")
            saree = meta.type == "saree" and meta.category == "one-pieces" and not meta.slug
            kurta = meta.type == "fabric" and meta.category == "tops" and meta.style == "Kurta" and not meta.slug
            if (not (kurta or ((meta.type == "ready-made" or saree) and meta.style == "Standard")) or meta.category not in renderer.categories
                or meta.neckline or meta.sleeve or form.get("pallu") or form.get("blouse")):
                raise HTTPException(422, "UNSUPPORTED_STYLE")
            person_file, garment_file = form.get("person"), form.get("garment")
            if not isinstance(person_file, UploadFile) or (meta.slug and garment_file is not None):
                raise HTTPException(400, "INVALID_REQUEST")
            if not meta.slug and not isinstance(garment_file, UploadFile):
                raise HTTPException(400, "INVALID_REQUEST")
            fabric_file = form.get("fabric")
            if fabric_file is not None and (not saree or not isinstance(fabric_file, UploadFile)):
                raise HTTPException(400, "INVALID_REQUEST")
            fabric_data = await fabric_file.read(MAX_BYTES + 1) if fabric_file else None
            person_data = await person_file.read(MAX_BYTES + 1)
            garment_data = await garment_file.read(MAX_BYTES + 1) if isinstance(garment_file, UploadFile) else None
        owner = None
        if activity and not meta.slug and request.headers.get("authorization"):
            from .activity import identity
            owner = (await asyncio.to_thread(identity, request))["sub"]
        if meta.slug:
            if catalog is None:
                raise HTTPException(503, "CATALOG_NOT_CONFIGURED")
            try:
                args = (meta.slug, meta.type, meta.style, meta.category)
                if activity:
                    garment_data, owner = await asyncio.to_thread(catalog.resolve_owned, *args)
                else:
                    garment_data = await asyncio.to_thread(catalog.resolve, *args)
            except ValueError as exc:
                raise HTTPException(422, str(exc) if str(exc) in ERRORS else "INVALID_LINK") from None
            except Exception:
                raise HTTPException(503, "CATALOG_UNAVAILABLE") from None
        try:
            fabric = decode_image(fabric_data) if fabric_data is not None else None
            person, garment = decode_image(person_data), decode_image(garment_data or b"")
        except ValueError:
            raise HTTPException(422, "INVALID_PHOTO") from None
        def render(report):
            report(3)
            if hasattr(renderer, "preview_mask"):
                return renderer.render(person, garment, "saree" if saree else "kurta" if kurta else meta.category, signature, quality, report,
                                       **({"fabric": fabric} if fabric is not None else {}))
            return renderer.render(person, garment, meta.category)
        def completed(job_id):
            if activity and owner:
                activity.record(owner, "image", job_id, meta.slug or "")
        job_id, job_token = store.submit(token, address(request), render, tracked=True, on_success=completed)
        return {"job_id": job_id, "token": job_token, "state": "running"}

    @app.get("/v1/jobs/{job_id}")
    def status(job_id: str, request: Request):
        return store.status(job_id, bearer(request))

    @app.get("/v1/jobs/{job_id}/result")
    def result(job_id: str, request: Request):
        return Response(store.result(job_id, bearer(request)), media_type="image/png")

    @app.delete("/v1/jobs/{job_id}", status_code=204)
    def delete(job_id: str, request: Request):
        store.delete(job_id, bearer(request))
        return Response(status_code=204)

    return app


# Local rendering requires explicit provider configuration.
app = create_app(origins=set(os.environ.get("AREWAAH_ALLOWED_ORIGINS",
    "http://127.0.0.1:5173,http://localhost:5173").split(",")))
