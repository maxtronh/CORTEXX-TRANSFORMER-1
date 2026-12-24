"""Build-time only. Verify before extracting, never run package scripts."""
import base64
import hashlib
import io
import tarfile
import tempfile
from pathlib import Path
from urllib.request import urlopen

VERSION = "1.148.1"
DIGEST = (
    "Lvx3l9KRI6QiPf8E/lkL869a/JzfjOVNeTEtmaqPsOo2Z2jXKets8LrsASCP5D9N"
    "giFa0MCKKOQYGSgbRzWN3g=="
)
PREFIX = "package/Build/Cesium/"
ROOT = Path(__file__).resolve().parent / "src/wildfire_intelligence/static"


def build_csp_entry(build):
    # Knockout uses indirect eval only to get the global object at startup.
    # Keep the verified upstream file intact and fail on upstream drift.
    source = (build / "Cesium.js").read_bytes()
    lookup = b'this||(0,eval)("this"),n=t.document'
    if source.count(lookup) != 1:
        raise ValueError("Unexpected Knockout global lookup")
    product = source.replace(lookup, b'this||globalThis,n=t.document')
    # Inline the same verified worker body in its worker blob. No nested
    # importScripts(blob:) or document-level blob script grant is needed.
    nested = b'importScripts("${j8(CESIUM_WORKERS)}");'
    if product.count(nested) != 1:
        raise ValueError("Unexpected worker bootstrap")
    product = product.replace(nested, b'${CESIUM_WORKERS};')
    (build / "Cesium.csp.js").write_bytes(product)


def install(data):
    if hashlib.sha512(data).digest() != base64.b64decode(DIGEST):
        raise ValueError("Unexpected Cesium archive digest")
    target = ROOT / f"cesium-{VERSION}"
    with tempfile.TemporaryDirectory(dir=ROOT) as tmp:
        build = Path(tmp) / "build"
        with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as archive:
            for item in archive:
                if not item.isfile():
                    continue
                if item.name.startswith(PREFIX):
                    name = item.name.removeprefix(PREFIX)
                elif item.name in {"package/LICENSE.md", "package/ThirdParty.json"}:
                    name = item.name.removeprefix("package/")
                else:
                    continue
                out = (build / name).resolve()
                if not out.is_relative_to(build) or ":" in name:
                    raise ValueError("Invalid asset path")
                out.parent.mkdir(parents=True, exist_ok=True)
                with archive.extractfile(item) as stream:
                    out.write_bytes(stream.read())
        for name in ("Cesium.js", "Widgets/widgets.css", "Workers", "Assets", "LICENSE.md"):
            if not (build / name).exists():
                raise ValueError(f"Missing {name}")
        build_csp_entry(build)
        if target.exists():
            raise FileExistsError(target)
        build.rename(target)


if __name__ == "__main__":
    url = f"https://registry.npmjs.org/cesium/-/cesium-{VERSION}.tgz"
    with urlopen(url, timeout=90) as response:
        install(response.read(100_000_000))
