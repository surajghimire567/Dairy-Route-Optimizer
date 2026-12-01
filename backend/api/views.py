import math

from django.utils.dateparse import parse_date
from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from dairy_core.data.loader import read_rows
from dairy_core.routing.base import route_length
from dairy_core.routing.distance import build_distance_matrix
from dairy_core.routing.held_karp import HeldKarpSolver
from dairy_core.routing.nearest_2opt import TwoOptSolver
from dairy_core.routing.nearest_neighbour import NearestNeighbourSolver
from .models import Cafe, RoutePlan, Stop
from .services import import_delivery_rows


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
        except Exception as exc:
            return Response(
                {"error": f"Invalid workbook: {exc}"},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            totals = import_delivery_rows(rows)
        except ValueError as exc:
            return Response(
                {"error": str(exc)},
                status=status.HTTP_400_BAD_REQUEST,
            )
        return Response(totals, status=status.HTTP_200_OK)


@api_view(["GET"])
def list_dates(request):
    """Return all dates with delivery history, including dormant cafes."""
    dates = (
        Stop.objects.values_list("date", flat=True)
        .distinct()
        .order_by("-date")
    )
    return Response({"dates": list(dates)}, status=status.HTTP_200_OK)


@api_view(["GET"])
def list_cafes(request):
    """List cafes and their current active status for future route selection."""
    cafes = Cafe.objects.order_by("name")
    return Response(
        {
            "cafes": [
                {
                    "id": cafe.id,
                    "name": cafe.name,
                    "is_active": cafe.is_active,
                    "lat": cafe.lat,
                    "lng": cafe.lng,
                }
                for cafe in cafes
            ]
        },
        status=status.HTTP_200_OK,
    )


def _parse_cafe_ids(value, field_name="cafe_ids"):
    if not isinstance(value, list) or not value:
        raise ValueError(f"'{field_name}' must be a non-empty list of cafe IDs.")
    try:
        ids = [int(cafe_id) for cafe_id in value]
    except (TypeError, ValueError):
        raise ValueError(f"'{field_name}' must contain valid cafe IDs.") from None
    if len(ids) != len(set(ids)):
        raise ValueError(f"'{field_name}' cannot contain duplicate cafe IDs.")
    return ids


def _validate_coordinates(cafes):
    invalid = [
        cafe.name
        for cafe in cafes
        if cafe.lat is None
        or cafe.lng is None
        or not -90 <= cafe.lat <= 90
        or not -180 <= cafe.lng <= 180
    ]
    if invalid:
        return f"Cafes with missing or invalid GPS coordinates: {', '.join(invalid)}"
    return None


def _fuel_cost(distance, km_per_litre, fuel_price):
    return round((distance / km_per_litre) * fuel_price, 2)


@api_view(["POST"])
def plan_route(request):
    """Compare algorithms for a historical day or a manually selected plan."""
    date_value = request.data.get("date")
    mode = request.data.get("mode", "replay")
    if mode not in {"replay", "planning"}:
        return Response(
            {"error": "'mode' must be 'replay' or 'planning'."},
            status=status.HTTP_400_BAD_REQUEST,
        )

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

    parsed_date = parse_date(str(date_value)) if date_value else None
    if parsed_date is None:
        return Response(
            {"error": "'date' must use the YYYY-MM-DD format."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    if mode == "replay":
        stops = (
            Stop.objects.filter(date=parsed_date)
            .select_related("cafe")
            .order_by("cafe_id")
        )
        cafes = [stop.cafe for stop in stops]
    else:
        try:
            cafe_ids = _parse_cafe_ids(request.data.get("cafe_ids"))
        except ValueError as exc:
            return Response(
                {"error": str(exc)},
                status=status.HTTP_400_BAD_REQUEST,
            )
        cafe_map = {
            cafe.id: cafe
            for cafe in Cafe.objects.filter(id__in=cafe_ids, is_active=True)
        }
        missing_ids = [cafe_id for cafe_id in cafe_ids if cafe_id not in cafe_map]
        if missing_ids:
            return Response(
                {"error": f"Unknown or inactive cafe IDs: {missing_ids}."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        cafes = [cafe_map[cafe_id] for cafe_id in cafe_ids]

    if not cafes:
        return Response(
            {"error": "No delivery stops were found for this date or selection."},
            status=status.HTTP_404_NOT_FOUND,
        )

    coordinate_error = _validate_coordinates(cafes)
    if coordinate_error:
        return Response(
            {"error": coordinate_error},
            status=status.HTTP_400_BAD_REQUEST,
        )

    depot_coords = (27.776658239222513, 85.27811729837995)
    points = [depot_coords] + [(cafe.lat, cafe.lng) for cafe in cafes]
    matrix = build_distance_matrix(points)

    nn_order, nn_km = NearestNeighbourSolver().solve(matrix)
    opt_order, opt_km = TwoOptSolver().solve(matrix)
    hk_order, hk_km = HeldKarpSolver().solve(matrix)

    route_type = "planned" if mode == "planning" else "actual"
    existing_route = RoutePlan.objects.filter(
        date=parsed_date, route_type=route_type
    ).first()
    current_cafe_ids = [cafe.id for cafe in cafes]

    requested_manual_ids = request.data.get("manual_cafe_ids")
    if requested_manual_ids is None:
        if (
            existing_route
            and set(existing_route.cafe_order) == set(current_cafe_ids)
            and len(existing_route.cafe_order) == len(current_cafe_ids)
        ):
            manual_cafe_ids = list(existing_route.cafe_order)
        else:
            manual_cafe_ids = list(current_cafe_ids)
    else:
        try:
            manual_cafe_ids = _parse_cafe_ids(
                requested_manual_ids, field_name="manual_cafe_ids"
            )
        except ValueError as exc:
            return Response({"error": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

    if set(manual_cafe_ids) != set(current_cafe_ids) or len(manual_cafe_ids) != len(
        current_cafe_ids
    ):
        return Response(
            {"error": "The manual route must include every selected cafe exactly once."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    nodes = [
        {
            "id": 0,
            "cafe_id": None,
            "name": "Dairy Depot",
            "lat": depot_coords[0],
            "lng": depot_coords[1],
        }
    ] + [
        {
            "id": index + 1,
            "cafe_id": cafe.id,
            "name": cafe.name,
            "lat": cafe.lat,
            "lng": cafe.lng,
            "is_active": cafe.is_active,
        }
        for index, cafe in enumerate(cafes)
    ]
    node_id_by_cafe_id = {
        cafe.id: index + 1 for index, cafe in enumerate(cafes)
    }
    manual_order = [0] + [
        node_id_by_cafe_id[cafe_id] for cafe_id in manual_cafe_ids
    ] + [0]
    manual_km = route_length(matrix, manual_order)

    solvers = {
        "nearest_neighbour": (nn_order, nn_km),
        "two_opt": (opt_order, opt_km),
        "held_karp": (hk_order, hk_km),
    }
    solver_results = {
        key: {
            "order": order,
            "distance": distance,
            "fuel_cost": _fuel_cost(distance, km_per_litre, fuel_price),
        }
        for key, (order, distance) in solvers.items()
    }
    saved_route = None
    if (
        existing_route
        and len(existing_route.cafe_order) == len(current_cafe_ids)
        and set(existing_route.cafe_order) == set(current_cafe_ids)
    ):
        saved_order = [0] + [
            node_id_by_cafe_id[cafe_id] for cafe_id in existing_route.cafe_order
        ] + [0]
        saved_route = {
            "solver": existing_route.solver,
            "cafe_ids": existing_route.cafe_order,
            "order": saved_order,
            "distance": route_length(matrix, saved_order),
            "fuel_cost": _fuel_cost(
                route_length(matrix, saved_order), km_per_litre, fuel_price
            ),
        }

    return Response(
        {
            "date": parsed_date.isoformat(),
            "mode": mode,
            "n_stops": len(cafes),
            "nodes": nodes,
            "solvers": solver_results,
            "manual_route": {
                "cafe_ids": manual_cafe_ids,
                "order": manual_order,
                "distance": manual_km,
                "fuel_cost": _fuel_cost(manual_km, km_per_litre, fuel_price),
            },
            "saved_route": saved_route,
            "saving_km": round(nn_km - hk_km, 2),
            "saving_fuel_cost": round(
                solver_results["nearest_neighbour"]["fuel_cost"]
                - solver_results["held_karp"]["fuel_cost"],
                2,
            ),
        },
        status=status.HTTP_200_OK,
    )


@api_view(["POST"])
def save_route(request):
    """Save a chosen algorithm route or manually ordered route."""
    date_value = request.data.get("date")
    parsed_date = parse_date(str(date_value)) if date_value else None
    route_type = request.data.get("route_type")
    solver = request.data.get("solver")
    if parsed_date is None:
        return Response(
            {"error": "'date' must use the YYYY-MM-DD format."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    if route_type not in {"planned", "actual"}:
        return Response(
            {"error": "'route_type' must be 'planned' or 'actual'."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    if solver not in {
        "manual",
        "held_karp",
        "two_opt",
        "nearest_neighbour",
    }:
        return Response(
            {"error": "Choose a supported route solver."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    try:
        cafe_ids = _parse_cafe_ids(request.data.get("cafe_ids"))
        km_per_litre = float(request.data.get("km_per_litre", 10.0))
        fuel_price = float(request.data.get("fuel_price", 175.0))
    except (TypeError, ValueError) as exc:
        return Response(
            {"error": str(exc) or "Fuel settings must be numbers."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    if (
        not math.isfinite(km_per_litre)
        or not math.isfinite(fuel_price)
        or km_per_litre <= 0
        or fuel_price < 0
    ):
        return Response(
            {"error": "Fuel efficiency must be positive and fuel price non-negative."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    cafe_query = Cafe.objects.filter(id__in=cafe_ids)
    if route_type == "planned":
        cafe_query = cafe_query.filter(is_active=True)
    cafes_by_id = {cafe.id: cafe for cafe in cafe_query}
    if len(cafes_by_id) != len(cafe_ids):
        return Response(
            {"error": "A selected cafe is missing or inactive."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    if route_type == "actual":
        expected_ids = set(
            Stop.objects.filter(date=parsed_date).values_list("cafe_id", flat=True)
        )
        if expected_ids != set(cafe_ids):
            return Response(
                {"error": "An actual route must contain every cafe with a stop on that date exactly once."},
                status=status.HTTP_400_BAD_REQUEST,
            )

    cafes = [cafes_by_id[cafe_id] for cafe_id in cafe_ids]
    coordinate_error = _validate_coordinates(cafes)
    if coordinate_error:
        return Response(
            {"error": coordinate_error},
            status=status.HTTP_400_BAD_REQUEST,
        )
    depot_coords = (27.7172, 85.3240)
    matrix = build_distance_matrix(
        [depot_coords] + [(cafe.lat, cafe.lng) for cafe in cafes]
    )

    if solver != "manual":
        solver_instance = {
            "held_karp": HeldKarpSolver,
            "two_opt": TwoOptSolver,
            "nearest_neighbour": NearestNeighbourSolver,
        }[solver]()
        solver_order, _ = solver_instance.solve(matrix)
        cafe_order = [cafes[node_id - 1].id for node_id in solver_order[1:-1]]
    else:
        cafe_order = cafe_ids

    node_by_cafe_id = {
        cafe.id: index + 1 for index, cafe in enumerate(cafes)
    }
    stop_order = [0] + [
        node_by_cafe_id[cafe_id] for cafe_id in cafe_order
    ] + [0]
    distance = route_length(matrix, stop_order)
    route_plan, _ = RoutePlan.objects.update_or_create(
        date=parsed_date,
        route_type=route_type,
        defaults={
            "solver": solver,
            "stop_order": stop_order,
            "cafe_order": cafe_order,
            "km": distance,
            "fuel_cost": _fuel_cost(distance, km_per_litre, fuel_price),
        },
    )
    return Response(
        {
            "date": route_plan.date.isoformat(),
            "route_type": route_plan.route_type,
            "solver": route_plan.solver,
            "cafe_ids": route_plan.cafe_order,
            "distance": route_plan.km,
            "fuel_cost": route_plan.fuel_cost,
        },
        status=status.HTTP_200_OK,
    )
