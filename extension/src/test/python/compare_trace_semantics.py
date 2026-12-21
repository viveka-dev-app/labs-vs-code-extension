"""Compare provider-free trace meaning across a producer migration.

UUIDs, timestamps, durations and interleaving order vary between runs.
"""
import json
import sys
from collections import Counter
from pathlib import Path


def signature(path):
    events = [json.loads(line) for line in Path(path).read_text(encoding='utf-8').splitlines()]
    starts = {e['invocationId']: e for e in events if e['type'] == 'invocation.started'}
    calls = Counter()
    for event in starts.values():
        parent = starts.get(event.get('parentInvocationId'))
        calls[(event['sourceId'], event['targetId'], event['operation'],
               event.get('branchId'), parent['targetId'] if parent else None)] += 1
    events_by_meaning = Counter()
    for event in events:
        kind = event['type']
        if kind == 'component.discovered':
            component = event['component']
            key = (kind, component['id'], component['kind'], component['label'])
        elif kind == 'channel.discovered':
            channel = event['channel']
            key = (kind, channel['id'], channel['sourceId'], channel['targetId'], channel['kind'])
        elif kind == 'interaction':
            call = starts.get(event.get('invocationId'))
            key = (kind, event['channelId'], event['outcome'],
                   call['targetId'] if call else None, event.get('branchId'))
        elif kind == 'invocation.ended':
            call = starts.get(event['invocationId'])
            error = event.get('error') or {}
            key = (kind, call['targetId'] if call else None, event['status'],
                   error.get('type'), event.get('branchId'))
        elif kind in ('branch.started', 'branch.ended'):
            key = (kind, event['branchId'], event.get('status'))
        elif kind == 'usage.updated':
            call = starts.get(event['invocationId'])
            usage = event['usage']
            key = (kind, call['targetId'] if call else None, event['revision'],
                   usage.get('inputTokens'), usage.get('outputTokens'))
        elif kind == 'invocation.started':
            continue
        else:
            key = (kind,)
        events_by_meaning[key] += 1
    return calls, events_by_meaning


before, after = map(signature, sys.argv[1:3])
assert before == after, {'calls_removed': before[0] - after[0],
                         'calls_added': after[0] - before[0],
                         'events_removed': before[1] - after[1],
                         'events_added': after[1] - before[1]}
print(json.dumps({'calls': sum(before[0].values()), 'events': sum(before[1].values()) + sum(before[0].values())}))
