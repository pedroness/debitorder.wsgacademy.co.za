from django.db import migrations, models


def mark_already_confirmed(apps, schema_editor):
    Contract = apps.get_model("welcome", "Contract")
    Contract.objects.filter(confirmed_at__isnull=False).update(otp_confirmed=True)


class Migration(migrations.Migration):

    dependencies = [
        ("welcome", "0003_contract_otp"),
    ]

    operations = [
        migrations.AddField(
            model_name="contract",
            name="otp_confirmed",
            field=models.BooleanField(default=False, verbose_name="OTP confirmed"),
        ),
        migrations.RunPython(mark_already_confirmed, migrations.RunPython.noop),
    ]
