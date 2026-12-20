"""Resolve active merchant links without accepting client-provided URLs."""
import re
from io import BytesIO

import httpx

from .pixels import MAX_BYTES

SLUG = re.compile(r"^[a-f0-9]{40}$")
UID = re.compile(r"^[A-Za-z0-9_-]{1,128}$")
REFERENCE = "supabase://arewaah-catalog/merchants/{uid}/catalog/{slug}.webp"


def catalog_path(document: dict, slug: str) -> str:
    uid = document.get("ownerUid")
    if not document.get("active"):
        raise ValueError("LINK_REVOKED")
    if not SLUG.fullmatch(slug) or not isinstance(uid, str) or not UID.fullmatch(uid):
        raise ValueError("INVALID_LINK")
    if document.get("imageUrl") != REFERENCE.format(uid=uid, slug=slug):
        raise ValueError("INVALID_LINK")
    return f"merchants/{uid}/catalog/{slug}.webp"


class FirebaseCatalog:
    def __init__(self, storage_url: str):
        if not re.fullmatch(r"https://[a-z0-9]+[.]supabase[.]co", storage_url):
            raise ValueError("Invalid catalog origin.")
        self.storage_url = storage_url

    def resolve(self, slug: str, garment_type: str, style: str, category: str) -> bytes:
        if not SLUG.fullmatch(slug):
            raise ValueError("INVALID_LINK")
        import firebase_admin
        from firebase_admin import firestore

        try:
            app = firebase_admin.get_app("arewaah-inference")
        except ValueError:
            app = firebase_admin.initialize_app(options={"projectId": "arewaah"}, name="arewaah-inference")
        snap = firestore.client(app=app).collection("publicTryLinks").document(slug).get(timeout=5)
        if not snap.exists:
            raise ValueError("LINK_REVOKED")
        data = snap.to_dict()
        path = catalog_path(data, slug)
        if data.get("type") != garment_type or style not in data.get("styles", []) or data.get("category") != category:
            raise ValueError("UNSUPPORTED_STYLE")
        url = f"{self.storage_url}/storage/v1/object/public/arewaah-catalog/{path}"
        output = BytesIO()
        with httpx.stream("GET", url, timeout=10, follow_redirects=False) as response:
            if response.status_code != 200:
                raise ValueError("INVALID_LINK")
            for chunk in response.iter_bytes():
                if output.tell() + len(chunk) > MAX_BYTES:
                    raise ValueError("INVALID_PHOTO")
                output.write(chunk)
        return output.getvalue()
