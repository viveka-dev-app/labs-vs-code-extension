from typing import TypedDict
from langgraph.graph import StateGraph, START, END
from viveka.sales import get_sales

class State(TypedDict, total=False):
    region: str
    facts: dict
    route: str

def load(s):
    return {'facts': get_sales(s['region'])}

def escalate(s):
    return {'route':'corrective_review'}

def normal(s):
    return {'route':'standard_review'}

def build():
    g = StateGraph(State)
    for fn in (load, escalate, normal):
        g.add_node(fn.__name__, fn)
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
