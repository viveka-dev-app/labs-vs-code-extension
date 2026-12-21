"""Check that Lesson 10 records only the conditional route actually taken."""
import importlib
import json
import os
import sys
import tempfile
from pathlib import Path

PROJECT = Path(__file__).resolve().parents[3] / 'resources' / 'courses' / 'agentic-ai' / 'project'
sys.path.insert(0, str(PROJECT))

with tempfile.TemporaryDirectory(prefix='viveka-lesson-graph-trace-') as directory:
    path = Path(directory) / 'incoming.jsonl'
    os.environ['VIVEKA_RUN_ID'] = '99999999-9999-4999-8999-999999999999'
    os.environ['VIVEKA_TRACE_PATH'] = str(path)
    graph_lesson = importlib.import_module('lessons.l10_graph')
    graph = graph_lesson.build()
    graph.invoke({'region': 'Bengaluru'})
    graph.invoke({'region': 'Mumbai'})
    events = [json.loads(line) for line in path.read_text(encoding='utf-8').splitlines()]
    starts = [event for event in events
              if event['type'] == 'invocation.started'
              and event['targetId'] in ('node:escalate', 'node:normal')]
    assert len(starts) == 2
    assert {event['branchId'] for event in starts} == {'escalate', 'normal'}
    branch_starts = [event for event in events if event['type'] == 'branch.started']
    branch_ends = [event for event in events if event['type'] == 'branch.ended']
    assert {event['branchId'] for event in branch_starts} == {'escalate', 'normal'}
    assert {event['branchId'] for event in branch_ends} == {'escalate', 'normal'}
    assert all(event['status'] == 'succeeded' for event in branch_ends)
    print(json.dumps({'events': len(events), 'selected_branches': len(branch_starts)}))
