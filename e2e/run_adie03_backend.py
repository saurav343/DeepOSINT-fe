"""Isolated ADIE-03 browser backend with fixture-only acquisition."""
import asyncio
import json
import os
import sys
from pathlib import Path

import uvicorn

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "DeepOSINT-be"))
from api.config import ApiConfig, password_hash
from api.main import create_app
from engine.adapters.http import HTTPAdapter
from engine.core.config import load_config

root = Path(os.environ["ADIE03_E2E_STATE"])
auth = "adie03-fixture-operator"


async def fixture(_, url, state, limit, check_lease=None):
    assert url in {"https://example.com/", "https://example.com/robots.txt"}
    if url.endswith("robots.txt"):
        return 200, {"Content-Type": "text/plain"}, b"User-agent: *\nDisallow: /private\n"
    marker = root / "interruption-marker"
    if not marker.exists():
        marker.touch()
        await asyncio.sleep(90)
    return 200, {"Content-Type": "text/html; charset=utf-8"}, b"""
    <main><article class="card"><a data-id="a" title="Atlas">Atlas</a><p class="price">GBP 3.00</p><p class="rating">3</p></article>
    <article class="card"><a data-id="b" title="Field notes">Field notes</a><p class="price">GBP 8.50</p><p class="rating">5</p></article></main>"""


if __name__ == "__main__":
    HTTPAdapter._get = fixture
    cfg = load_config(environ={
        "DEEPOSINT_DATA_DIRECTORY": str(root / "data"), "DEEPOSINT_LOG_DIRECTORY": str(root / "logs"),
        "DEEPOSINT_SCOPE__AUTHORIZED_ORIGINS": json.dumps(["https://example.com"]),
        "DEEPOSINT_DISCOVERY__ALLOW_EXTERNAL_SEARCH": "false",
    })
    uvicorn.run(create_app(ApiConfig(password_hash(auth), cfg, port=18783)), host="127.0.0.1", port=18783, log_level="warning")
