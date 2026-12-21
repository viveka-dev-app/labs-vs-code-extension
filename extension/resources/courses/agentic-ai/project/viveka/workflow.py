"""Role-separated graph; the controller owns state, routing and side effects."""
import asyncio
import json
import uuid
from typing import TypedDict, Literal
from pydantic import BaseModel, ConfigDict
from langgraph.graph import StateGraph, START, END
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.types import interrupt, Command
from viveka.core import ART, chat, trace
from viveka_trace import recorder, current_component
from viveka.plan import make_plan
from viveka.sales import get_sales, REGIONS
from viveka.retrieval import retrieve

class Draft(BaseModel):
    model_config = ConfigDict(extra='forbid')
    revenue: int
    target: int
    variance: int
    policy_ids: list[str]
    recommendation: str

class State(TypedDict, total=False):
    question: str
    run_id: str
    region: str
    facts: dict
    policies: list[dict]
    draft: dict
    verified: bool
    approved: bool
    report_path: str


def verify_draft(draft, facts, policies):
    return (all(draft.get(k) == facts[k] for k in ('revenue','target','variance'))
            and bool(draft.get('policy_ids'))
            and set(draft['policy_ids']) <= {p['id'] for p in policies})


def build_graph(llm=chat, use_mcp=False):
    def planner(s):
        plan = make_plan(s['question'], llm=llm)
        # Do not silently accept a model-invented region.
        named = [r for r in REGIONS if r.lower() in s['question'].lower()]
        if named != [plan.region]:
            raise ValueError('Specify exactly one supported region')
        trace('node', name='planner', run_id=s['run_id'])
        return {'region': plan.region}

    def analyst(s):
        if use_mcp:
            from viveka.mcp_client import fetch_sales
            with recorder.observed_call(current_component(), 'mcp:sales', 'fetch_sales', 'mcp_client'):
                facts = asyncio.run(fetch_sales(s['region']))
        else:
            with recorder.observed_call(current_component(), 'tool:get_sales', 'get_sales', 'tool'):
                facts = get_sales(s['region'])
        trace('node', name='analyst', run_id=s['run_id'])
        return {'facts': facts}

    def researcher(s):
        query = ('sales review revenue below target corrective action'
                 if s['facts']['months_below_target'] else 'report publication human review')
        with recorder.observed_call(current_component(), 'retriever:policy', 'retrieve policy', 'retriever'):
            policies = retrieve(query)
        trace('node', name='researcher', run_id=s['run_id'])
        return {'policies': policies}

    def writer(s):
        messages = [{'role':'system', 'content': 'Return a JSON object with '
                     'revenue, target, variance, policy_ids (list of IDs), '
                     'recommendation (string). Copy facts exactly. '
                     'Use only supplied policy. No unsupported claims.'},
                    {'role':'user', 'content': json.dumps({
                        'facts':s['facts'], 'policies':s['policies']})}]
        msg = llm(messages, response_format={'type':'json_object'})
        draft = Draft.model_validate_json(msg.content or '').model_dump()
        trace('node', name='writer', run_id=s['run_id'])
        return {'draft': draft}

    def reviewer(s):
        ok = verify_draft(s['draft'], s['facts'], s['policies'])
        trace('review', ok=ok, run_id=s['run_id'])
        return {'verified': ok}

    def approve(s):
        answer = interrupt({'draft':s['draft'], 'facts':s['facts']})
        return {'approved': answer is True}

    def publish(s):
        if not (s['verified'] and s['approved']):
            raise RuntimeError('Publication blocked')
        ART.mkdir(exist_ok=True)
        # UUID parser prevents arbitrary paths; repeat writes are idempotent.
        path = ART / f"report-{uuid.UUID(s['run_id'])}.json"
        path.write_text(json.dumps({'facts':s['facts'], 'draft':s['draft']},
                                   indent=2), encoding='utf-8')
        trace('publish', run_id=s['run_id'])
        return {'report_path': str(path)}

    def traced_node(fn):
        def wrapped(s):
            # LangGraph implements human approval by interrupting this node;
            # a pause is not a failed invocation or an observed return.
            if fn.__name__ == 'approve':
                return fn(s)
            with recorder.observed_call('workflow', f'node:{fn.__name__}', fn.__name__, 'agent', source_kind='orchestrator'):
                return fn(s)
        return wrapped

    g = StateGraph(State)
    for fn in (planner, analyst, researcher, writer, reviewer, approve, publish):
        g.add_node(fn.__name__, traced_node(fn))
    g.add_edge(START, 'planner')
    for a,b in [('planner','analyst'),('analyst','researcher'),
                ('researcher','writer'),('writer','reviewer')]:
        g.add_edge(a,b)
    g.add_conditional_edges('reviewer',
        lambda s: 'approve' if s['verified'] else END,
        {'approve':'approve', END:END})
    g.add_conditional_edges('approve',
        lambda s: 'publish' if s['approved'] else END,
        {'publish':'publish', END:END})
    g.add_edge('publish', END)
    return g.compile(checkpointer=InMemorySaver())


def start_review(graph, question):
    run_id = str(uuid.uuid4())
    config = {'configurable': {'thread_id':run_id}, 'recursion_limit':20}
    result = graph.invoke({'question':question, 'run_id':run_id}, config)
    return config, result


def finish_review(graph, config, approved):
    return graph.invoke(Command(resume=approved), config)
