import json
import time
import uuid
from viveka.core import ART, ROOT, MODEL, TRACE_CASE
from viveka.agent import run_agent
from viveka.plan import make_plan
from viveka.retrieval import rag_answer

if __name__ == '__main__':
    cases = json.loads((ROOT/'data/eval_cases.json').read_text())
    handlers = {'tool':run_agent, 'plan':make_plan, 'rag':rag_answer}
    ART.mkdir(exist_ok=True)
    run = str(uuid.uuid4())
    out = ART / f'eval-{run}.jsonl'
    for case in cases:
        token = TRACE_CASE.set(f"{run}:{case['id']}")
        t = time.monotonic()
        try:
            value = handlers[case['kind']](case['prompt'])
            actual = value.model_dump() if hasattr(value,'model_dump') else value
            error = None
        except Exception as exc:
            actual, error = None, type(exc).__name__
        TRACE_CASE.reset(token)
        row = {**case, 'trace_case':f"{run}:{case['id']}", 'model':MODEL, 'ms':round((time.monotonic()-t)*1000),
               'actual':actual, 'error':error, 'manual_pass':None,
               'notes':'Review trace.jsonl for tool choice and arguments.'}
        with out.open('a', encoding='utf-8') as f:
            f.write(json.dumps(row)+'\n')
        print(case['id'], actual, error)
    print('Unscored evidence:', out)
