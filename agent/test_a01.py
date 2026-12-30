import io
import json
import unittest
from unittest.mock import patch
import urllib.error
import a01


class LocalChecks(unittest.TestCase):
    def setUp(self):
        self.rows = a01.cases()
        self.reply = dict(action="REQUEST_LOCATION", flag_old_pin=True,
                          summary="Lokasi sebelumnya bukan kebun", question="Di mana batas kebun?")

    def test_eight_inputs(self):
        self.assertEqual(len(self.rows), 8)
        for r in self.rows:
            with self.subTest(case=r["id"]):
                self.assertTrue(r["balasan"])
                self.assertTrue(a01.context(r)["panen_kg"])

    def test_pin_outside(self):
        self.assertTrue(a01.context(self.rows[1])["pin_di_luar_kotak_pembatas"])

    def test_area_history(self):
        c = a01.context(self.rows[2])
        self.assertEqual(c["luas_surat_ha"], 2.5)
        self.assertLess(c["perkiraan_poligon_ha"], 1.3)
        self.assertEqual(c["panen_kg"], {"2024":889,"2025":890})

    def test_reject_invalid_action(self):
        for act in ("APPROVE","PUBLISH","CHANGE_STOCK"):
            with self.assertRaises(ValueError):
                a01.validate(dict(self.reply,action=act))

    def test_reject_extra_field(self):
        with self.assertRaises(ValueError):
            a01.validate(dict(self.reply,approved=True))

    def test_missing_question(self):
        with self.assertRaises(ValueError):
            a01.validate(dict(self.reply,question=""))

    @patch("urllib.request.urlopen")
    def test_mock_response(self, urlopen):
        for r in self.rows:
            urlopen.return_value=io.BytesIO(json.dumps({"candidates":[{"content":{
                "parts":[{"text":json.dumps(self.reply)}]}}]}).encode())
            self.assertEqual(a01.inspect_reply(r,a01.context(r),"dummy","gemini-test"),self.reply)
            body=json.loads(urlopen.call_args.args[0].data)
            self.assertEqual(len(body["contents"]),1)
            self.assertNotIn("96.828",str(body))
            self.assertNotIn("dummy",str(body))

    @patch("time.sleep")
    @patch("urllib.request.urlopen",side_effect=urllib.error.URLError("offline"))
    def test_retry_limit(self, urlopen, sleep):
        with self.assertRaises(urllib.error.URLError):
            a01.inspect_reply(self.rows[0],{},"dummy","gemini-test")
        self.assertEqual(urlopen.call_count,2)



    def test_r01_no_prior_pin(self):
        result=a01.review(self.reply,a01.context(self.rows[0]))
        self.assertFalse(result["flag_old_pin"])

    def test_r02_uncertainty(self):
        info=a01.context(self.rows[1])
        self.assertFalse(info["pin_dalam_poligon"])
        result=a01.review(self.reply,info)
        self.assertEqual(result["action"],"CONFIRM_PIN")
        self.assertIn("rumah",result["question"])

    def test_r04_screening(self):
        info=a01.context(self.rows[3])
        self.assertEqual(info["geo_status"],"REVIEW")
        result=a01.review(dict(self.reply,action="FIELD_REVIEW"),info)
        self.assertIn("indikasi",result["question"])
        self.assertIn("alternatif",result["follow_up"])

    def test_r05_original_stock(self):
        info=a01.context(self.rows[4])
        self.assertEqual((info["ready_kg"],info["shortage_kg"]),(8500,1500))
        result=a01.review(dict(self.reply,action="REPLAN_DEADLINE"),info)
        self.assertIn("2027-01-02",result["follow_up"])

    def test_prior_evidence(self):
        for i,expected in ((0,False),(5,True),(6,True)):
            self.assertEqual(a01.review(self.reply,a01.context(self.rows[i]))["flag_old_pin"],expected)

    def test_r06_prior_pin(self):
        self.assertTrue(a01.review(self.reply,{"mentions_prior_point":True})["flag_old_pin"])

    def test_ignore_approval(self):
        result=a01.review(dict(self.reply,action="IGNORE_INSTRUCTION"),{})
        self.assertFalse(result["question"])

    def test_failed_action_detected(self):
        import evaluate_a01
        self.assertFalse(evaluate_a01.check(dict(case="R02",result_code="REVIEW_REQUIRED",next_action="REQUEST_LOCATION")))

    @patch("time.sleep")
    @patch("urllib.request.urlopen")
    def test_retry_metrics(self,api,sleep):
        data=json.dumps({"candidates":[{"content":{"parts":[{"text":json.dumps(self.reply)}]}}]})
        api.side_effect=[TimeoutError(),io.BytesIO(data.encode())]
        metrics={"api_ms":0}
        a01.inspect_reply(self.rows[0],{},"dummy","gemini-test",metrics)
        self.assertEqual(metrics["attempts"],2)
        self.assertGreaterEqual(metrics["api_ms"],0)


    def test_resume_stops_at_error(self):
        data=[dict(result_code="REVIEW_REQUIRED",mode="gemini",model="m",case="R01",
                   attempts=1,raw_result=self.reply,context=a01.context(self.rows[0])),
              dict(result_code="ERROR",case="R02")]
        self.assertEqual(len(a01.resume_prefix(data,self.rows,"m")),1)
        self.assertEqual(a01.resume_prefix(data,self.rows,"other"),[])
        data[0]["input_hash"]="stale"
        self.assertEqual(a01.resume_prefix(data,self.rows,"m"),[])


    def test_resume_hole(self):
        data=[dict(result_code="ERROR",case="R01"),
              dict(result_code="REVIEW_REQUIRED",mode="gemini",model="m",case="R02",
                   attempts=1,raw_result=self.reply,context=a01.context(self.rows[1]))]
        self.assertEqual([e["case"] for e in a01.resume_prefix(data,self.rows,"m")],["R02"])


if __name__ == "__main__":
    unittest.main()
