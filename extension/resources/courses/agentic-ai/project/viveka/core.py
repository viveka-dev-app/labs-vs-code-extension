"""Small provider seam: only chat completion features used by the course."""
import json
import os
import time
import uuid
import re
import threading
from contextlib import contextmanager
from pathlib import Path
from contextvars import ContextVar

TRACE_CASE = ContextVar("trace_case", default=None)
TRACE_INVOCATION = ContextVar("trace_invocation", default=None)
TRACE_BRANCH = ContextVar("trace_branch", default=None)
TRACE_COMPONENT = ContextVar("trace_component", default='agent')

ROOT = Path(__file__).resolve().parents[1]
ART = ROOT / 'artifacts'
MODEL = os.environ.get('VIVEKA_MODEL')
BASE = os.getenv('VIVEKA_BASE_URL', 'http://127.0.0.1:11434/v1')
RUN_ID = os.environ.get('VIVEKA_RUN_ID')
TRACE_PATH = os.environ.get('VIVEKA_TRACE_PATH')
_LLM_CALLS = 0
_PRODUCER_SEQUENCE = 0
_EMIT_LOCK = threading.Lock()


def _safe_text(value, limit=4096):
    text = str(value)
    for pattern in (r'sk-[A-Za-z0-9_-]{10,}', r'Bearer\s+[A-Za-z0-9._-]{10,}',
                    r'(?i)(?:api[_-]?key|token|password|cookie)\s*[:=]\s*[^\s,;]+'):
        text = re.sub(pattern, '[redacted]', text)
    text = ''.join(ch for ch in text if ch >= ' ' or ch in '\n\t')
    return text[:limit]


def _safe_value(value):
    if isinstance(value, str):
        return _safe_text(value)
    if isinstance(value, dict):
        return {_safe_text(key, 80): _safe_value(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_safe_value(item) for item in value[:100]]
    return value if isinstance(value, (int, float, bool)) or value is None else _safe_text(value)


def _emit(event_type, **fields):
    """Emit a versioned run-scoped event when a run context is available."""
    global _PRODUCER_SEQUENCE
    if not RUN_ID or not TRACE_PATH:
        return
    try:
        parent = TRACE_INVOCATION.get()
        branch = TRACE_BRANCH.get()
        if parent and 'parentInvocationId' not in fields and event_type == 'invocation.started':
            fields['parentInvocationId'] = parent
        if branch and 'branchId' not in fields:
            fields['branchId'] = branch
        with _EMIT_LOCK:
            _PRODUCER_SEQUENCE += 1
            record = {
                'schemaVersion': 1,
                'eventId': str(uuid.uuid4()),
                'runId': RUN_ID,
                'producerId': 'python',
                'producerSequence': _PRODUCER_SEQUENCE,
                'timestampMs': int(time.time() * 1000),
                'type': event_type,
                **_safe_value(fields),
            }
            with open(TRACE_PATH, 'a', encoding='utf-8') as f:
                f.write(json.dumps(record, ensure_ascii=False) + '\n')
                f.flush()
    except Exception:
        pass


@contextmanager
def observed_call(source_id, target_id, operation, kind='other', branch_id=None):
    """Trace only the actual local call, its observed return, and its outcome."""
    invocation_id, attempt_id = str(uuid.uuid4()), str(uuid.uuid4())
    if branch_id:
        _emit('branch.started', branchId=branch_id,
              **({'parentInvocationId': TRACE_INVOCATION.get()} if TRACE_INVOCATION.get() else {}))
    request_id = f'{source_id}->{target_id}'
    return_id = f'{target_id}->{source_id}'
    _emit('component.discovered', component={'id':source_id,'kind':'orchestrator' if source_id in ('workflow','lesson') else 'agent','label':source_id})
    _emit('component.discovered', component={'id':target_id,'kind':kind,'label':operation})
    _emit('channel.discovered', channel={'id':request_id,'sourceId':source_id,'targetId':target_id,'kind':'request'})
    _emit('channel.discovered', channel={'id':return_id,'sourceId':target_id,'targetId':source_id,'kind':'return'})
    _emit('invocation.started', invocationId=invocation_id, attemptId=attempt_id,
          sourceId=source_id, targetId=target_id, channelId=request_id,
          operation=operation, attemptNumber=1, **({'branchId': branch_id} if branch_id else {}))
    started = time.monotonic()
    parent_token = TRACE_INVOCATION.set(invocation_id)
    component_token = TRACE_COMPONENT.set(target_id)
    branch_token = TRACE_BRANCH.set(branch_id) if branch_id else None
    try:
        yield invocation_id
    except Exception as exc:
        _emit('invocation.ended', invocationId=invocation_id, attemptId=attempt_id,
              status='failed', durationMs=round(1000*(time.monotonic()-started)),
              error={'category':'runtime','type':type(exc).__name__,
                     'message':_safe_text(exc),'origin':'runtime'})
        if branch_id:
            _emit('branch.ended', branchId=branch_id, status='failed')
        raise
    else:
        _emit('interaction', sourceId=target_id, targetId=source_id,
              channelId=return_id, kind='return', label=f'{operation} returned',
              outcome='ok', invocationId=invocation_id, attemptId=attempt_id)
        _emit('invocation.ended', invocationId=invocation_id, attemptId=attempt_id,
              status='succeeded', durationMs=round(1000*(time.monotonic()-started)))
        if branch_id:
            _emit('branch.ended', branchId=branch_id, status='succeeded')
    finally:
        TRACE_INVOCATION.reset(parent_token)
        TRACE_COMPONENT.reset(component_token)
        if branch_token is not None:
            TRACE_BRANCH.reset(branch_token)


def trace(event, **fields):
    ART.mkdir(exist_ok=True)
    with (ART / 'trace.jsonl').open('a', encoding='utf-8') as f:
        f.write(json.dumps({'time': time.time(), 'event': event, 'case': TRACE_CASE.get(), **fields},
                           ensure_ascii=False) + '\n')


def chat(messages, **kwargs):
    global _LLM_CALLS
    from openai import OpenAI
    client = OpenAI(base_url=BASE,
                    api_key=os.environ.get('VIVEKA_API_KEY'),
                    timeout=120, max_retries=0)
    start = time.monotonic()
    _LLM_CALLS += 1
    invocation_id = str(uuid.uuid4())
    attempt_id = str(uuid.uuid4())
    caller = TRACE_COMPONENT.get()
    _emit('component.discovered', component={'id':caller,'kind':'agent','label':caller})
    _emit('component.discovered', component={'id':'llm','kind':'llm','label':f'LLM ({MODEL})','modelHint':MODEL})
    _emit('channel.discovered', channel={'id':f'{caller}->llm','sourceId':caller,'targetId':'llm','kind':'request','label':'LLM request'})
    _emit('channel.discovered', channel={'id':f'llm->{caller}','sourceId':'llm','targetId':caller,'kind':'return','label':'LLM response'})
    _emit('invocation.started', invocationId=invocation_id, attemptId=attempt_id,
          sourceId=caller, targetId='llm', channelId=f'{caller}->llm',
          operation='chat', attemptNumber=1)
    try:
        result = client.chat.completions.create(
            model=MODEL, messages=messages, temperature=0,
            **kwargs)
    except Exception as exc:
        trace('llm_error', error=type(exc).__name__)
        _emit('invocation.ended', invocationId=invocation_id, attemptId=attempt_id,
              status='failed', durationMs=round(1000*(time.monotonic()-start)),
              error={'category':'provider','type':type(exc).__name__,'message':_safe_text(exc),'origin':'provider'})
        raise
    msg = result.choices[0].message
    if os.getenv('VIVEKA_CAPTURE') == '1':
        trace('protocol', request={'model':MODEL,'messages':messages,
                                   'temperature':0, **kwargs},
              response=result.model_dump(mode='json'))
    elapsed = round(1000*(time.monotonic()-start))
    trace('llm', model=MODEL, ms=elapsed,
          finish=result.choices[0].finish_reason,
          tools=[c.function.name for c in (msg.tool_calls or [])],
          usage=result.usage.model_dump() if result.usage else None)
    _emit('interaction', sourceId='llm', targetId=caller, channelId=f'llm->{caller}',
          kind='return', label='LLM response', outcome='ok',
          invocationId=invocation_id, attemptId=attempt_id)
    usage = None
    if result.usage is not None:
        ud = result.usage.model_dump() if hasattr(result.usage, 'model_dump') else {}
        cached = None
        details = ud.get('prompt_tokens_details') or {}
        if isinstance(details, dict):
            cached = details.get('cached_tokens')
        reasoning = None
        cdetails = ud.get('completion_tokens_details') or {}
        if isinstance(cdetails, dict):
            reasoning = cdetails.get('reasoning_tokens')
        usage = {
            'provider': os.getenv('VIVEKA_PROVIDER_ID') or 'openai-compatible',
            'model': getattr(result, 'model', None) or MODEL,
            'requestedModel': MODEL,
            'requestId': getattr(result, 'id', None),
            'inputTokens': ud.get('prompt_tokens'),
            'outputTokens': ud.get('completion_tokens'),
            'reasoningTokens': reasoning,
            'cachedReadTokens': cached,
            'cacheWriteTokens': None,
            'totalTokens': ud.get('total_tokens'),
            'pricingTier': 'standard',
            'modality': 'text',
            'source': 'provider_reported',
            'completeness': 'final',
            'durationMs': elapsed,
        }
        _emit('usage.updated', invocationId=invocation_id, attemptId=attempt_id,
              usage=usage, revision=1)
    _emit('invocation.ended', invocationId=invocation_id, attemptId=attempt_id,
          status='succeeded', durationMs=elapsed)
    return msg


def ask(system, user, llm=chat):
    msg = llm([{'role': 'system', 'content': system},
               {'role': 'user', 'content': user}])
    if not msg.content:
        raise ValueError('Model returned no answer')
    return msg.content
