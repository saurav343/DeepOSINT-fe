"""Isolated ADIE-04 gateway with a simulated local Ollama transport."""

import os
import sys
import time
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from contextlib import ExitStack
from unittest.mock import patch

import uvicorn

BACKEND = Path(__file__).resolve().parents[2] / "DeepOSINT-be"
sys.path[:0] = [str(BACKEND), str(BACKEND / "tests")]

from api.config import ApiConfig, password_hash
from api.main import create_app
from engine.agent.primary import APPROVED_DIGEST
from engine.agent.saved_html_run import apply_decision
from engine.core.config import load_config
from engine.models.admission import AdmissionCheckResult
from engine.models.contracts import HardwareResourceSnapshot
from engine.models.registry import ModelGatewayRegistry
from engine.storage.dataset_repository import SQLiteDatasetRepository
from engine.storage.frontier import Frontier
from test_adie04_connected import FakeOllama, proposals

root = Path(os.environ["ADIE04_E2E_STATE"])


class InterruptedFixture(FakeOllama):
    def do_POST(self):
        if not self.server.proposals:
            (root / "inference-pending").touch()
            time.sleep(45)
        else:
            super().do_POST()


if __name__ == "__main__":
    use_model = os.environ.get("ADIE04_E2E_NATIVE_ONLY") != "1"
    cfg = load_config(environ={
        "DEEPOSINT_DATA_DIRECTORY": str(root / "data"),
        "DEEPOSINT_LOG_DIRECTORY": str(root / "logs"),
        "DEEPOSINT_SCOPE__AUTHORIZED_ORIGINS": '["https://example.com"]',
        "DEEPOSINT_SAVED_HTML_AGENT_ENABLED": "true",
        "DEEPOSINT_DISCOVERY__ALLOW_EXTERNAL_SEARCH": "false",
    })
    with ExitStack() as stack:
        if use_model:
            transport = ThreadingHTTPServer(("127.0.0.1", 0), InterruptedFixture)
            transport.digest, transport.requests, transport.proposals = APPROVED_DIGEST, [], proposals()
            Thread(target=transport.serve_forever, daemon=True).start()
            registry = ModelGatewayRegistry(Frontier(cfg.data_directory / "engine.sqlite3"), cfg)
            endpoint = registry.get_endpoint("local_ollama")
            registry.save_endpoint(endpoint.model_copy(update={"base_url": f"http://127.0.0.1:{transport.server_port}"}))
            profile = registry.get_profile("local_qwen3_8_27b")
            registry.save_profile(profile.model_copy(update={
                "availability": "available", "digest": APPROVED_DIGEST,
                "verified_capabilities": dict.fromkeys(
                    ("structured_json", "multi_turn_context", "usage_accounting"), "verified",
                ),
            }), bump_version=False)
            snapshot = HardwareResourceSnapshot(
                ram_total_bytes=40 << 30, ram_available_bytes=32 << 30, process_rss_bytes=1, gpu_free_mib=8000,
            )
            measured = AdmissionCheckResult(True, "fixture", snapshot)
            stack.enter_context(patch("engine.models.gateway.capture_hardware_snapshot", return_value=snapshot))
            stack.enter_context(patch("engine.models.gateway.check_local_admission", return_value=measured))
            stack.enter_context(patch("engine.agent.primary.check_local_admission", return_value=measured))
        else:
            def pause_before_tool(source, decision, state=None):
                marker = root / "native-extract-pending"
                if decision.action == "extract" and (root / "arm-native-pause").exists() and not marker.exists():
                    marker.touch()
                    time.sleep(45)
                return apply_decision(source, decision, state)

            stack.enter_context(patch("engine.agent.saved_html_run.apply_decision", side_effect=pause_before_tool))
            publish = SQLiteDatasetRepository.publish_extraction_batch

            def pause_before_commit(repository, **kwargs):
                result = publish(repository, **kwargs)
                marker = root / "native-publication-pending"
                if kwargs.get("connection") and (root / "arm-publication-pause").exists() and not marker.exists():
                    marker.touch()
                    time.sleep(45)
                return result

            stack.enter_context(patch.object(SQLiteDatasetRepository, "publish_extraction_batch", pause_before_commit))
        app = create_app(ApiConfig(password_hash("adie04-fixture-operator"), cfg, port=18784))
        uvicorn.run(app, host="127.0.0.1", port=18784, log_level="warning")
