"""Run a deterministic course lesson and validate its local trace envelope.

Explicitly executes the reviewed lesson module. Use only with trusted local
course source and a provider-free lesson. The extension performs additional
normalization before saving traces; this command checks producer behavior.
"""
import argparse
import json
import os
import subprocess
import sys
import tempfile
import uuid
from pathlib import Path


def validate(events, run_id):
    assert events, 'No Python trace events emitted'
    assert [e.get('producerSequence') for e in events] == list(range(1, len(events) + 1)), 'Producer order gap'
    assert len({e.get('eventId') for e in events}) == len(events), 'Duplicate event ID'
    assert all(e.get('schemaVersion') == 1 and e.get('runId') == run_id and
               e.get('producerId') == 'python' and isinstance(e.get('timestampMs'), int)
               for e in events), 'Invalid event envelope'
    starts = {e['attemptId']: e for e in events if e['type'] == 'invocation.started'}
    assert starts, 'No observed invocation'
    assert len(starts) == sum(e['type'] == 'invocation.started' for e in events), 'Duplicate attempt ID'
    ended = {e['attemptId']: e for e in events if e['type'] == 'invocation.ended'}
    assert set(starts) == set(ended), 'Open or orphaned invocation'
    ids = {e['invocationId'] for e in starts.values()}
    assert all(not e.get('parentInvocationId') or e['parentInvocationId'] in ids
               for e in starts.values()), 'Unmatched parent invocation'
    for e in events:
        if e['type'] == 'interaction' and e.get('invocationId'):
            assert e.get('attemptId') in starts, 'Return without observed start'
        if e['type'] == 'invocation.ended':
            assert e['invocationId'] == starts[e['attemptId']]['invocationId'], 'Mismatched ending'
    return len(starts)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('course_root', type=Path)
    parser.add_argument('lesson_id')
    parser.add_argument('--python', default=sys.executable)
    parser.add_argument('--module-arg', action='append', default=[])
    parser.add_argument('--expect-failure', action='store_true')
    args = parser.parse_args()
    course_root = args.course_root.resolve()
    course = json.loads((course_root / 'course.json').read_text(encoding='utf-8'))
    lesson = next((item for item in course['lessons'] if item['id'] == args.lesson_id), None)
    if not lesson or not lesson.get('run') or not lesson.get('execution', {}).get('enabled'):
        parser.error('Choose an execution-enabled runnable lesson')
    run = lesson['run']
    if run.get('requiresLlm') or run.get('requiresEmbedding'):
        parser.error('This validator runs provider-free lessons only')
    module = run['module']
    module_file = module.replace('.', '/') + '.py'
    if module_file not in lesson['files'] or not (course_root / course['projectRoot'] / module_file).is_file():
        parser.error('Run module is not a reviewed project file')
    run_id = str(uuid.uuid4())
    with tempfile.TemporaryDirectory(prefix='viveka-course-check-') as directory:
        path = Path(directory) / 'incoming.jsonl'
        env = {key: value for key, value in os.environ.items()
               if not key.upper().startswith(('VIVEKA_', 'OPENAI_', 'OPENROUTER_'))}
        env.update(VIVEKA_RUN_ID=run_id, VIVEKA_TRACE_PATH=str(path), PYTHONDONTWRITEBYTECODE='1')
        result = subprocess.run([args.python, '-m', module, *run['args'], *args.module_arg],
                                cwd=course_root / course['projectRoot'], env=env,
                                capture_output=True, text=True, timeout=30, check=False)
        if (result.returncode != 0) != args.expect_failure:
            raise AssertionError(f'Unexpected lesson exit code {result.returncode}')
        events = [json.loads(line) for line in path.read_text(encoding='utf-8').splitlines()] if path.exists() else []
        calls = validate(events, run_id)
        print(json.dumps({'lesson': args.lesson_id, 'exitCode': result.returncode,
                          'events': len(events), 'calls': calls}))


if __name__ == '__main__':
    main()
