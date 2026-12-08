from django.db import models


class Contract(models.Model):
    reference = models.CharField(max_length=32, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)
    payload = models.JSONField()
    signature_png = models.BinaryField()
    pdf = models.BinaryField()
    otp_hash = models.CharField(max_length=64, blank=True, default="")
    otp_expires = models.DateTimeField(null=True, blank=True)
    otp_channel = models.CharField(max_length=8, blank=True, default="")
    otp_attempts = models.PositiveSmallIntegerField(default=0)
    otp_confirmed = models.BooleanField(default=False, verbose_name="OTP confirmed")
    confirmed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "debit order"
        verbose_name_plural = "debit orders"
