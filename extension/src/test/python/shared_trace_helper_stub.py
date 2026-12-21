"""Provider-free checks for the course-neutral trace producer."""
import json
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

PROJECT = Path(__file__).resolve().parents[3] / 'resources' / 'courses' / 'agentic-ai' / 'project'
sys.path.insert(0, str(PROJECT))
from viveka_trace import TraceRecorder, bind_context, current_branch, current_component, current_invocation


def read(path):
    return [json.loads(line) for line in path.read_text(encoding='utf-8').splitlines()]


with tempfile.TemporaryDirectory(prefix='viveka-shared-trace-') as directory:
    path = Path(directory) / 'incoming.jsonl'
    recorder = TraceRecorder('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', str(path), secret='local-secret-value')
    with recorder.observed_call('lesson', 'agent:main', 'run', 'agent', source_kind='orchestrator') as root:
        assert current_invocation() == root
        assert current_component() == 'agent:main'
        with recorder.observed_call(current_component(), 'tool:lookup', 'lookup', 'tool'):
            pass
        def branch(name):
            with recorder.observed_call(current_component(), f'node:{name}', name,
                                        'agent', branch_id=name):
                assert current_branch() == name
                with recorder.observed_call(current_component(), 'tool:shared', 'shared', 'tool'):
                    recorder.emit('component.discovered', component={
                        'id': f'secret:{name}', 'kind': 'tool',
                        'label': 'api_key=local-secret-value'})
        with ThreadPoolExecutor(max_workers=2) as pool:
            futures = [pool.submit(bind_context(branch), name) for name in ('left', 'right')]
            for future in futures:
                future.result()
        try:
            with recorder.observed_call(current_component(), 'tool:broken', 'broken', 'tool'):
                raise RuntimeError('Bearer local-secret-value')
        except RuntimeError:
            pass
        try:
            with recorder.observed_call(current_component(), 'node:failed', 'failed',
                                        'agent', branch_id='failed'):
                raise LookupError('synthetic branch failure')
        except LookupError:
            pass
    assert current_invocation() is None and current_branch() is None
    events = read(path)
    assert [event['producerSequence'] for event in events] == list(range(1, len(events) + 1))
    assert len({event['eventId'] for event in events}) == len(events)
    assert 'local-secret-value' not in path.read_text(encoding='utf-8')
    starts = [event for event in events if event['type'] == 'invocation.started']
    assert len(starts) == 8
    assert {event['branchId'] for event in starts if event['targetId'].startswith('node:')} == {'left', 'right', 'failed'}
    assert all(event.get('parentInvocationId') == root for event in starts
               if event['targetId'].startswith('node:') or event['targetId'] == 'tool:lookup')
    branch_calls = {event['invocationId']: event['branchId'] for event in starts
                    if event['targetId'].startswith('node:')}
    assert all(event['parentInvocationId'] in branch_calls and
               event['branchId'] == branch_calls[event['parentInvocationId']]
               for event in starts if event['targetId'] == 'tool:shared')
    broken = next(event for event in starts if event['targetId'] == 'tool:broken')
    assert any(event['type'] == 'invocation.ended' and event.get('invocationId') == broken['invocationId']
               and event['status'] == 'failed' for event in events)
    assert not any(event['type'] == 'interaction' and event.get('invocationId') == broken['invocationId']
                   for event in events)
    branch_ends = [event for event in events if event['type'] == 'branch.ended']
    assert {event['branchId'] for event in branch_ends} == {'left', 'right', 'failed'}
    assert next(event for event in branch_ends if event['branchId'] == 'failed')['status'] == 'failed'

    missing = TraceRecorder(recorder.run_id, str(Path(directory) / 'missing' / 'trace.jsonl'))
    assert not missing.emit('component.discovered', component={'id': 'x', 'kind': 'tool', 'label': 'x'})
    assert missing.write_failures == 1
    assert missing._sequence == 0
    assert not missing.emit('component.discovered', component={'id': 'x', 'kind': 'tool', 'label': 'x'})
    assert missing.write_failures == 2
    assert not TraceRecorder().emit('component.discovered')
    print(json.dumps({'events': len(events), 'calls': len(starts),
                      'branches': 3, 'write_failures': missing.write_failures}))
