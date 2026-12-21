"""Run deterministic bundled course tests from a disposable copy."""
import pathlib
import shutil
import subprocess
import sys
import tempfile

source = pathlib.Path(__file__).resolve().parents[3] / 'resources' / 'courses' / 'agentic-ai' / 'project'
with tempfile.TemporaryDirectory(prefix='viveka-lg2-course-') as directory:
    target = pathlib.Path(directory) / 'project'
    shutil.copytree(source, target, ignore=shutil.ignore_patterns('.venv', 'artifacts', '__pycache__', '.viveka'))
    result = subprocess.run([sys.executable, '-m', 'pytest', '-q', 'tests/test_core.py', 'tests/test_graph.py'], cwd=target, check=False)
    sys.exit(result.returncode)
