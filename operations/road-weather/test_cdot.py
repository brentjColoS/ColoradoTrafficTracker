import json
import unittest

import cdot


NOW = 1_700_000_000
UPDATED = (NOW - 10) * 1000 + 301


def body(*features):
    return json.dumps({"type": "FeatureCollection", "features": features}).encode()


def station(fields=None, **overrides):
    fields = fields if fields is not None else {"TEMP_AIR_TEMPERATURE": "24° F"}
    return {
        "geometry": {"type": "Point", "coordinates": [-105.5, 39.7]},
        "properties": {
            "routeId": "I 70", "stationIdentifier": "OpenTMS-Weather1",
            "linearReference": 206, "dataUpdated": UPDATED,
            "rwisData": [{"name": name, "value": value} for name, value in fields.items()],
            **overrides,
        }
    }


def report(a=220, b=202, route="I-70", direction="W", text="Snow with ice", **overrides):
    return {"properties": {
        "route": route, "active": True, "eventDelayed": False, "updated": UPDATED,
        "id": "COSEG-1",
        "eventReport": {
            "agencyAttribution": {"agencyName": "Colorado Department of Transportation"},
            "location": {"routeDesignator": route, "linkDirection": direction,
                         "primaryPoint": {"linearReference": a}, "secondaryPoint": {"linearReference": b}},
            "eventDescription": {"tellMeText": text},
        },
        **overrides,
    }}


class WeatherTests(unittest.TestCase):
    def test_station_values_preserve_absence_and_zero_without_assuming_surface(self):
        row, = cdot.stations(body(station({
            "TEMP_AIR_TEMPERATURE": "-6° F",
            "TEMP_DEW_POINT": "-9°F",
            "PAVEMENT_SURFACE_TEMPERATURE": "0° F",
            "WIND_AVG_SPEED": "3 miles per hour",
            "WIND_MAX_SPEED": "12 miles per hour",
            "WIND_MAX_DIRECTION": "NW",
            "VIS_VISIBILITY": "0 miles",
            "PRECIP_PAST_HOUR": "1.2 inches",
            "PRECIP_RATE": "0 inches/hour",
            "PRECIP_PAST_3_HOURS": "3 inches",
            "TEMP_MAXIMUM_TEMPERATURE": "5° C",
            "TEMP_MINIMUM_TEMPERATURE": "-999° F",
        })), NOW)
        self.assertEqual((row["route"], row["id"], row["mm"]), ("I70", "OpenTMS-Weather1", 206))
        self.assertEqual((row["longitude"], row["latitude"]), (-105.5, 39.7))
        self.assertEqual((row["airF"], row["dewPointF"], row["pavementF"]), (-6, -9, 0))
        self.assertEqual((row["windMph"], row["gustMph"], row["gustDirection"]), (3, 12, "NW"))
        self.assertEqual((row["visibilityMiles"], row["precipRateInchesPerHour"]), (0, 0))
        self.assertEqual((row["precipitationInches"], row["precip3hInches"]), (1.2, 3))
        self.assertIsNone(row["surface"])
        self.assertIsNone(row["lowF"])
        self.assertIsNone(row["highF"])

    def test_station_scope_and_update_time_survive_old_and_duplicate_reports(self):
        old = (NOW - 86_400) * 1000
        rows = cdot.stations(body(
            station(), station(dataUpdated=old), station(dataUpdated=(NOW + 1) * 1000),
            station(routeId=None, route="I-25", linearReference=271, dataUpdated=old),
            station(routeId="US 70"), station(linearReference=274.1), station(route="I25"),
            station(routeId="I25", linearReference=207), station(localRoad=True),
        ), NOW)
        self.assertEqual([(x["route"], x["updated"]) for x in rows], [("I70", NOW - 10), ("I25", NOW - 86_400)])

    def test_station_freezing_flag_is_not_a_road_condition(self):
        sample = station({"PAVEMENT_SURFACE_TEMPERATURE": "36° F"}, status="FREEZING")
        row, = cdot.stations(body(sample), NOW)
        self.assertEqual((row["stationStatus"], row["pavementF"]), ("FREEZING", 36))
        self.assertIsNone(row["surface"])

    def test_invalid_only_station_payload_does_not_report_success(self):
        invalid = station()
        invalid["geometry"]["coordinates"].reverse()
        for feature in (invalid, station(route="I25"), station(linearReference=True), station(dataUpdated=NOW),
                        station(dataUpdated=None), station({}), station(rwisData={})):
            with self.subTest(feature=feature), self.assertRaises(ValueError):
                cdot.stations(body(feature), NOW)

    def test_clip_reversed_and_spanning_segments_without_reinterpreting_direction(self):
        west, shared = cdot.pavement(body(
            report(), report(updated=UPDATED - 60000, text="Old"),
            report(200.5, 290, "I25", "NOT_DIRECTIONAL", "Wet, scattered snow"),
        ), NOW)
        self.assertEqual(west, {"route": "I70", "id": "COSEG-1", "updated": NOW - 10,
                                "start": 206, "end": 220, "direction": "W", "text": "Snow with ice"})
        self.assertEqual((shared["route"], shared["start"], shared["end"]), ("I25", 208, 271))
        self.assertEqual(shared["direction"], "NOT_DIRECTIONAL")

    def test_skip_inactive_off_route_or_unusable_road_reports(self):
        mismatched = report()
        mismatched["properties"]["route"] = "I-25"
        other = report()
        other["properties"]["eventReport"]["agencyAttribution"]["agencyName"] = "Other"
        self.assertEqual(cdot.pavement(body(
            mismatched, other, report(route="US-70"), report(201, 206), report(275, 280),
            report(a=None), report(text="<html>"), report(active=False), report(eventDelayed=True),
            report(updated=(NOW + 1) * 1000), report(updated=None),
        ), NOW), [])

    def test_valid_no_reports_distinct_from_malformed_catalog(self):
        self.assertEqual(cdot.pavement(body(), NOW), [])
        for payload in (b"not JSON", b"{}", b"[]", b'{"features":{}}', body(None), body({"properties": {}})):
            for parse in (cdot.stations, cdot.pavement):
                with self.subTest(payload=payload, parse=parse), self.assertRaises(ValueError):
                    parse(payload, NOW)


if __name__ == "__main__":
    unittest.main()
