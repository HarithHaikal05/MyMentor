
from django.core.management.base import BaseCommand

from scheduling.services import (
    update_expired_appointments,
)


class Command(BaseCommand):

    help = (
        "Update expired scheduled appointments "
        "to incomplete status."
    )

    def handle(self, *args, **options):

        updated_count = update_expired_appointments()

        self.stdout.write(
            self.style.SUCCESS(
                f"Successfully updated "
                f"{updated_count} appointment(s)."
            )
        )
