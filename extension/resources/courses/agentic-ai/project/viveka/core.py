"""Small provider seam: only chat completion features used by the course."""
import json
import os
import time
from pathlib import Path
from contextvars import ContextVar

TRACE_CASE = ContextVar("trace_case", default=None)

ROOT = Path(__file__).resolve().parents[1]
ART = ROOT / 'artifacts'
MODEL = os.environ.get('VIVEKA_MODEL')
BASE = os.getenv('VIVEKA_BASE_URL', 'http://127.0.0.1:11434/v1')


def trace(event, **fields):
    ART.mkdir(exist_ok=True)
    with (ART / 'trace.jsonl').open('a', encoding='utf-8') as f:
        f.write(json.dumps({'time': time.time(), 'event': event, 'case': TRACE_CASE.get(), **fields},
                           ensure_ascii=False) + '\n')


def chat(messages, **kwargs):
    from openai import OpenAI
    client = OpenAI(base_url=BASE,
                    api_key=os.environ.get('VIVEKA_API_KEY'),
                    timeout=120, max_retries=0)
    start = time.monotonic()
    try:
        result = client.chat.completions.create(
            model=MODEL, messages=messages, temperature=0,
            **kwargs)
    except Exception as exc:
        trace('llm_error', error=type(exc).__name__)
        raise
    msg = result.choices[0].message
    if os.getenv('VIVEKA_CAPTURE') == '1':
        trace('protocol', request={'model':MODEL,'messages':messages,
                                   'temperature':0, **kwargs},
              response=result.model_dump(mode='json'))
    trace('llm', model=MODEL, ms=round(1000*(time.monotonic()-start)),
          finish=result.choices[0].finish_reason,
          tools=[c.function.name for c in (msg.tool_calls or [])],
          usage=result.usage.model_dump() if result.usage else None)
    return msg


def ask(system, user, llm=chat):
    msg = llm([{'role': 'system', 'content': system},
               {'role': 'user', 'content': user}])
    if not msg.content:
        raise ValueError('Model returned no answer')
    return msg.content
