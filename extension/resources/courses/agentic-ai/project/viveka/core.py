"""Small provider seam: only chat completion features used by the course."""
import json
import os
import time
import uuid
from pathlib import Path
from contextvars import ContextVar

TRACE_CASE = ContextVar("trace_case", default=None)

ROOT = Path(__file__).resolve().parents[1]
ART = ROOT / 'artifacts'
MODEL = os.environ.get('VIVEKA_MODEL')
BASE = os.getenv('VIVEKA_BASE_URL', 'http://127.0.0.1:11434/v1')
RUN_ID = os.environ.get('VIVEKA_RUN_ID')
TRACE_PATH = os.environ.get('VIVEKA_TRACE_PATH')
_LLM_CALLS = 0
_PRODUCER_SEQUENCE = 0


def _emit(event_type, **fields):
    """Emit a versioned run-scoped event when a run context is available."""
    global _PRODUCER_SEQUENCE
    if not RUN_ID or not TRACE_PATH:
        return
    try:
        _PRODUCER_SEQUENCE += 1
        record = {
            'schemaVersion': 1,
            'eventId': str(uuid.uuid4()),
            'runId': RUN_ID,
            'producerId': 'python',
            'producerSequence': _PRODUCER_SEQUENCE,
            'timestampMs': int(time.time() * 1000),
            'type': event_type,
            **fields,
        }
        with open(TRACE_PATH, 'a', encoding='utf-8') as f:
            f.write(json.dumps(record, ensure_ascii=False) + '\n')
            f.flush()
    except Exception:
        pass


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
    call_number = _LLM_CALLS
    invocation_id = str(uuid.uuid4())
    attempt_id = str(uuid.uuid4())
    _emit('component.discovered', component={'id':'agent','kind':'agent','label':'Agent'})
    _emit('component.discovered', component={'id':'llm','kind':'llm','label':f'LLM ({MODEL})','modelHint':MODEL})
    _emit('channel.discovered', channel={'id':'agent->llm','sourceId':'agent','targetId':'llm','kind':'request','label':'LLM request'})
    _emit('channel.discovered', channel={'id':'llm->agent','sourceId':'llm','targetId':'agent','kind':'return','label':'LLM response'})
    preview_input = json.dumps(messages)[:200]
    _emit('invocation.started', invocationId=invocation_id, attemptId=attempt_id,
          sourceId='agent', targetId='llm', channelId='agent->llm',
          operation='chat', attemptNumber=call_number,
          input={'text': preview_input, 'truncated': len(preview_input) >= 200, 'redacted': False})
    try:
        result = client.chat.completions.create(
            model=MODEL, messages=messages, temperature=0,
            **kwargs)
    except Exception as exc:
        trace('llm_error', error=type(exc).__name__)
        _emit('invocation.ended', invocationId=invocation_id, attemptId=attempt_id,
              status='failed', durationMs=round(1000*(time.monotonic()-start)),
              error={'category':'provider','type':type(exc).__name__,'message':str(exc),'origin':'provider'})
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
    _emit('interaction', sourceId='llm', targetId='agent', channelId='llm->agent',
          kind='return', label='LLM response', outcome='ok',
          payload={'text': (msg.content or '')[:200], 'truncated': len(msg.content or '') > 200, 'redacted': False})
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
            'provider': 'openai-compatible',
            'model': MODEL,
            'inputTokens': ud.get('prompt_tokens'),
            'outputTokens': ud.get('completion_tokens'),
            'reasoningTokens': reasoning,
            'cachedReadTokens': cached,
            'cacheWriteTokens': None,
            'totalTokens': ud.get('total_tokens'),
            'source': 'provider_reported',
            'completeness': 'final',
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
