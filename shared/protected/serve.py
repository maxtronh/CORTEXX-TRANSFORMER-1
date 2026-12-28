import sys,os,subprocess
from pathlib import Path
here=Path(__file__).resolve().parent
env={k:os.environ[k] for k in ('SystemRoot','PATH','TEMP','TMP') if k in os.environ}
env['PYTHONPATH']=str(here.parents[1]/'projects/01-wildfire/src')
sys.exit(subprocess.call([sys.executable,'-B','-m','uvicorn','app:app','--host','127.0.0.1','--port','8045','--no-access-log'],cwd=here,env=env))
