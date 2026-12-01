import math

from django.db import transaction
from django.utils.dateparse import parse_date
from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from dairy_core.data.loader import build_stop_quantities, build_stops_by_day, read_rows
from dairy_core.routing.distance import build_distance_matrix
from dairy_core.routing.held_karp import HeldKarpSolver
from dairy_core.routing.nearest_2opt import TwoOptSolver
from dairy_core.routing.nearest_neighbour import NearestNeighbourSolver
from .models import Cafe, RoutePlan, Stop


class ImportView(APIView):
    parser_classes = [MultiPartParser]

    def post(self, request):
        workbook = request.FILES.get("file")
        if workbook is None:
            return Response(
                {"error": "No file uploaded. Send the Excel file under the 'file' key."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            rows = read_rows(workbook)
            stops_by_day = build_stops_by_day(rows)
            quantities_by_stop = build_stop_quantities(rows)
        except Exception as exc:
            return Response(
                {"error": f"Invalid workbook: {exc}"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not stops_by_day:
            return Response(
                {"error": "No valid delivery rows found in workbook."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            cafe_map = {}
            for cafe_names in stops_by_day.values():
                for name in cafe_names:
                    if name not in cafe_map:
                        cafe_obj, _ = Cafe.objects.get_or_create(name=name)
                        cafe_map[name] = cafe_obj

            stops_to_create = [
                Stop(cafe=cafe_map[name], date=day, kg=quantities_by_stop[(day, name)])
                for day, cafe_names in stops_by_day.items()
                for name in cafe_names
            ]
            Stop.objects.bulk_create(stops_to_create, ignore_conflicts=True)

        return Response(
            {"cafes": Cafe.objects.count(), "stops": Stop.objects.count()},
            status=status.HTTP_200_OK,
        )


@api_view(["GET"])
def list_dates(request):
    """Return distinct delivery dates that have active cafes."""
    dates = (
        Stop.objects.filter(cafe__is_active=True)
        .values_list("date", flat=True)
        .distinct()
        .order_by("-date")
    )
    return Response({"dates": list(dates)}, status=status.HTTP_200_OK)


@api_view(["POST"])
def plan_route(request):
    """Plan and compare routes for a date or a list of cafe IDs."""
    date_value = request.data.get("date")
    cafe_ids = request.data.get("cafe_ids")

    try:
        km_per_litre = float(request.data.get("km_per_litre", 10.0))
        fuel_price = float(request.data.get("fuel_price", 175.0))
    except (TypeError, ValueError):
        return Response(
            {"error": "'km_per_litre' and 'fuel_price' must be numbers."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    if (
        not math.isfinite(km_per_litre)
        or not math.isfinite(fuel_price)
        or km_per_litre <= 0
        or fuel_price < 0
    ):
        return Response(
            {"error": "'km_per_litre' must be positive and 'fuel_price' cannot be negative."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    if date_value:
        parsed_date = parse_date(str(date_value))
        if parsed_date is None:
            return Response(
                {"error": "'date' must use the YYYY-MM-DD format."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        stops = (
            Stop.objects.filter(date=parsed_date, cafe__is_active=True)
            .select_related("cafe")
            .order_by("cafe_id")
        )
        cafes = [stop.cafe for stop in stops]
    elif cafe_ids:
        if not isinstance(cafe_ids, list):
            return Response(
                {"error": "'cafe_ids' must be a list of cafe IDs."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        cafes = list(
            Cafe.objects.filter(id__in=cafe_ids, is_active=True).order_by("id")
        )
    else:
        return Response(
            {"error": "Either 'date' or 'cafe_ids' must be provided."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    if not cafes:
        return Response(
            {"error": "No active delivery stops found for the given input."},
            status=status.HTTP_404_NOT_FOUND,
        )

    invalid_coordinates = [
        cafe.name
        for cafe in cafes
        if cafe.lat is None
        or cafe.lng is None
        or not -90 <= cafe.lat <= 90
        or not -180 <= cafe.lng <= 180
    ]
    if invalid_coordinates:
        return Response(
            {"error": f"Cafes with missing or invalid GPS coordinates: {', '.join(invalid_coordinates)}"},
            status=status.HTTP_400_BAD_REQUEST,
        )

    depot_coords = (27.7172, 85.3240)
    points = [depot_coords] + [(cafe.lat, cafe.lng) for cafe in cafes]
    matrix = build_distance_matrix(points)

    nn_order, nn_km = NearestNeighbourSolver().solve(matrix)
    opt_order, opt_km = TwoOptSolver().solve(matrix)
    hk_order, hk_km = HeldKarpSolver().solve(matrix)

    def calc_fuel(distance):
        return round((distance / km_per_litre) * fuel_price, 2)

    nn_fuel = calc_fuel(nn_km)
    opt_fuel = calc_fuel(opt_km)
    hk_fuel = calc_fuel(hk_km)

    if date_value:
        RoutePlan.objects.update_or_create(
            date=parsed_date,
            defaults={
                "solver": "held_karp",
                "stop_order": hk_order,
                "km": hk_km,
                "fuel_cost": hk_fuel,
            },
        )

    nodes = [
        {"id": 0, "name": "Dairy Depot", "lat": depot_coords[0], "lng": depot_coords[1]}
    ] + [
        {"id": index + 1, "name": cafe.name, "lat": cafe.lat, "lng": cafe.lng}
        for index, cafe in enumerate(cafes)
    ]

    return Response(
        {
            "date": parsed_date.isoformat() if date_value else None,
            "n_stops": len(cafes),
            "nodes": nodes,
            "solvers": {
                "nearest_neighbour": {
                    "order": nn_order,
                    "distance": nn_km,
                    "fuel_cost": nn_fuel,
                },
                "two_opt": {
                    "order": opt_order,
                    "distance": opt_km,
                    "fuel_cost": opt_fuel,
                },
                "held_karp": {
                    "order": hk_order,
                    "distance": hk_km,
                    "fuel_cost": hk_fuel,
                },
            },
            "saving_km": round(nn_km - hk_km, 2),
            "saving_fuel_cost": round(nn_fuel - hk_fuel, 2),
        },
        status=status.HTTP_200_OK,
    )
