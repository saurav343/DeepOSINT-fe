"""Disposable real FastAPI + real local Ollama backend for ADIE-02 connected E2E."""
from __future__ import annotations

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import sys
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import urlopen
import threading

import uvicorn

BE_ROOT = Path(__file__).resolve().parents[2] / "DeepOSINT-be"
if str(BE_ROOT) not in sys.path:
    sys.path.insert(0, str(BE_ROOT))

from api.config import ApiConfig, password_hash  # noqa: E402
from api.main import create_app  # noqa: E402
from engine.adapters.http import HTTPAdapter  # noqa: E402
from engine.core.config import load_config  # noqa: E402

PASS_PHRASE = "adie02-live-e2e-operator"
PORT = 18770

PROSE_HTML = b"""<!doctype html>
<html lang="en">
<head><title>Helios Inspection Systems</title></head>
<body>
  <h1>Helios Robotics Division</h1>
  <p>The organization founded was 2019-05-14</p>
  <p>The organization products is autonomous inspection rovers</p>
  <p>Official portal: <a href="https://helios.example/">https://helios.example/</a></p>
</body>
</html>
"""


def _start_fixture_http_server() -> tuple[ThreadingHTTPServer, str]:
    pages = {
        "/company-prose.html": PROSE_HTML,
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
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f"http://127.0.0.1:{srv.server_address[1]}"


def main() -> None:
    tmp_dir = Path(os.environ.get("DEEPOSINT_TEST_TMP", str(Path.cwd() / ".tmp_adie02_connected")))
    tmp_dir.mkdir(parents=True, exist_ok=True)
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
        cfg = load_config(
            environ={
                "DEEPOSINT_DATA_DIRECTORY": str(tmp_dir / "data"),
                "DEEPOSINT_LOG_DIRECTORY": str(tmp_dir / "logs"),
                "DEEPOSINT_SCOPE__AUTHORIZED_ORIGINS": json.dumps(["https://example.com"]),
                "DEEPOSINT_MIN_AVAILABLE_RAM_BYTES": str(256 * 1024 * 1024),
            }
        )
        api_cfg = ApiConfig(
            password_hash(PASS_PHRASE),
            cfg,
            cors=("http://127.0.0.1:3105",),
            port=PORT,
        )
        app = create_app(api_cfg)
        uvicorn.run(app, host="127.0.0.1", port=PORT, log_level="warning")
    finally:
        srv.shutdown()


if __name__ == "__main__":
    main()
