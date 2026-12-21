"""Course-neutral producer for Viveka's local trace schema version 1.

Only observed calls are recorded. The extension owns run lifecycle and validates
this producer's JSONL before saving or displaying it.
"""

import json
import math
import os
import re
import threading
import time
import uuid
from contextlib import contextmanager
from contextvars import ContextVar, copy_context


_invocation = ContextVar('viveka_trace_invocation', default=None)
_branch = ContextVar('viveka_trace_branch', default=None)
_component = ContextVar('viveka_trace_component', default=None)


class TraceRecorder:
    """A best-effort, run-scoped JSONL producer with thread-safe ordering."""

    def __init__(self, run_id=None, path=None, producer_id='python', secret=None):
        self.run_id = run_id
        self.path = path
        self.producer_id = producer_id
        self._secret = secret
        self._sequence = 0
        self._write_failures = 0
        self._lock = threading.Lock()

    @classmethod
    def from_environment(cls):
        return cls(os.getenv('VIVEKA_RUN_ID'), os.getenv('VIVEKA_TRACE_PATH'),
                   secret=os.getenv('VIVEKA_API_KEY'))

    @property
    def write_failures(self):
        """Count failed writes without exposing event payloads or path details."""
        with self._lock:
            return self._write_failures

    def _safe_text(self, value, limit=4096):
        text = str(value)
        if self._secret:
            text = text.replace(self._secret, '[redacted]')
        for pattern in (r'sk-[A-Za-z0-9_-]{10,}', r'Bearer\s+[^\s,;]+',
                        r'(?i)(?:api[_-]?key|token|password|cookie)\s*[:=]\s*[^\s,;]+'):
            text = re.sub(pattern, '[redacted]', text)
        return ''.join(ch for ch in text if ch >= ' ' or ch in '\n\t')[:limit]

    def safe_text(self, value, limit=4096):
        """Redact a course-owned diagnostic before putting it in an event."""
        return self._safe_text(value, limit)

    def _safe_value(self, value, depth=0):
        if depth > 8:
            return '[truncated]'
        if isinstance(value, str):
            return self._safe_text(value)
        if isinstance(value, dict):
            return {self._safe_text(key, 80): self._safe_value(item, depth + 1)
                    for key, item in list(value.items())[:100]}
        if isinstance(value, (list, tuple)):
            return [self._safe_value(item, depth + 1) for item in value[:100]]
        if value is None or isinstance(value, bool) or isinstance(value, int):
            return value
        if isinstance(value, float):
            return value if math.isfinite(value) else None
        return self._safe_text(value)

    def emit(self, event_type, **fields):
        """Return False on unavailable transport or write failure; never log data."""
        if not self.run_id or not self.path:
            return False
        parent = _invocation.get()
        branch = _branch.get()
        if parent and 'parentInvocationId' not in fields and event_type == 'invocation.started':
            fields['parentInvocationId'] = parent
        if branch and 'branchId' not in fields:
            fields['branchId'] = branch
        with self._lock:
            record = {
                'schemaVersion': 1,
                'eventId': str(uuid.uuid4()),
                'runId': self.run_id,
                'producerId': self.producer_id,
                'producerSequence': self._sequence + 1,
                'timestampMs': int(time.time() * 1000),
                'type': event_type,
            }
            try:
                record.update(self._safe_value(fields))
                line = json.dumps(record, ensure_ascii=False, allow_nan=False) + '\n'
                with open(self.path, 'a', encoding='utf-8') as output:
                    output.write(line)
                    output.flush()
            except (OSError, TypeError, ValueError, RecursionError):
                self._write_failures += 1
                return False
            self._sequence += 1
            return True

    @contextmanager
    def observed_call(self, source_id, target_id, operation, kind='other', branch_id=None,
                      source_kind='agent'):
        """Record an observed request, outcome, and return only on normal completion."""
        invocation_id, attempt_id = str(uuid.uuid4()), str(uuid.uuid4())
        if branch_id:
            self.emit('branch.started', branchId=branch_id,
                      **({'parentInvocationId': _invocation.get()} if _invocation.get() else {}))
        request_id = f'{source_id}->{target_id}'
        return_id = f'{target_id}->{source_id}'
        self.emit('component.discovered', component={
            'id': source_id, 'kind': source_kind, 'label': source_id})
        self.emit('component.discovered', component={
            'id': target_id, 'kind': kind, 'label': operation})
        self.emit('channel.discovered', channel={
            'id': request_id, 'sourceId': source_id, 'targetId': target_id, 'kind': 'request'})
        self.emit('channel.discovered', channel={
            'id': return_id, 'sourceId': target_id, 'targetId': source_id, 'kind': 'return'})
        self.emit('invocation.started', invocationId=invocation_id, attemptId=attempt_id,
                  sourceId=source_id, targetId=target_id, channelId=request_id,
                  operation=operation, attemptNumber=1,
                  **({'branchId': branch_id} if branch_id else {}))
        started = time.monotonic()
        parent_token = _invocation.set(invocation_id)
        component_token = _component.set(target_id)
        branch_token = _branch.set(branch_id) if branch_id else None
        try:
            yield invocation_id
        except Exception as exc:
            self.emit('invocation.ended', invocationId=invocation_id, attemptId=attempt_id,
                      status='failed', durationMs=round(1000 * (time.monotonic() - started)),
                      error={'category': 'runtime', 'type': type(exc).__name__,
                             'message': self._safe_text(exc), 'origin': 'runtime'})
            if branch_id:
                self.emit('branch.ended', branchId=branch_id, status='failed')
            raise
        else:
            self.emit('interaction', sourceId=target_id, targetId=source_id,
                      channelId=return_id, kind='return', label=f'{operation} returned',
                      outcome='ok', invocationId=invocation_id, attemptId=attempt_id)
            self.emit('invocation.ended', invocationId=invocation_id, attemptId=attempt_id,
                      status='succeeded', durationMs=round(1000 * (time.monotonic() - started)))
            if branch_id:
                self.emit('branch.ended', branchId=branch_id, status='succeeded')
        finally:
            _invocation.reset(parent_token)
            _component.reset(component_token)
            if branch_token is not None:
                _branch.reset(branch_token)


def current_component(default='agent'):
    return _component.get() or default


def current_invocation():
    return _invocation.get()


def current_branch():
    return _branch.get()


@contextmanager
def invocation_context(invocation_id, component_id=None):
    """Parent manually instrumented child calls to an active invocation."""
    parent_token = _invocation.set(invocation_id)
    component_token = _component.set(component_id) if component_id is not None else None
    try:
        yield
    finally:
        _invocation.reset(parent_token)
        if component_token is not None:
            _component.reset(component_token)


def bind_context(fn):
    """Carry the current trace context into one worker-thread invocation."""
    context = copy_context()

    def wrapped(*args, **kwargs):
        return context.run(fn, *args, **kwargs)

    return wrapped


recorder = TraceRecorder.from_environment()
