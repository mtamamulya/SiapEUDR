"""Satu thread per pesanan. Identitas pengurus harus berasal dari server tepercaya."""
from typing import TypedDict
from .draft import FIELDS,normalize
from .checks import subject,run_check


class State(TypedDict,total=False):
    order_id:str
    version:int
    text:str
    fields:dict
    draft:dict
    missing:list
    stage:str
    confirmation:dict
    events:list
    lots:list
    snapshot_id:str
    documents:dict
    geo:dict
    totals:dict


def prepare(fields):
    draft,missing=normalize(fields)
    return dict(fields=fields,draft=draft,missing=missing,confirmation={},
                stage="CLARIFY" if missing else "WAIT_CONFIRM")


def decide(state,response,role):
    if role!="MANAGER" or not isinstance(response,dict):
        return dict(stage="BLOCKED",confirmation={})
    if (type(response.get("version")) is not int or response["version"]!=state["version"]
            or response.get("order_id")!=state["order_id"]):
        return dict(stage="BLOCKED",confirmation={})
    action=response.get("decision")
    if action=="EDIT":
        patch=response.get("patch")
        if not isinstance(patch,dict) or not patch or set(patch)-FIELDS.keys():
            return dict(stage="BLOCKED",confirmation={})
        return dict(**prepare({**state["fields"],**patch}),version=state["version"]+1)
    if action=="CONFIRM" and state["stage"]=="WAIT_CONFIRM" and not state["missing"]:
        return dict(stage="CHECKING",confirmation=dict(**subject(state),role=role,decision=action))
    return dict(stage="BLOCKED",confirmation={})


def build(extractor,tools,role):
    from langgraph.graph import StateGraph,START,END
    from langgraph.checkpoint.memory import InMemorySaver
    from langgraph.types import interrupt

    def parse(state):
        return dict(**prepare(extractor(state["text"])),events=[])

    def approval(state):
        response=interrupt(dict(**subject(state),stage=state["stage"],
                                questions={k:FIELDS[k] for k in state["missing"]}))
        return decide(state,response,role)

    def route(state):
        if state["stage"] in ("CLARIFY","WAIT_CONFIRM"):
            return "approval"
        return "get_inventory" if state["stage"]=="CHECKING" else END

    graph=StateGraph(State)
    graph.add_node("parse",parse)
    graph.add_node("approval",approval)
    graph.add_edge(START,"parse")
    graph.add_edge("parse","approval")
    graph.add_conditional_edges("approval",route)
    def make_step(tool):
        def step(state):
            return run_check(state,tools,tool)
        return step
    names=["get_inventory","check_documents","check_forest_overlap"]
    for name in names:
        graph.add_node(name,make_step(name))
    def after_step(state):
        return state["events"][-1]["next_action"] if state["stage"]=="CHECKING" else END
    for name in names[:-1]:
        graph.add_conditional_edges(name,after_step)
    graph.add_edge(names[-1],END)
    return graph.compile(checkpointer=InMemorySaver())

