from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from api.services import import_delivery_workbook


class Command(BaseCommand):
    help = "Import the backend delivery workbook into the configured database."

    def add_arguments(self, parser):
        parser.add_argument(
            "--file",
            dest="file_path",
            help="Workbook path (defaults to backend/data/cafe_data.xlsx).",
        )

    def handle(self, *args, **options):
        workbook_path = Path(
            options["file_path"] or settings.BASE_DIR / "data" / "cafe_data.xlsx"
        ).expanduser()
        if not workbook_path.is_file():
            raise CommandError(f"Workbook does not exist: {workbook_path}")

        try:
            totals = import_delivery_workbook(workbook_path)
        except (KeyError, ValueError, OSError) as exc:
            raise CommandError(f"Could not import {workbook_path}: {exc}") from exc

        self.stdout.write(
            self.style.SUCCESS(
                f"Workbook imported from {workbook_path}. "
                f"Database now contains {totals['cafes']} cafes and "
                f"{totals['stops']} stops."
            )
        )