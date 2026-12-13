"""Disposable isolated ADIE-01 backend & local fixture HTTP server for Playwright E2E (D01-06)."""
from __future__ import annotations

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import sys
import tempfile
import threading
import time
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import urlopen

import uvicorn

BE_ROOT = Path(__file__).resolve().parents[2] / "DeepOSINT-be"
if str(BE_ROOT) not in sys.path:
    sys.path.insert(0, str(BE_ROOT))

from api.config import ApiConfig, password_hash  # noqa: E402
from api.main import create_app  # noqa: E402
from engine.adapters.http import HTTPAdapter  # noqa: E402
from engine.core.config import load_config  # noqa: E402
from engine.storage.frontier import Frontier  # noqa: E402

FIXTURE_DIR = BE_ROOT / "tests" / "fixtures" / "adie01"
PASS_PHRASE = "adie01-e2e-operator-passphrase"
PORT = 18767


def _start_fixture_http_server() -> tuple[ThreadingHTTPServer, str]:
    pages = {
        "/challenge-a.html": (FIXTURE_DIR / "challenge_a.html").read_bytes(),
        "/vendor-single.html": (FIXTURE_DIR / "vendor_single.html").read_bytes(),
        "/catalog-rows.html": (FIXTURE_DIR / "catalog_rows.html").read_bytes(),
        "/export-parity.html": (FIXTURE_DIR / "export_parity.html").read_bytes(),
        "/robots.txt": b"User-agent: *\nAllow: /\n",
    }

    class _Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            path = self.path.split("?", 1)[0]
            if path in pages:
                body = pages[path]
                ctype = "text/plain; charset=utf-8" if path == "/robots.txt" else "text/html; charset=utf-8"
                self.send_response(200)
                self.send_header("Content-Type", ctype)
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            else:
                self.send_response(404)
                self.end_headers()

        def log_message(self, format, *args):
            pass

    srv = ThreadingHTTPServer(("127.0.0.1", 0), _Handler)
    th = threading.Thread(target=srv.serve_forever, daemon=True)
    th.start()
    return srv, f"http://127.0.0.1:{srv.server_address[1]}"


def main() -> None:
    srv, loopback_base = _start_fixture_http_server()

    async def local_only_authorized_get(adapter_self, url, limit, check_lease=None):
        target = f"{loopback_base}{urlsplit(url).path or '/'}"
        try:
            with urlopen(target, timeout=5) as resp:
                return resp.status, dict(resp.headers), resp.read(limit)
        except HTTPError as exc:
            return exc.code, dict(exc.headers), exc.read(limit)

    HTTPAdapter.authorized_get = local_only_authorized_get  # type: ignore[method-assign]

    try:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            cfg = load_config(
                environ={
                    "DEEPOSINT_DATA_DIRECTORY": str(root / "data"),
                    "DEEPOSINT_LOG_DIRECTORY": str(root / "logs"),
                    "DEEPOSINT_SCOPE__AUTHORIZED_ORIGINS": json.dumps(["https://example.com"]),
                }
            )
            # Pre-register an empty dataset entry cleanly for UI empty-state testing
            api_cfg = ApiConfig(
                password_hash(PASS_PHRASE),
                cfg,
                cors=("http://127.0.0.1:3102",),
                port=PORT,
            )
            app = create_app(api_cfg)
            frontier = Frontier(cfg.data_directory / "engine.sqlite3")
            with frontier.transaction() as db:
                db.execute(
                    """CREATE TABLE IF NOT EXISTS app_jobs(
                        id TEXT PRIMARY KEY, dataset_id TEXT NOT NULL, mode TEXT NOT NULL,
                        stage TEXT NOT NULL, status TEXT NOT NULL, prompt TEXT NOT NULL,
                        spec_json TEXT NOT NULL, crawl_job_id TEXT, plan_id TEXT,
                        discovery_job_id TEXT, visual_job_id TEXT,
                        extracted INTEGER NOT NULL DEFAULT 0, stop_reason TEXT, error TEXT,
                        created_at REAL NOT NULL, updated_at REAL NOT NULL
                    )"""
                )
                now_ts = time.time()
                db.execute(
                    "INSERT OR IGNORE INTO app_jobs(id, dataset_id, mode, stage, status, prompt, spec_json, created_at, updated_at) "
                    "VALUES(?,?,?,?,?,?,?,?,?)",
                    ("app_empty_ds", "ds_adie01_empty", "prompt_url", "planned", "pending", "Empty dataset placeholder", "{}", now_ts, now_ts),
                )
            uvicorn.run(app, host="127.0.0.1", port=PORT, log_level="warning")
    finally:
        srv.shutdown()
        srv.server_close()


if __name__ == "__main__":
    main()
