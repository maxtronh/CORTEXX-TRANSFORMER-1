"""Security contract. Build local assets before running the integration check."""
import base64
import hashlib
import importlib.util
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
STATIC = ROOT / "src/wildfire_intelligence/static"


def test_platform_disallows_remote_scripts():
    html = (STATIC / "platform.html").read_text(encoding="utf8")
    globe = (STATIC / "wildfire-globe.js").read_text(encoding="utf8")
    assert "script-src 'self' 'wasm-unsafe-eval';" in html
    assert "'unsafe-eval'" not in html
    assert "base-uri 'none';" in html
    assert "cdn.jsdelivr.net" not in html + globe
    assert "/cesium-1.148.1/" in html and "/cesium-1.148.1/" in globe


def test_tampered_archive_rejected():
    spec = importlib.util.spec_from_file_location("vendor", ROOT / "vendor_cesium.py")
    vendor = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(vendor)
    with pytest.raises(ValueError, match="digest"):
        vendor.install(b"modified")


def test_local_script_matches_integrity():
    script = STATIC / "cesium-1.148.1/Cesium.csp.js"
    if not script.exists():
        pytest.skip("run vendor_cesium.py for the asset integration check")
    spec = importlib.util.spec_from_file_location("vendor", ROOT / "vendor_cesium.py")
    vendor = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(vendor)
    import tempfile
    with tempfile.TemporaryDirectory() as tmp:
        build = Path(tmp)
        (build / "Cesium.js").write_bytes(script.with_name("Cesium.js").read_bytes())
        vendor.build_csp_entry(build)
        assert (build / script.name).read_bytes() == script.read_bytes()
    digest = base64.b64encode(hashlib.sha384(script.read_bytes()).digest()).decode()
    assert "sha384-" + digest in (STATIC / "wildfire-globe.js").read_text(encoding="utf8")
