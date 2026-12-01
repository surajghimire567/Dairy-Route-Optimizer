"""Application services for loading delivery history."""

from django.db import transaction

from dairy_core.data.loader import (
    build_stop_quantities,
    build_stops_by_day,
    read_rows,
)

from .models import Cafe, Stop


def import_delivery_rows(rows):
    """Persist valid workbook rows idempotently and return database totals."""
    stops_by_day = build_stops_by_day(rows)
    if not stops_by_day:
        raise ValueError("No valid delivery rows found in workbook.")

    quantities_by_stop = build_stop_quantities(rows)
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

    return {"cafes": Cafe.objects.count(), "stops": Stop.objects.count()}


def import_delivery_workbook(path):
    """Read and persist a delivery workbook from a backend-side file path."""
    return import_delivery_rows(read_rows(path))