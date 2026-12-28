"""Loopback-only review server. Run from repo root."""
import os, sys, subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
if __name__ == '__main__':
    # Keep the legacy app's environment-based configuration outside this preview.
    env = {k: os.environ[k] for k in ('SystemRoot','PATH','TEMP','TMP') if k in os.environ}
    env['PYTHONPATH'] = str(ROOT/'projects/01-wildfire/src')
    sys.exit(subprocess.call([sys.executable,'-B','-m','uvicorn','gateway:app',
                              '--host','127.0.0.1','--port','8044','--no-access-log'],
                             cwd=HERE, env=env))
