"""Disposable FastAPI + loopback fixture backend for ADIE-02 maintenance observability E2E."""
from __future__ import annotations

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import sys
import threading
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

PASS_PHRASE = "adie02-maint-e2e-operator"
PORT = 18772


def _start_fixture_http_server() -> tuple[ThreadingHTTPServer, str, list[str]]:
    requested: list[str] = []

    class _Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            requested.append(self.path)
            path = self.path.split("?", 1)[0]
            if path == "/robots.txt":
                body = b"<html><head><title>Access Denied</title></head><body>SECRET_RAW_BODY_DO_NOT_LEAK</body></html>"
                self.send_response(403)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return
            body = b"<html><body>Target fetched unexpectedly</body></html>"
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, format, *args):
            pass

    srv = ThreadingHTTPServer(("127.0.0.1", 0), _Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f"http://127.0.0.1:{srv.server_address[1]}", requested


def main() -> None:
    tmp_dir = Path(os.environ.get("DEEPOSINT_TEST_TMP", str(Path.cwd() / ".tmp_adie02_maint_e2e")))
    tmp_dir.mkdir(parents=True, exist_ok=True)
    srv, loopback_base, _requested = _start_fixture_http_server()

    async def local_only_get(adapter_self, url, state, limit, check_lease=None):
        parts = urlsplit(url)
        target = f"{loopback_base}{parts.path or '/'}" + (f"?{parts.query}" if parts.query else "")
        try:
            with urlopen(target, timeout=5) as resp:
                return resp.status, dict(resp.headers), resp.read(limit)
        except HTTPError as exc:
            return exc.code, dict(exc.headers), exc.read(limit)

    HTTPAdapter._get = local_only_get  # type: ignore[method-assign]
    try:
        cfg = load_config(
            environ={
                "DEEPOSINT_DATA_DIRECTORY": str(tmp_dir / "data"),
                "DEEPOSINT_LOG_DIRECTORY": str(tmp_dir / "logs"),
                "DEEPOSINT_SCOPE__AUTHORIZED_ORIGINS": json.dumps(["https://blocked-waf.example"]),
                "DEEPOSINT_BROWSER_ENABLED": "true",
                "DEEPOSINT_DISCOVERY__ALLOW_EXTERNAL_SEARCH": "false",
                "DEEPOSINT_MIN_AVAILABLE_RAM_BYTES": str(256 * 1024 * 1024),
            }
        )
        api_cfg = ApiConfig(
            password_hash(PASS_PHRASE),
            cfg,
            cors=("http://127.0.0.1:3112",),
            port=PORT,
        )
        app = create_app(api_cfg)
        uvicorn.run(app, host="127.0.0.1", port=PORT, log_level="warning")
    finally:
        srv.shutdown()
        srv.server_close()


if __name__ == "__main__":
    main()
