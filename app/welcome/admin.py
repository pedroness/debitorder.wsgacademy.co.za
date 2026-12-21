from django.contrib import admin
from django.http import Http404, HttpResponse
from django.urls import path, reverse
from django.utils.html import format_html

from .exports import upload_csv
from .models import Contract


def payload_value(contract, key):
    value = contract.payload.get(key, "") if isinstance(contract.payload, dict) else ""
    return value or "—"


def contract_payment_type(contract):
    payload = contract.payload if isinstance(contract.payload, dict) else {}
    return "upfront" if payload.get("payment_type") == "upfront" else "debit"


class PaymentTypeFilter(admin.SimpleListFilter):
    title = "payment type"
    parameter_name = "payment_type"

    def lookups(self, request, model_admin):
        return (
            ("debit", "Debit order"),
            ("upfront", "3 months upfront"),
        )

    def queryset(self, request, queryset):
        if self.value() == "upfront":
            return queryset.filter(payload__payment_type="upfront")
        if self.value() == "debit":
            return queryset.exclude(payload__contains={"payment_type": "upfront"})
        return queryset


class FormsCompletedFilter(admin.SimpleListFilter):
    title = "forms completed"
    parameter_name = "forms_completed"

    def lookups(self, request, model_admin):
        return (
            ("yes", "Completed"),
            ("no", "Not completed"),
        )

    def queryset(self, request, queryset):
        if self.value() == "yes":
            return queryset.filter(otp_confirmed=True)
        if self.value() == "no":
            return queryset.filter(otp_confirmed=False)
        return queryset


@admin.register(Contract)
class ContractAdmin(admin.ModelAdmin):
    list_display = (
        "account_holder",
        "payment_type",
        "bank",
        "account_number",
        "monthly_amount",
        "reference",
        "created_at",
        "forms_completed",
        "mandate",
    )
    list_filter = (PaymentTypeFilter, FormsCompletedFilter)
    list_display_links = ("account_holder",)
    search_fields = ("reference", "payload__holder", "payload__bank", "payload__account")
    ordering = ("-created_at",)
    change_list_template = "admin/welcome/contract/change_list.html"
    readonly_fields = (
        "account_holder",
        "payment_type",
        "bank",
        "account_number",
        "monthly_amount",
        "reference",
        "created_at",
        "forms_completed",
        "mandate",
    )
    fields = readonly_fields

    def has_add_permission(self, request):
        return False

    def account_holder(self, obj):
        holder = payload_value(obj, "holder")
        if holder != "—":
            return holder
        return payload_value(obj, "student_name")

    account_holder.short_description = "Account holder"

    def payment_type(self, obj):
        return "3 months upfront" if contract_payment_type(obj) == "upfront" else "Debit order"

    payment_type.short_description = "Payment type"

    def forms_completed(self, obj):
        return obj.otp_confirmed

    forms_completed.boolean = True
    forms_completed.short_description = "Forms completed"
    forms_completed.admin_order_field = "otp_confirmed"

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
        payload = obj.payload if isinstance(obj.payload, dict) else {}
        label = "Agreement" if payload.get("payment_type") == "upfront" else "Debit mandate"
        return format_html('<a href="{}">{}</a>', url, label)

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
