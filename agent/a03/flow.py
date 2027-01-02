"""LangGraph untuk G1. DB layanan menyimpan revisi sebelum interrupt."""
from typing import TypedDict
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph import END,START,StateGraph
from langgraph.types import interrupt


class State(TypedDict,total=False):
    order_id:str
    session:dict


def build(service,role,plan=None):
    def restore(state):
        return {"session":service.get(state["order_id"])}

    def gate(state):
        session=state["session"]
        response=interrupt(session["pending"])
        return {"session":service.decide(state["order_id"],response,role,plan)}

    def route(state):
        return "gate" if state["session"]["stage"]=="WAIT_G1" else END

    graph=StateGraph(State)
    graph.add_node("restore",restore)
    graph.add_node("gate",gate)
    graph.add_edge(START,"restore")
    graph.add_conditional_edges("restore",route)
    graph.add_conditional_edges("gate",route)
    return graph.compile(checkpointer=InMemorySaver())

