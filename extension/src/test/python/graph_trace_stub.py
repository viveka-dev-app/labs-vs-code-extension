"""Exercise graph trace ownership with local deterministic responses."""
import json
import os
import sys
import tempfile
from pathlib import Path
from types import SimpleNamespace

PROJECT = Path(__file__).resolve().parents[3] / 'resources' / 'courses' / 'agentic-ai' / 'project'
sys.path.insert(0, str(PROJECT))

with tempfile.TemporaryDirectory(prefix='viveka-graph-trace-') as directory:
    path = Path(directory) / 'incoming.jsonl'
    os.environ['VIVEKA_RUN_ID'] = '88888888-8888-4888-8888-888888888888'
    os.environ['VIVEKA_TRACE_PATH'] = str(path)
    from viveka import core, workflow
    core.ART = Path(directory) / 'artifacts'
    workflow.ART = core.ART

    def fake(messages, **_kwargs):
        if 'Return only a JSON object' in messages[0]['content']:
            return SimpleNamespace(content='{"region":"Bengaluru","task":"sales_review"}')
        data = json.loads(messages[-1]['content'])
        facts = data['facts']
        payload = {key: facts[key] for key in ('revenue', 'target', 'variance')}
        payload.update(policy_ids=[data['policies'][0]['id']], recommendation='Human review needed')
        return SimpleNamespace(content=json.dumps(payload))

    graph = workflow.build_graph(llm=fake)
    config, state = workflow.start_review(graph, 'Review Bengaluru sales')
    assert state.get('__interrupt__')
    workflow.finish_review(graph, config, False)
    events = [json.loads(line) for line in path.read_text(encoding='utf-8').splitlines()]
    starts = [event for event in events if event['type'] == 'invocation.started']
    nodes = [event for event in starts if event['targetId'].startswith('node:')]
    assert {event['targetId'] for event in nodes} >= {'node:planner', 'node:analyst', 'node:researcher', 'node:writer', 'node:reviewer'}
    node_ids = {event['invocationId'] for event in nodes}
    children = [event for event in starts if event['targetId'] in ('tool:get_sales', 'retriever:policy')]
    assert len(children) == 2 and all(event['parentInvocationId'] in node_ids for event in children)
    assert not any(event['type'] == 'invocation.ended' and event['status'] == 'failed' for event in events)
    assert not any(event.get('targetId') == 'node:approve' for event in events)
    if len(sys.argv) > 1:
        Path(sys.argv[1]).write_text(path.read_text(encoding='utf-8'), encoding='utf-8')
    print(json.dumps({'events': len(events), 'node_calls': len(nodes), 'child_calls': len(children)}))
