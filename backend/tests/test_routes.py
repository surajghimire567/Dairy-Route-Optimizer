from datetime import date

from django.test import TestCase
from rest_framework.test import APIClient

from api.models import Cafe, RoutePlan, Stop


class RouteModeApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.active = Cafe.objects.create(
            name="Fire Ice",
            lat=27.7150,
            lng=85.3123,
            is_active=True,
        )
        self.dormant = Cafe.objects.create(
            name="Roadhouse",
            lat=27.7215,
            lng=85.3285,
            is_active=False,
        )
        self.other_active = Cafe.objects.create(
            name="Bricks",
            lat=27.7180,
            lng=85.3300,
            is_active=True,
        )
        self.replay_date = date(2026, 1, 5)
        Stop.objects.create(cafe=self.active, date=self.replay_date, kg=5)
        Stop.objects.create(cafe=self.dormant, date=self.replay_date, kg=4)

    def test_replay_includes_dormant_cafes_and_manual_order(self):
        response = self.client.post(
            "/api/routes/plan/",
            {
                "date": self.replay_date.isoformat(),
                "mode": "replay",
                "manual_cafe_ids": [self.dormant.id, self.active.id],
            },
            format="json",
        )

        self.assertEqual(response.status_code, 200, response.json())
        data = response.json()
        self.assertEqual(data["n_stops"], 2)
        self.assertEqual(
            data["manual_route"]["cafe_ids"],
            [self.dormant.id, self.active.id],
        )
        self.assertEqual(data["nodes"][2]["cafe_id"], self.dormant.id)

    def test_dates_include_history_for_dormant_cafes(self):
        response = self.client.get("/api/dates/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["dates"], [self.replay_date.isoformat()])

    def test_future_plan_accepts_manual_active_cafe_selection(self):
        response = self.client.post(
            "/api/routes/plan/",
            {
                "date": "2027-01-05",
                "mode": "planning",
                "cafe_ids": [self.other_active.id, self.active.id],
                "manual_cafe_ids": [self.active.id, self.other_active.id],
            },
            format="json",
        )

        self.assertEqual(response.status_code, 200, response.json())
        data = response.json()
        self.assertEqual(data["date"], "2027-01-05")
        self.assertEqual(data["n_stops"], 2)
        self.assertEqual(
            data["manual_route"]["cafe_ids"],
            [self.active.id, self.other_active.id],
        )

    def test_future_plan_rejects_dormant_cafe(self):
        response = self.client.post(
            "/api/routes/plan/",
            {
                "date": "2027-01-05",
                "mode": "planning",
                "cafe_ids": [self.dormant.id],
            },
            format="json",
        )
        self.assertEqual(response.status_code, 400)

    def test_save_and_replay_actual_route(self):
        response = self.client.post(
            "/api/routes/save/",
            {
                "date": self.replay_date.isoformat(),
                "route_type": "actual",
                "solver": "manual",
                "cafe_ids": [self.dormant.id, self.active.id],
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.json())
        saved = RoutePlan.objects.get(date=self.replay_date, route_type="actual")
        self.assertEqual(saved.cafe_order, [self.dormant.id, self.active.id])

        replay = self.client.post(
            "/api/routes/plan/",
            {"date": self.replay_date.isoformat(), "mode": "replay"},
            format="json",
        )
        self.assertEqual(replay.status_code, 200, replay.json())
        self.assertEqual(
            replay.json()["saved_route"]["cafe_ids"],
            [self.dormant.id, self.active.id],
        )