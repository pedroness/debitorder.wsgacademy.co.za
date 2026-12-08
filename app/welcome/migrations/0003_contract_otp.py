from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("welcome", "0002_alter_contract_options"),
    ]

    operations = [
        migrations.AddField(
            model_name="contract",
            name="otp_hash",
            field=models.CharField(blank=True, default="", max_length=64),
        ),
        migrations.AddField(
            model_name="contract",
            name="otp_expires",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="contract",
            name="otp_channel",
            field=models.CharField(blank=True, default="", max_length=8),
        ),
        migrations.AddField(
            model_name="contract",
            name="otp_attempts",
            field=models.PositiveSmallIntegerField(default=0),
        ),
        migrations.AddField(
            model_name="contract",
            name="confirmed_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
    ]
