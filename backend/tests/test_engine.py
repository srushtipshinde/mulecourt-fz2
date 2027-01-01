import unittest
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from mulecourt_engine.bench import analyze_pack, export_graphml
from mulecourt_engine.dataset import (
    generate_scale_scenario_pack,
    get_core_demo_pack,
    load_organizer_payload,
)


class TestMuleCourtPythonBackend(unittest.TestCase):
    def test_core_demo_pack_textbook_metrics(self) -> None:
        pack = get_core_demo_pack()
        res = analyze_pack(pack)
        by_id = {a["account"]["id"]: a for a in res["analyses"]}

        mule_b = by_id["ACC-MULE-B"]
        self.assertEqual(mule_b["traceRange"]["certainRangeOnward"], [40000, 50000])
        self.assertEqual(mule_b["traceRange"]["certainRangeInAccount"], [0, 10000])
        self.assertEqual(mule_b["traceRange"]["suggestedLien"], 7143)
        self.assertEqual(mule_b["verdict"], "Urgent review")

        kirana = by_id["ACC-KIRANA-01"]
        self.assertEqual(kirana["verdict"], "Clear")
        self.assertEqual(kirana["defence"]["unexplainedShare"], 0.0)

        metro = by_id["ACC-MERCH-INNOCENT"]
        self.assertEqual(metro["verdict"], "Clear")

        kavita = by_id["ACC-FREELANCE-01"]
        self.assertEqual(kavita["defence"]["outcome"], "Partially supported")
        self.assertEqual(kavita["verdict"], "Review")

        chit = by_id["ACC-CHIT-01"]
        self.assertEqual(chit["verdict"], "Review")
        self.assertEqual(chit["oneQuestion"]["ifTrueVerdict"], "Clear")

        self.assertGreater(res["freezePlan"]["precisionInnocentSaved"], 0)
        self.assertIn("<graphml", export_graphml(res["analyses"], pack["transactions"]))

    def test_scale_180_time_split_reduces_false_alerts(self) -> None:
        pack = generate_scale_scenario_pack()
        res = analyze_pack(pack)
        report = res["benchmarkReport"]
        self.assertGreater(report["trainCount"], 50)
        self.assertGreater(report["testCount"], 50)
        rules_m = report["metrics"][0]
        mc_m = report["metrics"][2]
        self.assertLess(mc_m["falseAlertRate"], rules_m["falseAlertRate"])
        self.assertGreaterEqual(mc_m["recall"], 0.85)

    def test_csv_upload_parser(self) -> None:
        csv_text = "\n".join([
            "id,from,to,amount,timestamp,channel,is_complaint,device_id",
            "T1,VICTIM-1,MULE-1,40000,2026-12-15T10:00:00+05:30,UPI-P2P,true,DEV-1",
            "T2,MULE-1,EXT-GAP,38000,2026-12-15T10:08:00+05:30,IMPS,false,DEV-1",
        ])
        pack = load_organizer_payload(csv_text, "test.csv")
        res = analyze_pack(pack)
        self.assertEqual(len(pack["transactions"]), 2)
        self.assertTrue(any(a["account"]["id"] == "MULE-1" for a in res["analyses"]))


if __name__ == "__main__":
    unittest.main()
