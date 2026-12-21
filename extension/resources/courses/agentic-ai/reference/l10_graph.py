from typing import TypedDict
from langgraph.graph import StateGraph, START, END
from viveka_trace import recorder, current_component
from viveka.sales import get_sales

class State(TypedDict, total=False):
    region: str
    facts: dict
    route: str

def load(s):
    with recorder.observed_call(current_component(), 'tool:get_sales', 'get_sales', 'tool'):
        facts = get_sales(s['region'])
    return {'facts': facts}

def escalate(s):
    return {'route':'corrective_review'}

def normal(s):
    return {'route':'standard_review'}

def traced(fn):
    def wrapped(s):
        branch = fn.__name__ if fn.__name__ in ('escalate', 'normal') else None
        with recorder.observed_call('lesson', f'node:{fn.__name__}', fn.__name__, 'agent', branch_id=branch, source_kind='orchestrator'):
            return fn(s)
    return wrapped

def build():
    g = StateGraph(State)
    for fn in (load, escalate, normal):
        g.add_node(fn.__name__, traced(fn))
    g.add_edge(START, 'load')
    g.add_conditional_edges('load',
        lambda s: 'escalate' if s['facts']['months_below_target'] else 'normal',
        {'escalate':'escalate','normal':'normal'})
    g.add_edge('escalate', END)
    g.add_edge('normal', END)
    return g.compile()

if __name__ == '__main__':
    graph = build()
    print(graph.get_graph().draw_mermaid())
    print(graph.invoke({'region':'Bengaluru'}))
    print(graph.invoke({'region':'Mumbai'}))
