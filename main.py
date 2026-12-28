"""Root Vercel / ASGI entrypoint for the CORTEX protected workspace."""
from __future__ import annotations

from pathlib import Path
import sys

_PROTECTED = Path(__file__).resolve().parent / 'shared/protected'
if str(_PROTECTED) not in sys.path:
    sys.path.insert(0, str(_PROTECTED))

from app import app  # noqa: E402,F401
