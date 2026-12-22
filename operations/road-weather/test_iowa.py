import unittest
from datetime import datetime
from urllib.parse import parse_qs, urlsplit

import iowa


NOW = int(datetime.fromisoformat("2026-12-22T01:00:00Z").timestamp())
HEADER = "station\tobtime\ttmpf\ttfs0\ttfs0_text\tsknt\tgust\tvsby\tpcpn"
SAMPLE = "CO071\t2026-12-22 00:40:00\t27\t31\tWet Below Freezing\t0\t14\t1.2\t"


def parse(*rows):
    return iowa.observations(("\r\n".join((HEADER, *rows)) + "\r\n").encode(), NOW)


class ArchiveTests(unittest.TestCase):
    def test_one_utc_window_for_both_corridors(self):
        parts = urlsplit(iowa.url(NOW))
        self.assertEqual((parts.scheme, parts.hostname, parts.path),
                         ("https", "mesonet.agron.iastate.edu", "/cgi-bin/request/rwis.py"))
        query = parse_qs(parts.query)
        self.assertEqual(query["stations"], ["CO010,CO037,CO065,CO071,CO158,CO164"])
        self.assertEqual(query["network"], ["CO_RWIS"])
        self.assertEqual(query["tz"], ["UTC"])
        self.assertEqual(query["sts"], ["2026-12-21T01:00:00Z"])
        self.assertEqual(query["ets"], ["2026-12-22T01:00:00Z"])

    def test_batch_keeps_intermediate_observations_and_distinct_sites(self):
        rows = parse(SAMPLE, SAMPLE.replace("00:40", "00:29"), SAMPLE,
                     SAMPLE.replace("CO071", "CO037"))
        self.assertEqual([(r["route"], r["updated"]) for r in rows],
                         [("I70", NOW - 1860), ("I25", NOW - 1200), ("I70", NOW - 1200)])
        reading = rows[-1]
        self.assertEqual(reading["windMph"], 0)
        self.assertEqual(reading["gustMph"], 16.1)
        self.assertEqual(reading["visibilityMiles"], 1.2)
        self.assertEqual(reading["surface"], "Wet Below Freezing")
        self.assertIsNone(reading["precipitationInches"])

    def test_missing_sensor_values_are_not_zero_or_dry(self):
        reading, = parse("CO037\t2026-12-22 01:00:00\t0\t-9999\tM\t-1\tNaN\t\t0")
        self.assertEqual(reading["airF"], 0)
        self.assertEqual(reading["precipitationInches"], 0)
        for key in ("pavementF", "surface", "windMph", "gustMph", "visibilityMiles"):
            self.assertIsNone(reading[key])

    def test_invalid_or_out_of_window_rows_do_not_become_history(self):
        self.assertEqual(parse(SAMPLE.replace("22 ", "21 "), SAMPLE.replace("00:40", "01:01"),
                               SAMPLE.replace("CO071", "CO999"), SAMPLE.replace("12-22", "02-30"),
                               "CO071\t2026-12-22 00:40:00\tM\tM\tunknown\t\t\t\t"), [])
        self.assertEqual(iowa.observations(b"Sorry, no results found for query!\n", NOW), [])
        for body in (b"", b"<html>error</html>", (HEADER + "\nCO071\tpartial").encode()):
            with self.assertRaises(ValueError):
                iowa.observations(body, NOW)


class ComparisonTests(unittest.TestCase):
    def setUp(self):
        self.iem, = parse(SAMPLE)
        self.cdot = dict(route="I70", id="CDOT-A", updated=self.iem["updated"] + 60,
                         latitude=39.721, longitude=-105.41, airF=27.3, pavementF=30.5)

    def test_latest_prior_observation_within_two_minutes_and_no_imputation(self):
        previous = dict(self.iem, updated=self.iem["updated"] - 60, airF=11)
        future = dict(self.iem, updated=self.cdot["updated"] + 1, airF=23)
        earlier = dict(self.cdot, updated=previous["updated"], pavementF=None)
        a, b = iowa.compare([earlier, self.cdot, self.cdot], [self.iem, previous, future])
        self.assertIsNone(a["pavementDeltaF"])
        self.assertIsNone(earlier["pavementF"])
        self.assertEqual((b["airDeltaF"], b["pavementDeltaF"]), (0.3, -0.5))
        self.assertEqual((b["cdotId"], b["iemId"]), ("CDOT-A", "CO071"))
        self.assertEqual((b["cdotUpdated"], b["iemObserved"], b["offsetSeconds"]),
                         (self.cdot["updated"], self.iem["updated"], 60))
        self.assertEqual(iowa.compare([self.cdot], [future]), [])
        self.assertEqual(iowa.compare([dict(self.cdot, updated=self.iem["updated"] + 121)], [self.iem]), [])

    def test_never_match_another_road_distant_or_ambiguous_sensors(self):
        for change in ({"route": "I25"}, {"latitude": 39.722}, {"longitude": None}, {"updated": None}):
            self.assertEqual(iowa.compare([dict(self.cdot, **change)], [self.iem]), [])
        self.assertEqual(iowa.compare([self.cdot, dict(self.cdot, id="CDOT-B")], [self.iem]), [])
        self.assertEqual(iowa.compare([self.cdot], [self.iem, dict(self.iem, id="CO065")]), [])
        self.assertEqual(iowa.compare([], [self.iem]), [])
        self.assertEqual(iowa.compare([self.cdot], []), [])

    def test_correction_at_same_observation_time_has_its_own_receipt(self):
        original = dict(self.iem, received=NOW)
        correction = dict(self.iem, received=NOW + 300, airF=28)
        pair, = iowa.compare([dict(self.cdot, received=NOW - 900)], [original, correction])
        self.assertEqual(pair["airDeltaF"], -0.7)
        self.assertEqual((pair["cdotReceived"], pair["iemReceived"]), (NOW - 900, NOW + 300))
