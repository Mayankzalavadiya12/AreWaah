"""Server-attributed merchant events. Never persist bearer tokens or photos."""
from contextlib import closing
from datetime import datetime, timezone
import hashlib
import os
from pathlib import Path
import re
import sqlite3
import time

from fastapi import HTTPException, Request
from google.auth.transport.requests import Request as GoogleRequest
from google.oauth2.id_token import verify_firebase_token


def identity(request):
    header = request.headers.get("authorization", "")
    if not header.startswith("Bearer ") or len(header) > 8192:
        raise HTTPException(401, "LOGIN_REQUIRED")
    try:
        claims = verify_firebase_token(header[7:], GoogleRequest(), audience="arewaah")
        if (claims["iss"] != "https://securetoken.google.com/arewaah"
                or not re.fullmatch(r"[A-Za-z0-9_-]{1,128}", claims["sub"])
                or not isinstance(claims["auth_time"], int)
                or claims["auth_time"] > time.time() + 60):
            raise ValueError()
        return claims
    except Exception:
        raise HTTPException(401, "LOGIN_REQUIRED") from None


class Activity:
    def __init__(self, path):
        self.path = Path(path)
        self.path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        self.cloud = os.getenv("AREWAAH_FIRESTORE_SYNC") == "true"
        self.client = None
        self.next_scan = 0
        with closing(sqlite3.connect(self.path)) as db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS events (
                    id TEXT PRIMARY KEY, uid TEXT NOT NULL, kind TEXT NOT NULL,
                    slug TEXT NOT NULL, at INTEGER NOT NULL, synced INTEGER DEFAULT 0);
                CREATE INDEX IF NOT EXISTS by_owner ON events(uid, at);
                CREATE INDEX IF NOT EXISTS pending ON events(synced, at);
            """)
        self.path.chmod(0o600)

    def record(self, uid, kind, key, slug="", at=None):
        event = hashlib.sha256(f"{uid}:{kind}:{key}".encode()).hexdigest()
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute("INSERT OR IGNORE INTO events(id,uid,kind,slug,at) VALUES(?,?,?,?,?)",
                       (event, uid, kind, slug, at or int(time.time())))

    def summary(self, uid):
        with closing(sqlite3.connect(self.path)) as db:
            count, last, total, pending = db.execute("""
                SELECT count(CASE WHEN kind='login' THEN 1 END),
                       max(CASE WHEN kind='login' THEN at END),
                       count(CASE WHEN kind='image' THEN 1 END), sum(1-synced)
                FROM events WHERE uid=?""", (uid,)).fetchone()
            links = dict(db.execute("""SELECT slug,count(*) FROM events
                WHERE uid=? AND kind='image' GROUP BY slug""", (uid,)))
        return dict(logins=count, lastLogin=last, images=total, links=links,
                    sync="local" if not self.cloud else "pending" if pending else "synced")

    @staticmethod
    def admin_app():
        from firebase_admin import get_app, initialize_app
        try:
            return get_app("arewaah-metadata")
        except ValueError:
            return initialize_app(options={"projectId": "arewaah"}, name="arewaah-metadata")

    def reconcile(self):
        from firebase_admin import auth
        count = 0
        for user in auth.list_users(app=self.admin_app()).iterate_all():
            if not user.email or not re.fullmatch(r"[A-Za-z0-9_-]{1,128}", user.uid):
                continue
            meta = user.user_metadata
            self.record(user.uid, "signup", "created", at=meta.creation_timestamp // 1000)
            if meta.last_sign_in_timestamp:
                when = meta.last_sign_in_timestamp // 1000
                self.record(user.uid, "login", when, at=when)
            version = (user.email, user.email_verified, user.disabled, (user.custom_claims or {}).get("merchant"))
            with closing(sqlite3.connect(self.path)) as db, db:
                db.execute("CREATE TABLE IF NOT EXISTS profiles(uid TEXT PRIMARY KEY, version TEXT)")
                old = db.execute("SELECT version FROM profiles WHERE uid=?", (user.uid,)).fetchone()
                fingerprint = hashlib.sha256(repr(version).encode()).hexdigest()
                if not old or old[0] != fingerprint:
                    self.record(user.uid, "profile", os.urandom(16).hex())
                    db.execute("INSERT OR REPLACE INTO profiles VALUES (?,?)", (user.uid, fingerprint))
            count += 1
        self.next_scan = time.monotonic() + 300
        return count

    def sync(self):
        if not self.cloud:
            return
        from google.cloud import firestore
        if self.client is None:
            self.client = firestore.Client(project="arewaah")
        client = self.client
        with closing(sqlite3.connect(self.path)) as db:
            rows = db.execute("SELECT id,uid,kind,slug,at FROM events WHERE synced=0 ORDER BY at LIMIT 50").fetchall()
            profiles = {}
            for event, uid, kind, slug, at in rows:
                if kind in ("login", "signup", "profile") and uid not in profiles:
                    from firebase_admin import auth
                    app = self.admin_app()
                    try:
                        user = auth.get_user(uid, app=app)
                        profiles[uid] = dict(email=user.email, emailVerified=user.email_verified,
                            disabled=user.disabled, approved=(user.custom_claims or {}).get("merchant") is True,
                            createdAt=datetime.fromtimestamp(user.user_metadata.creation_timestamp / 1000, timezone.utc))
                    except auth.UserNotFoundError:
                        profiles[uid] = {"disabled": True}
                owner = client.collection("merchantAccounts").document(uid)
                entry = owner.collection("events").document(event)
                moment = datetime.fromtimestamp(at, timezone.utc)

                @firestore.transactional
                def write(tx):
                    if entry.get(transaction=tx).exists:
                        return
                    previous = owner.get(transaction=tx).to_dict() or {}
                    data = {"firstSeenAt": min(moment, previous.get("firstSeenAt", moment)),
                            "lastActivityAt": max(moment, previous.get("lastActivityAt", moment))}
                    if uid in profiles:
                        data.update(profiles[uid])
                    if not previous:
                        data.update(imageCount=0, loginCount=0)
                    if kind == "login":
                        data.update(loginCount=firestore.Increment(1),
                                    lastLoginAt=max(moment, previous.get("lastLoginAt", moment)))
                    if kind == "image":
                        data["imageCount"] = firestore.Increment(1)
                        if slug:
                            tx.set(owner.collection("links").document(slug),
                                   {"imageCount": firestore.Increment(1)}, merge=True)
                    tx.set(owner, data, merge=True)
                    tx.create(entry, {"kind": kind, "slug": slug, "at": moment})

                write(client.transaction())
                with db:
                    db.execute("UPDATE events SET synced=1 WHERE id=?", (event,))

    def mount(self, app):
        @app.post("/v1/merchant/activity")
        def activity(request: Request):
            claims = identity(request)
            uid = claims["sub"]
            self.record(uid, "login", claims["auth_time"], at=claims["auth_time"])
            return self.summary(uid)
