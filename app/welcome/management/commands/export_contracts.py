from pathlib import Path

from django.core.management.base import BaseCommand

from welcome.exports import upload_csv
from welcome.models import Contract


class Command(BaseCommand):
    help = "Write every debit order to a CSV for the debit order system."

    def add_arguments(self, parser):
        parser.add_argument("path", help="CSV file to write.")

    def handle(self, path, **kwargs):
        destination = Path(path)
        destination.parent.mkdir(parents=True, exist_ok=True)
        contracts = Contract.objects.all()
        destination.write_text(upload_csv(contracts))
        self.stdout.write(f"Exported {contracts.count()} debit order(s) to {destination}")
