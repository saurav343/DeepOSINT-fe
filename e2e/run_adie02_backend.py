"""Disposable ADIE-02 E2E FastAPI backend + mock loopback OpenAI-compatible model server."""
from __future__ import annotations

import json
import os
import sys
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2] / "DeepOSINT-be"
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

import uvicorn
from api.config import ApiConfig, password_hash
from api.main import create_app
from engine.core.config import load_config

MOCK_SECRET = "adie02-e2e-vault-secret-9876"


class _MockModelHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.headers.get("Authorization") != f"Bearer {MOCK_SECRET}":
            self.send_response(401)
            self.end_headers()
            self.wfile.write(b'{"error":"unauthorized"}')
            return
        if self.path.rstrip("/") == "/v1/models":
            body = json.dumps({
                "object": "list",
                "data": [{"id": "qwen3-e2e-compat", "object": "model", "owned_by": "local_fixture"}],
            }).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        else:
            self.send_response(404)
            self.end_headers()

    def do_POST(self):
        if self.headers.get("Authorization") != f"Bearer {MOCK_SECRET}":
            self.send_response(401)
            self.end_headers()
            self.wfile.write(b'{"error":"unauthorized"}')
            return
        length = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(length)
        req = json.loads(raw.decode("utf-8"))
        if req.get("stream"):
            chunk1 = b'data: {"choices":[{"delta":{"content":"STREAM_OK"},"finish_reason":"stop"}],"usage":{"prompt_tokens":6,"completion_tokens":2}}\n\n'
            chunk2 = b"data: [DONE]\n\n"
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.end_headers()
            self.wfile.write(chunk1 + chunk2)
            return

        msgs = req.get("messages") or []
        last = str((msgs[-1] or {}).get("content") or "") if msgs else ""
        if req.get("tools"):
            msg_obj = {
                "role": "assistant",
                "content": "",
                "tool_calls": [{
                    "id": "call_e2e_1",
                    "type": "function",
                    "function": {"name": "read_dataset_schema", "arguments": '{"dataset_id":"ds_probe"}'},
                }],
            }
        elif "ds_probe" in last:
            msg_obj = {"role": "assistant", "content": '{"action":"tool_call","tool_name":"read_dataset_schema","arguments":{"dataset_id":"ds_probe"}}'}
        elif "AX-99" in last:
            msg_obj = {"role": "assistant", "content": "AX-99"}
        elif "count" in last:
            msg_obj = {"role": "assistant", "content": '{"status":"ok","count":2}'}
        else:
            msg_obj = {"role": "assistant", "content": "READY"}

        body = json.dumps({
            "id": "cmpl_e2e",
            "choices": [{"index": 0, "message": msg_obj, "finish_reason": "stop"}],
            "usage": {"prompt_tokens": 12, "completion_tokens": 4},
        }).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, format, *args):
        pass


def main() -> None:
    mock_srv = ThreadingHTTPServer(("127.0.0.1", 18769), _MockModelHandler)
    mock_thread = threading.Thread(target=mock_srv.serve_forever, daemon=True)
    mock_thread.start()

    tmp_dir = tempfile.TemporaryDirectory(prefix="adie02_e2e_")
    root = Path(tmp_dir.name)
    cfg = load_config(
        ROOT / "configs" / "engine.toml",
        environ={
            "DEEPOSINT_DATA_DIRECTORY": str(root / "data"),
            "DEEPOSINT_LOG_DIRECTORY": str(root / "logs"),
            "DEEPOSINT_MIN_AVAILABLE_RAM_BYTES": "1048576",
        },
    )
    os.environ["DATAMINE_AI_ALLOW_CLOUD"] = "false"
    app = create_app(
        ApiConfig(
            engine=cfg,
            password=password_hash("adie02-e2e-operator-pass"),
            port=18768,
        )
    )
    try:
        uvicorn.run(app, host="127.0.0.1", port=18768, log_level="warning")
    finally:
        mock_srv.shutdown()
        tmp_dir.cleanup()


if __name__ == "__main__":
    main()
