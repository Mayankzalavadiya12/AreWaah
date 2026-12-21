"""Bounded, process-local job and session storage for a single API worker."""
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from hashlib import sha256
from hmac import compare_digest
import secrets
import threading
import time
from typing import Callable


def digest(token: str) -> str:
    return sha256(token.encode()).hexdigest()


class JobError(Exception):
    def __init__(self, code: str, status: int):
        self.code, self.status = code, status


@dataclass
class Session:
    address: str
    expires: float
    attempts: int = 0
    requests: int = 0


@dataclass
class Job:
    token_hash: str
    expires: float
    progress: int = 0
    fabric_preview: bool = False
    state: str = "running"
    result: bytes | None = None
    error: str | None = None


class JobStore:
    def __init__(self, clock: Callable[[], float] = time.time):
        self.clock = clock
        self.lock = threading.Lock()
        self.executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="arewaah")
        self.sessions: dict[str, Session] = {}
        self.jobs: dict[str, Job] = {}
        self.address_attempts: dict[str, int] = {}
        self.address_requests: dict[str, int] = {}
        self.day = int(clock() // 86400)
        self.total = 0
        self.busy = False

    def _prune(self):
        now = self.clock()
        self.sessions = {k: v for k, v in self.sessions.items() if v.expires > now}
        self.jobs = {k: v for k, v in self.jobs.items() if v.expires > now}
        day = int(now // 86400)
        if day != self.day:
            self.day, self.total, self.address_attempts, self.address_requests = day, 0, {}, {}

    def session(self, address: str) -> str:
        with self.lock:
            self._prune()
            if (len(self.sessions) >= 4096 or self.address_attempts.get(address, 0) >= 3 or
                    self.address_requests.get(address, 0) >= 10 or
                    sum(s.address == address for s in self.sessions.values()) >= 3):
                raise JobError("QUOTA_EXHAUSTED", 429)
            token = secrets.token_urlsafe(32)
            self.sessions[digest(token)] = Session(address, self.clock() + 900)
            return token

    def check_request(self, session_token: str, address: str):
        """Reject unauthorized or repeated uploads before parsing image bytes."""
        with self.lock:
            self._prune()
            session = self.sessions.get(digest(session_token))
            if not session or session.address != address:
                raise JobError("INVALID_SESSION", 403)
            if (session.requests >= 10 or self.address_requests.get(address, 0) >= 10 or
                    self.address_attempts.get(address, 0) >= 3 or self.total >= 20):
                raise JobError("QUOTA_EXHAUSTED", 429)
            if self.busy:
                raise JobError("ENGINE_BUSY", 429)
            if len(self.address_requests) >= 4096 and address not in self.address_requests:
                raise JobError("QUOTA_EXHAUSTED", 429)
            session.requests += 1
            self.address_requests[address] = self.address_requests.get(address, 0) + 1

    def submit(self, session_token: str, address: str, render: Callable, *, tracked=False, on_success=None):
        with self.lock:
            self._prune()
            session = self.sessions.get(digest(session_token))
            if not session or session.address != address:
                raise JobError("INVALID_SESSION", 403)
            if self.busy:
                raise JobError("ENGINE_BUSY", 429)
            if session.attempts >= 3 or self.address_attempts.get(address, 0) >= 3 or self.total >= 20:
                raise JobError("QUOTA_EXHAUSTED", 429)
            if len(self.jobs) >= 100 or len(self.address_attempts) >= 4096 and address not in self.address_attempts:
                raise JobError("QUOTA_EXHAUSTED", 429)
            session.attempts += 1
            self.address_attempts[address] = self.address_attempts.get(address, 0) + 1
            self.total += 1
            job_id, token = secrets.token_urlsafe(24), secrets.token_urlsafe(32)
            self.jobs[job_id] = Job(digest(token), self.clock() + 900)
            self.busy = True
        def report(percent, *, fabric_preview=False):
            with self.lock:
                job = self.jobs.get(job_id)
                if job is None:
                    raise ValueError("CANCELLED")
                job.fabric_preview |= fabric_preview
                job.progress = max(job.progress, min(99, int(percent)))

        self.executor.submit(self._run, job_id, (lambda: render(report)) if tracked else render, on_success)
        return job_id, token

    def _run(self, job_id: str, render: Callable[[], bytes], on_success=None):
        result, error = None, None
        started = self.clock()
        try:
            result = render()
            if (not isinstance(result, bytes) or not result.startswith(b"\x89PNG\r\n\x1a\n")
                    or len(result) > 50 * 1024 * 1024):
                result, error = None, "ENGINE_FAILED"
            elif self.clock() - started > 120:
                result, error = None, "ENGINE_TIMEOUT"
        except ValueError as exc:
            error = str(exc) if str(exc) in {"MASK_UNCERTAIN", "ALIGNMENT_FAILED", "FACE_PIXEL_CHECK_FAILED", "ENGINE_TIMEOUT"} else "ENGINE_FAILED"
        except Exception:
            error = "ENGINE_FAILED"
        finally:
            with self.lock:
                self._prune()
                job = self.jobs.get(job_id)
                if job:
                    if error is None and on_success:
                        try:
                            on_success(job_id)
                        except Exception:
                            result, error = None, "ENGINE_FAILED"
                    job.result, job.error = result, error
                    job.state = "failed" if error else "complete"
                self.busy = False

    def prune(self):
        with self.lock:
            self._prune()

    def close(self):
        self.executor.shutdown(wait=False, cancel_futures=True)
        with self.lock:
            self.jobs.clear()
            self.sessions.clear()
            self.address_attempts.clear()
            self.address_requests.clear()

    def _authorized(self, job_id: str, token: str) -> Job:
        self._prune()
        job = self.jobs.get(job_id)
        if not job or not compare_digest(job.token_hash, digest(token)):
            raise JobError("JOB_NOT_FOUND", 404)
        return job

    def status(self, job_id: str, token: str):
        with self.lock:
            job = self._authorized(job_id, token)
            return {**({"fabricPreview": True} if job.fabric_preview else {}), "state": job.state, "error": job.error, "progress": 100 if job.state == "complete" else job.progress}

    def result(self, job_id: str, token: str) -> bytes:
        with self.lock:
            job = self._authorized(job_id, token)
            if job.state != "complete" or job.result is None:
                raise JobError("RESULT_UNAVAILABLE", 409)
            return job.result

    def delete(self, job_id: str, token: str):
        with self.lock:
            self._authorized(job_id, token)
            del self.jobs[job_id]
