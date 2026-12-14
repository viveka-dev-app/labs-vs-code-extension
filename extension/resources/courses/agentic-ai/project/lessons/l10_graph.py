"""Deterministic graph exercise based on the author's Lesson 10."""
from typing import TypedDict
from langgraph.graph import StateGraph, START, END
from lessons.l08_database import sales_for


class State(TypedDict, total=False):
    region: str
    facts: dict[str, int] | None
    route: str


def load(state: State) -> State:
    return {"facts": sales_for(state["region"])}


def corrective(state: State) -> State:
    return {"route": "corrective_review"}


def normal(state: State) -> State:
    return {"route": "standard_review"}


def build():
    graph = StateGraph(State)
    graph.add_node("load", load)
    graph.add_node("corrective", corrective)
    graph.add_node("normal", normal)
    graph.add_edge(START, "load")
    graph.add_conditional_edges("load", lambda state: "corrective" if state["facts"] and state["facts"]["variance"] < 0 else "normal", {"corrective": "corrective", "normal": "normal"})
    graph.add_edge("corrective", END)
    graph.add_edge("normal", END)
    return graph.compile()


if __name__ == "__main__":
    for region in ("North", "South"):
        print(region, build().invoke({"region": region}))
