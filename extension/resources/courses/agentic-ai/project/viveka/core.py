"""Small provider seam: only chat completion features used by the course."""
import json
import os
import time
import uuid
from pathlib import Path
from contextvars import ContextVar
from viveka_trace import recorder, current_component

TRACE_CASE = ContextVar("trace_case", default=None)

ROOT = Path(__file__).resolve().parents[1]
ART = ROOT / 'artifacts'
MODEL = os.environ.get('VIVEKA_MODEL')
BASE = os.getenv('VIVEKA_BASE_URL', 'http://127.0.0.1:11434/v1')
_LLM_CALLS = 0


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
    caller = current_component()
    recorder.emit('component.discovered', component={'id':caller,'kind':'agent','label':caller})
    recorder.emit('component.discovered', component={'id':'llm','kind':'llm','label':f'LLM ({MODEL})','modelHint':MODEL})
    recorder.emit('channel.discovered', channel={'id':f'{caller}->llm','sourceId':caller,'targetId':'llm','kind':'request','label':'LLM request'})
    recorder.emit('channel.discovered', channel={'id':f'llm->{caller}','sourceId':'llm','targetId':caller,'kind':'return','label':'LLM response'})
    recorder.emit('invocation.started', invocationId=invocation_id, attemptId=attempt_id,
          sourceId=caller, targetId='llm', channelId=f'{caller}->llm',
          operation='chat', attemptNumber=1)
    try:
        result = client.chat.completions.create(
            model=MODEL, messages=messages, temperature=0,
            **kwargs)
    except Exception as exc:
        trace('llm_error', error=type(exc).__name__)
        recorder.emit('invocation.ended', invocationId=invocation_id, attemptId=attempt_id,
              status='failed', durationMs=round(1000*(time.monotonic()-start)),
              error={'category':'provider','type':type(exc).__name__,'message':recorder.safe_text(exc),'origin':'provider'})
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
    recorder.emit('interaction', sourceId='llm', targetId=caller, channelId=f'llm->{caller}',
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
        recorder.emit('usage.updated', invocationId=invocation_id, attemptId=attempt_id,
              usage=usage, revision=1)
    recorder.emit('invocation.ended', invocationId=invocation_id, attemptId=attempt_id,
          status='succeeded', durationMs=elapsed)
    return msg


def ask(system, user, llm=chat):
    msg = llm([{'role': 'system', 'content': system},
               {'role': 'user', 'content': user}])
    if not msg.content:
        raise ValueError('Model returned no answer')
    return msg.content
