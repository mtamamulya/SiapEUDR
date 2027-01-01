"""Dokumen mini sintetis untuk memeriksa detektor, bukan kontrak server."""
import unittest
from qa.periksa_openapi import check


class Routes(unittest.TestCase):
    def test_detects_unresolved_routes(self):
        issues = check({"openapi":"3.1.0","paths":{}})
        self.assertIn("C02 GET /approvals belum ditemukan", issues)
        self.assertIn("PRD POST /approvals/{}/decision belum ditemukan", issues)

    def test_parameter_ref_and_write_rules(self):
        spec = {"openapi":"3.1.0", "paths":{
            "/v1/orders/{order_id}":{"patch":{"parameters":[{"$ref":"#/components/parameters/key"}]}},
            "/v1/approvals":{"get":{}},
            "/v1/orders/{order_id}/events":{"get":{"parameters":[{"in":"query","name":"after_seq"}]}}
        }, "components":{"parameters":{"key":{"in":"header","name":"Idempotency-Key","required":True}}}}
        issues = check(spec)
        self.assertEqual([i for i in issues if "PATCH" in i],
                         ["PRD PATCH /orders/{} belum mendeklarasikan header wajib if-match"])
        self.assertIn("C02 GET /approvals belum mendeklarasikan parameter active", issues)
        self.assertFalse(any("events" in issue for issue in issues))

    def test_v1_server_and_missing_prefix(self):
        doc = {"openapi":"3.0.3","paths":{"/lots":{"get":{}}}}
        self.assertIn("PRD GET /lots belum ditemukan", check(doc))
        doc["servers"] = [{"url":"/v1"}]
        self.assertNotIn("PRD GET /lots belum ditemukan", check(doc))

    def test_untrusted_references_never_resolved(self):
        for target in ("https://invalid.example/route", "#/paths/~1v1~1me"):
            with self.assertRaises(ValueError):
                check({"openapi":"3.1.0","paths":{"/v1/me":{"$ref":target}}})
