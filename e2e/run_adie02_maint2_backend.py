"""Real UAT gateway with HTTP transport replaying a digest-verified local artifact."""
import hashlib
import json
import os
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit

import uvicorn

BACKEND = Path(__file__).resolve().parents[2] / "DeepOSINT-be"
sys.path.insert(0, str(BACKEND))

from api.config import ApiConfig, password_hash
from api.main import create_app
from engine.adapters.http import HTTPAdapter
from engine.core.config import load_config

BOOKS = "https://books.toscrape.com/"
DIGEST = "9fdd63da34161ebd13408d7a85105f83ec3c9f351c5d77cd0aa578790e121c1e"
ORIGINAL = Path(os.environ["LOCALAPPDATA"]) / "DeepOSINT/uat/adie02/artifacts" / DIGEST
FIXTURE = ORIGINAL.read_bytes()
assert hashlib.sha256(FIXTURE).hexdigest() == DIGEST


async def saved_catalogue_only(_adapter, url, _state, limit, check_lease=None):
    target = urlsplit(url)
    assert target.scheme == "https" and target.netloc == "books.toscrape.com"
    assert not target.query
    if target.path == "/robots.txt":
        return 200, {"Content-Type": "text/plain"}, b"User-agent: *\nDisallow: /fixture-private\n"
    assert target.path == "/" and len(FIXTURE) <= limit
    return 200, {"Content-Type": "text/html; charset=utf-8"}, FIXTURE


def main():
    HTTPAdapter._get = saved_catalogue_only
    with TemporaryDirectory(prefix="adie02-maint2-e2e-") as temp:
        root = Path(temp)
        cfg = load_config(environ={
            "DEEPOSINT_DATA_DIRECTORY": str(root / "data"),
            "DEEPOSINT_LOG_DIRECTORY": str(root / "logs"),
            "DEEPOSINT_SCOPE__AUTHORIZED_ORIGINS": json.dumps([BOOKS]),
            "DEEPOSINT_DISCOVERY__ALLOW_EXTERNAL_SEARCH": "false",
            "DEEPOSINT_MIN_AVAILABLE_RAM_BYTES": str(256 * 1024 * 1024),
        })
        app = create_app(ApiConfig(password_hash("adie02-maint2-fixture-operator"), cfg, port=18774))
        uvicorn.run(app, host="127.0.0.1", port=18774, log_level="warning")


if __name__ == "__main__":
    main()
