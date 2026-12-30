"""Graf A04. Persetujuan diberikan melalui interrupt terpisah."""
from typing import TypedDict
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph import START,END,StateGraph
from langgraph.types import interrupt


class State(TypedDict,total=False):
    stage:str
    order_id:str


def build(service,role):
    def read(state):
        if state["order_id"]!=service.oid or role!="MANAGER":
            raise PermissionError("Pesanan atau peran tidak cocok")
        return {"stage":service.stage}

    def review(state):
        gate=service.pending.copy()
        response=interrupt(gate)
        # Balasan dikaitkan ke revisi yang ditampilkan, bukan teks bebas.
        if response.get("subject_id")!=gate["subject_id"]:
            raise ValueError("Revisi tidak cocok")
        return {"stage":service.decide(response,role)}

    def preview(state):
        service.preview_package(service.allocation["id"])
        return {"stage":service.stage}

    def route(state):
        if state["stage"]=="ALLOCATED":
            return "preview"
        if state["stage"] in ("WAIT_G2","WAIT_CONFIRM_DATE","WAIT_G3"):
            return "review"
        return END

    graph=StateGraph(State)
    for name,node in (("load",read),("review",review),("preview",preview)):
        graph.add_node(name,node)
        graph.add_conditional_edges(name,route)
    graph.add_edge(START,"load")
    return graph.compile(checkpointer=InMemorySaver())

