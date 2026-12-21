"""Loopback-only, temporary listings for an offline showroom."""
from dataclasses import dataclass
from io import BytesIO
import secrets
import time

from fastapi import HTTPException, Request, Response
from starlette.datastructures import UploadFile

from .pixels import MAX_BYTES, decode_image


@dataclass(frozen=True)
class Listing:
    shop: str
    title: str
    image: bytes
    secret: str
    expires: float
    owner: str | None = None


class LocalShop:
    def __init__(self, upstream):
        self.upstream = upstream
        self.items = {}

    def lookup(self, slug):
        item = self.items.get(slug)
        if not item or item.expires <= time.monotonic():
            raise ValueError("LINK_REVOKED")
        return item

    def resolve(self, slug, garment_type, style, category):
        if not slug.startswith("local-"):
            if self.upstream is None:
                raise ValueError("INVALID_LINK")
            return self.upstream.resolve(slug, garment_type, style, category)
        if (garment_type, style, category) != ("ready-made", "Standard", "tops"):
            raise ValueError("UNSUPPORTED_STYLE")
        return self.lookup(slug).image

    def resolve_owned(self, slug, garment_type, style, category):
        if slug.startswith("local-"):
            item = self.lookup(slug)
            return self.resolve(slug, garment_type, style, category), item.owner
        if self.upstream is None:
            raise ValueError("INVALID_LINK")
        return self.upstream.resolve_owned(slug, garment_type, style, category)

    def prune(self):
        now = time.monotonic()
        for slug in list(self.items):
            if self.items[slug].expires <= now:
                del self.items[slug]

    def mount(self, app):
        def guard(request):
            if request.client.host not in {"127.0.0.1", "::1"}:
                raise HTTPException(403, "LOCAL_ONLY")

        def read(request, slug):
            guard(request)
            try:
                return self.lookup(slug)
            except ValueError:
                raise HTTPException(404, "LINK_REVOKED") from None

        @app.post("/v1/local-shop")
        async def publish(request: Request):
            guard(request)
            owner = None
            if request.headers.get("authorization"):
                import asyncio
                from .activity import identity
                owner = (await asyncio.to_thread(identity, request))["sub"]
            async with request.form(max_fields=2, max_files=1, max_part_size=1024) as form:
                title, shop = (str(form.get(k, "")).strip() for k in ("title", "shop"))
                photo = form.get("garment")
                if not isinstance(photo, UploadFile) or not (0 < len(shop) <= 80 and 0 < len(title) <= 100):
                    raise HTTPException(422, "INVALID_REQUEST")
                try:
                    image = decode_image(await photo.read(MAX_BYTES + 1))
                except ValueError:
                    raise HTTPException(422, "INVALID_PHOTO") from None
            self.prune()
            if len(self.items) >= 20:
                raise HTTPException(429, "QUOTA_EXHAUSTED")
            image.thumbnail((1600, 1600))
            output = BytesIO()
            image.save(output, "WEBP", quality=95, exif=b"")
            slug, secret = "local-" + secrets.token_hex(20), secrets.token_urlsafe(32)
            self.items[slug] = Listing(shop, title, output.getvalue(), secret, time.monotonic() + 3600, owner)
            return {"slug": slug, "secret": secret}

        @app.get("/v1/local-shop/{slug}")
        async def listing(slug: str, request: Request):
            item = read(request, slug)
            return {"title": item.title, "shopName": item.shop}

        @app.get("/v1/local-shop/{slug}/image")
        async def photo(slug: str, request: Request):
            return Response(read(request, slug).image, media_type="image/webp")

        @app.delete("/v1/local-shop/{slug}")
        async def revoke(slug: str, request: Request):
            item = read(request, slug)
            if not secrets.compare_digest(request.headers.get("authorization", "").encode(),
                                          ("Bearer " + item.secret).encode()):
                raise HTTPException(403, "DENIED")
            del self.items[slug]
            return Response(status_code=204)
