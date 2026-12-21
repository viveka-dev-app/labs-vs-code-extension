"""Provider-free integration check for the bundled Python trace producer."""
import json
import os
import sys
import tempfile
import threading
import types
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

PROJECT = Path(__file__).resolve().parents[3] / 'resources' / 'courses' / 'agentic-ai' / 'project'
sys.path.insert(0, str(PROJECT))


class FakeUsage:
    def model_dump(self):
        return {'prompt_tokens': 8, 'completion_tokens': 4, 'total_tokens': 12}


class FakeCall:
    id = 'tool-call'
    function = types.SimpleNamespace(name='get_sales', arguments='{"region":"North"}')

    def model_dump(self, **_kwargs):
        return {'id': self.id, 'type': 'function', 'function': {'name': 'get_sales', 'arguments': self.function.arguments}}


class FakeCompletions:
    def create(self, **kwargs):
        messages = kwargs['messages']
        if any('fail' in str(message.get('content', '')) for message in messages):
            raise RuntimeError('synthetic provider failure')
        completed_tool = any(message.get('role') == 'tool' for message in messages)
        message = types.SimpleNamespace(content='Done' if completed_tool else '',
                                        tool_calls=[] if completed_tool else [FakeCall()])
        choice = types.SimpleNamespace(message=message, finish_reason='stop')
        return types.SimpleNamespace(choices=[choice], usage=FakeUsage())


class FakeOpenAI:
    def __init__(self, **_kwargs):
        self.chat = types.SimpleNamespace(completions=FakeCompletions())


class FakeSalesArgs:
    @staticmethod
    def model_json_schema():
        return {'type': 'object'}

    @staticmethod
    def model_validate_json(value):
        return types.SimpleNamespace(**json.loads(value))


sys.modules['openai'] = types.SimpleNamespace(OpenAI=FakeOpenAI)
sys.modules['viveka.sales'] = types.SimpleNamespace(SalesArgs=FakeSalesArgs,
                                                    get_sales=lambda region: {'region': region, 'revenue': 1})

with tempfile.TemporaryDirectory(prefix='viveka-python-stub-') as directory:
    path = Path(directory) / 'incoming.jsonl'
    os.environ['VIVEKA_RUN_ID'] = '77777777-7777-4777-8777-777777777777'
    os.environ['VIVEKA_TRACE_PATH'] = str(path)
    os.environ['VIVEKA_MODEL'] = 'local-stub'
    from viveka import core, agent
    core.ART = Path(directory) / 'artifacts'
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(agent.run_agent, ['North sales?', 'North sales?']))
    assert results == ['Done', 'Done']
    try:
        agent.run_agent('fail')
    except RuntimeError:
        pass
    else:
        raise AssertionError('Failure path did not raise')
    original_sales = agent.get_sales
    def broken_sales(_region):
        raise OSError('synthetic tool failure')
    agent.get_sales = broken_sales
    try:
        agent.run_agent('North sales?')
    except OSError:
        pass
    else:
        raise AssertionError('Unexpected tool failure did not propagate')
    finally:
        agent.get_sales = original_sales
    def parallel(branch):
        with core.recorder.observed_call('workflow', f'node:{branch}', branch, 'agent',
                                         branch_id=branch, source_kind='orchestrator'):
            core.chat([{'role': 'user', 'content': 'branch request'}])
    with ThreadPoolExecutor(max_workers=2) as pool:
        list(pool.map(parallel, ['branch-a', 'branch-b']))

    events = [json.loads(line) for line in path.read_text(encoding='utf-8').splitlines()]
    assert len({event['eventId'] for event in events}) == len(events)
    assert [event['producerSequence'] for event in events] == list(range(1, len(events) + 1))
    assert all(event['runId'] == os.environ['VIVEKA_RUN_ID'] for event in events)
    agent_starts = [event for event in events if event['type'] == 'invocation.started' and event['targetId'] == 'agent']
    assert len(agent_starts) == 4
    agent_ids = {event['invocationId'] for event in agent_starts}
    child_starts = [event for event in events if event['type'] == 'invocation.started' and event['targetId'] in ('llm', 'tool:get_sales')]
    branch_ids = {event['invocationId'] for event in events if event['type'] == 'invocation.started' and event['targetId'].startswith('node:')}
    assert child_starts and all(event['parentInvocationId'] in agent_ids | branch_ids for event in child_starts)
    assert len([event for event in events if event['type'] == 'interaction' and event['channelId'] == 'agent->lesson']) == 2
    failed = [event for event in events if event['type'] == 'invocation.ended' and event['status'] == 'failed']
    assert failed and any(event['error']['message'] == 'synthetic provider failure' for event in failed)
    tool_failures = [event for event in failed if event['error']['message'] == 'synthetic tool failure']
    assert len(tool_failures) == 2
    tool_failure = next(event for event in tool_failures if event['invocationId'] not in agent_ids)
    assert not any(event['type'] == 'interaction' and event.get('invocationId') == tool_failure['invocationId'] for event in events)
    assert len([event for event in events if event['type'] == 'usage.updated']) == 7
    assert {event['branchId'] for event in events if event['type'] == 'branch.started'} == {'branch-a', 'branch-b'}
    assert all(event.get('branchId') in {'branch-a', 'branch-b'} for event in child_starts if event['parentInvocationId'] in branch_ids)
    if len(sys.argv) > 1:
        Path(sys.argv[1]).write_text(path.read_text(encoding='utf-8'), encoding='utf-8')
    print(json.dumps({'events': len(events), 'agent_calls': len(agent_starts),
                      'child_calls': len(child_starts), 'failed_attempts': len(failed)}))
