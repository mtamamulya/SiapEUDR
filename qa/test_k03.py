"""Tes kontrak, kasus tepi, dan pembanding enumerasi independen untuk K03."""

from datetime import date, timedelta
from itertools import combinations
from random import Random
import unittest
from unittest.mock import patch

from planner import plan_lots
from qa.demo_k03 import accept, run, snapshot


ORDER = dict(target_kg=100, budget_idr=1000, start_on="2026-12-29", due_on="2027-01-02",
             commodity="ARABIKA", grade="A", priority="INCLUSIVE")


def lot(code, kg=100, price=5, farmer=None, day=1, **changes):
    ready = date.fromisoformat(ORDER["start_on"]) + timedelta(days=day-1)
    row = dict(lot_id="id-"+code, lot_code=code, farmer_id=farmer or "F"+code,
               plot_id="P"+code, kg=kg, price_idr_kg=price, ready_on=ready.isoformat(),
               lot_version=1, eligible=True)
    return {**row, **changes}


def brute_force(order, lots, excluded):
    """Periksa semua himpunan kecil tanpa memakai fungsi internal planner."""
    optimum = {}
    for n in range(1, len(lots)+1):
        for selection in combinations(lots, n):
            if sum(r["kg"] for r in selection) != order["target_kg"]:
                continue
            day = max(r["ready_on"] for r in selection)
            cost = sum(r["price_idr_kg"]*r["kg"] for r in selection)
            farmers = len({r["farmer_id"] for r in selection})
            ids = {r["lot_id"] for r in selection}
            if ids in excluded or day > order["due_on"] or cost > order["budget_idr"]:
                continue
            omitted = tuple(sorted(r["lot_code"] for r in lots if r not in selection))
            scores = {"FAST": (day, cost, -farmers, omitted),
                      "INCLUSIVE": (-farmers, cost, day, omitted)}
            if day < order["due_on"]:
                scores["BALANCED"] = (cost, -farmers, day, omitted)
            for name, score in scores.items():
                if name not in optimum or score < optimum[name][0]:
                    optimum[name] = score, ids
    return {name: x[1] for name, x in optimum.items()}


class DemoTests(unittest.TestCase):
    def test_all_references(self):
        results, checks = run()
        self.assertEqual(len(checks), 6)
        self.assertEqual(results["partial"]["shortfall_kg"], 500)
        self.assertEqual(results["day_4"]["available_kg"], 10150)
        self.assertIn("INCLUSIVE", results["day_4"]["plans"][0]["strategies"])

    def test_same_farmer_on_demo(self):
        order, raw = snapshot()
        lots = accept(raw, {r["lot_id"] for r in raw if r["evidence_state"] == "MISSING"})
        # Dua lot 100 kg bisa dipisahkan. Dua lot 400 kg wajib sama-sama dipilih
        # karena surplus hanya 300 kg.
        for pair, expected in [(("L001", "L002"), {1, 2}), (("L088", "L089"), {2})]:
            edited = [dict(r, farmer_id="SHARED") if r["lot_id"] in pair else r for r in lots]
            counts = set()
            for plan in plan_lots(order, edited)["plans"]:
                chosen = [r for r in edited if r["lot_id"] in plan["lot_ids"]]
                counts.add(sum(r["farmer_id"] == "SHARED" for r in chosen))
                self.assertEqual(plan["farmer_count"], len({r["farmer_id"] for r in chosen}))
                self.assertEqual(sum(r["kg"] for r in chosen), 10000)
            self.assertEqual(counts, expected)


class PlannerTests(unittest.TestCase):
    def test_merge_on_same_selection(self):
        result = plan_lots(ORDER, [lot("B", 50, farmer="A"), lot("A", 50, farmer="A")])
        self.assertEqual(len(result["plans"]), 1)
        plan = result["plans"][0]
        self.assertEqual(plan["farmer_count"], 1)
        self.assertEqual(plan["lot_ids"], ["id-A", "id-B"])
        self.assertEqual(set(plan["strategies"]), {"FAST", "INCLUSIVE", "BALANCED"})

    def test_reserve_and_budget_boundary(self):
        result = plan_lots(ORDER, [lot("A", day=5, price=10)])
        self.assertEqual(result["by_strategy"]["BALANCED"]["reason"], "NO_RESERVE_DAY")
        self.assertEqual(result["plans"][0]["cost_idr"], 1000)

    def test_reject_combination_not_individual_lots(self):
        items = [lot("A", 50), lot("B", 50), lot("C", 50, price=6)]
        excluded = [{"id-B", "id-A"}, {"id-A", "id-C"}]
        result = plan_lots(ORDER, items, excluded)
        self.assertEqual(result["plans"][0]["lot_ids"], ["id-B", "id-C"])
        self.assertEqual(plan_lots(ORDER, items, excluded+[["id-C","id-B"]])["reason"], "ALL_EXCLUDED")

    def test_filter_and_version_metadata(self):
        items = [lot("A", current_version=2), lot("B", geo_status="UNKNOWN"),
                 lot("C", grade="B"), lot("D", commodity="ROBUSTA"),
                 lot("E", reserved_ref="OTHER"), lot("F", eligible=False),
                 lot("G", day=6), lot("H", evidence_state="MISSING"),
                 lot("I", active_allocation_id="old"), lot("J", lot_version=2)]
        result = plan_lots(dict(ORDER, snapshot_id="s", order_version=4), items)
        self.assertEqual(result["available_kg"], 100)
        self.assertEqual(result["plans"][0]["lot_versions"], {"id-J": 2})
        self.assertEqual((result["snapshot_id"], result["order_version"]), ("s", 4))

    def test_diagnostics(self):
        for items, reason in [([], "INSUFFICIENT_STOCK"), ([lot("A", day=6)], "DEADLINE"),
                              ([lot("A", 60), lot("B", 60)], "NO_EXACT_WEIGHT"),
                              ([lot("A", price=11)], "BUDGET_EXCEEDED")]:
            result = plan_lots(ORDER, items)
            self.assertEqual((result["solver_status"], result["reason"], result["plans"]),
                             ("INFEASIBLE", reason, []))

    def test_timeout_before_and_after_first_solution(self):
        self.assertEqual(plan_lots(ORDER, [lot("A")], timeout_s=0)["solver_status"], "UNKNOWN")
        with patch("planner.lots.perf_counter", side_effect=[0, 0, 4, 4]):
            result = plan_lots(ORDER, [lot("A"), lot("B", price=1)])
        self.assertEqual(result["solver_status"], "FEASIBLE")
        self.assertEqual(result["reason"], "TIME_LIMIT")
        self.assertEqual(result["plans"][0]["solver_status"], "FEASIBLE")

    def test_invalid_inputs(self):
        for bad in [dict(kg=0), dict(kg=100.0), dict(price_idr_kg=-2),
                    dict(eligible="true"), dict(ready_on="2026-02-29")]:
            with self.assertRaises(ValueError):
                plan_lots(ORDER, [lot("A", **bad)])
        with self.assertRaises(ValueError):
            plan_lots(ORDER, [lot("A"), lot("A")])
        with self.assertRaises(ValueError):
            plan_lots(dict(ORDER, target_kg=True), [lot("A")])

    def test_snapshot_is_reusable_and_order_independent(self):
        lots = [lot("A", 50), lot("B", 50), lot("C", 50)]
        original = [r.copy() for r in lots]
        forward = plan_lots(ORDER, lots)["plans"]
        self.assertEqual(forward, plan_lots(ORDER, lots[::-1])["plans"])
        self.assertEqual(forward[0]["lot_ids"], ["id-B", "id-C"])
        self.assertEqual(lots, original)

    def test_random_small_orders_against_all_subsets(self):
        rng = Random(20261230)
        for i in range(250):
            items = [lot(str(j), rng.randint(1, 5)*10, rng.randint(1, 8),
                         str(rng.randint(1, 4)), rng.randint(1, 6))
                     for j in range(rng.randint(3, 10))]
            rng.shuffle(items)
            order = dict(ORDER, target_kg=10*rng.randint(2, 16), budget_idr=rng.randint(150, 850))
            old = brute_force(order, items, [])
            blocked = list(old.values())[:i % 4]
            expected = brute_force(order, items, blocked)
            result = plan_lots(order, items, blocked)
            actual = {strategy: set(p["lot_ids"]) for p in result["plans"] for strategy in p["strategies"]}
            self.assertEqual(actual, expected, f"Kasus {i}")
            self.assertEqual(result["solver_status"], "OPTIMAL" if expected else "INFEASIBLE")


if __name__ == "__main__":
    unittest.main()
