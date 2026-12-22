import json
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import winter_current as weather


class WinterCurrentTest(unittest.TestCase):
    def setUp(self):
        self.now = 1800000000
        self.station = dict(route="I70", mm=218.123, latitude=39.69, longitude=-105.85,
                            updated=self.now - 600, pavementF=36, gustMph=0,
                            stationStatus="FREEZING", id="private", highF=58)
        self.road = dict(route="I25", start=208, end=217, updated=self.now - 14400,
                         direction="NOT_DIRECTIONAL", text="High wind, Dry", id="private")
        self.checks = {
            "stations": dict(result="ok", received=self.now, rows=[self.station]),
            "pavement": dict(result="ok", received=self.now, rows=[self.road]),
        }

    def project(self, elapsed=0):
        def snapshot(db, feed, at):
            self.assertEqual(at, self.now + elapsed)
            return self.checks[feed]
        return weather.current(snapshot, None, self.now + elapsed)

    def test_only_current_fields_and_original_times_cross_boundary(self):
        public = self.project()
        self.assertEqual(public["surface"], [dict(code="I25", start=208, end=217, direction="shared",
                                                 label="High wind, Dry", updated=self.now - 14400)])
        point, = public["stations"]
        self.assertEqual(point["coordinates"], [-105.85, 39.69])
        self.assertEqual(point["temperature"], 36)
        self.assertIsNone(point["surface"])
        self.assertEqual(point["gust"], 0)
        self.assertNotIn("private", json.dumps(public))
        self.assertNotIn("FREEZING", json.dumps(public))

    def test_each_source_expires_independently(self):
        self.assertFalse(self.project(1200)["stations"])
        self.assertIsNone(self.project(1500)["stationsCheckedAt"])
        self.assertTrue(self.project(1500)["surface"])
        self.assertIsNone(self.project(1800)["pavementCheckedAt"])
        self.checks["pavement"]["rows"] = []
        self.assertEqual(self.project()["pavementCheckedAt"], self.now)
        self.checks["pavement"]["result"] = "interrupted"
        self.assertIsNone(self.project()["pavementCheckedAt"])
        self.assertTrue(self.project()["stations"])

    def test_one_stale_or_future_station_does_not_hide_neighbors(self):
        self.checks["stations"]["rows"] += [
            dict(self.station, mm=220, updated=self.now - 1800),
            dict(self.station, mm=222, updated=self.now + 1),
            dict(self.station, route="I25", mm=250, pavementF=None, airF=0),
        ]
        rows = self.project(1)["stations"]
        self.assertEqual([(r["code"], r["marker"]) for r in rows], [("I70", 218.123), ("I25", 250)])
        self.assertIsNone(rows[1]["temperature"])
        self.assertEqual(rows[1]["airF"], 0)

    def test_direction_and_unknown_coverage(self):
        self.road["direction"] = "SOUTHBOUND"
        self.assertEqual(self.project()["surface"][0]["direction"], "SOUTHBOUND")
        self.road["direction"] = "UNKNOWN"
        self.assertEqual(self.project()["surface"], [])
        self.assertIsNone(self.project()["pavementCheckedAt"])

    def test_publish_never_exposes_intermediate_or_oversized_file(self):
        with tempfile.TemporaryDirectory() as directory:
            target = Path(directory) / "current.json"
            weather.publish(self.project(), target)
            with target.open() as previous:
                weather.publish(self.project(1800), target)
                self.assertEqual(json.load(previous), self.project())
            with self.assertRaises(ValueError):
                weather.publish({"oversized": "x" * 131072}, target)
            self.assertEqual(json.loads(target.read_bytes()), self.project(1800))
            self.assertEqual(list(target.parent.iterdir()), [target])
