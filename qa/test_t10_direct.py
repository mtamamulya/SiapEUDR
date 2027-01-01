"""Jalankan juga skenario T10 tanpa orkestrasi LangGraph. Transport Gemini tetap tiruan."""
from agent.a05 import test_a05


class DirectT10(test_a05.T10):
    direct = True
