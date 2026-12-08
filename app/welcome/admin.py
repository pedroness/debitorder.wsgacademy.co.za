from django.contrib import admin
from django.http import Http404, HttpResponse
from django.urls import path, reverse
from django.utils.html import format_html

from .exports import upload_csv
from .models import Contract


def payload_value(contract, key):
    value = contract.payload.get(key, "") if isinstance(contract.payload, dict) else ""
    return value or "—"


@admin.register(Contract)
class ContractAdmin(admin.ModelAdmin):
    list_display = (
        "account_holder",
        "bank",
        "account_number",
        "monthly_amount",
        "reference",
        "created_at",
        "otp_confirmed",
        "mandate",
    )
    list_display_links = ("account_holder",)
    search_fields = ("reference", "payload__holder", "payload__bank", "payload__account")
    ordering = ("-created_at",)
    change_list_template = "admin/welcome/contract/change_list.html"
    readonly_fields = (
        "account_holder",
        "bank",
        "account_number",
        "monthly_amount",
        "reference",
        "created_at",
        "otp_confirmed",
        "mandate",
    )
    fields = readonly_fields

    def has_add_permission(self, request):
        return False

    def account_holder(self, obj):
        return payload_value(obj, "holder")

    account_holder.short_description = "Account holder"

    def bank(self, obj):
        return payload_value(obj, "bank")

    def account_number(self, obj):
        return payload_value(obj, "account")

    account_number.short_description = "Account number"

    def monthly_amount(self, obj):
        return payload_value(obj, "amount")

    monthly_amount.short_description = "Monthly amount"

    def mandate(self, obj):
        url = reverse("admin:welcome_contract_mandate", args=[obj.pk])
        return format_html('<a href="{}">Debit mandate</a>', url)

    mandate.short_description = "Debit mandate"

    def get_urls(self):
        return [
            path(
                "export/",
                self.admin_site.admin_view(self.export_view),
                name="welcome_contract_export",
            ),
            path(
                "<path:object_id>/mandate/",
                self.admin_site.admin_view(self.mandate_view),
                name="welcome_contract_mandate",
            ),
            *super().get_urls(),
        ]

    def export_view(self, request):
        content = upload_csv(self.get_queryset(request))
        response = HttpResponse(content, content_type="text/csv")
        response["Content-Disposition"] = 'attachment; filename="debit-orders.csv"'
        return response

    def mandate_view(self, request, object_id):
        contract = self.get_object(request, object_id)
        if contract is None:
            raise Http404
        response = HttpResponse(bytes(contract.pdf), content_type="application/pdf")
        filename = f"{contract.reference or contract.pk}.pdf"
        response["Content-Disposition"] = f'inline; filename="{filename}"'
        response["Cache-Control"] = "no-store"
        return response
