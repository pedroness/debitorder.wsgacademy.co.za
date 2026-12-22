import base64
import logging
from pathlib import Path

from django.conf import settings
from django.http import HttpResponse, JsonResponse
from django.shortcuts import redirect, render
from django.template.loader import render_to_string
from django.views.decorators.http import require_GET, require_http_methods

from .addresses import AddressLookupError, reverse_address, search_addresses
from .documents import (
    FormError,
    PHONE_DIAL,
    build_document,
    form_context,
    local_phone_display,
    phone_country_rows,
    selected_phone_country,
    signature_png,
    split_stored_phone,
)
from .models import Contract
from .otp import check_code, confirmation_notice, issue_code, send_signed_copy, stored_cell

logger = logging.getLogger(__name__)


def home(request):
    return render(request, "welcome/form.html", form_context())


@require_GET
def address_search(request):
    try:
        results = search_addresses(request.GET.get("q", ""))
    except AddressLookupError:
        results = []
    return JsonResponse({"results": results})


@require_GET
def address_here(request):
    try:
        latitude = float(request.GET.get("lat", ""))
        longitude = float(request.GET.get("lon", ""))
    except ValueError:
        return JsonResponse({"address": ""})
    if not (-90 <= latitude <= 90 and -180 <= longitude <= 180):
        return JsonResponse({"address": ""})
    try:
        address = reverse_address(latitude, longitude)
    except AddressLookupError:
        address = ""
    return JsonResponse({"address": address})


def agreement_pdf(document, signature=b""):
    logo = (Path(settings.BASE_DIR) / "static" / "welcome" / "wsg-logo.png").resolve().as_uri()
    signature_uri = ""
    if signature:
        signature_uri = "data:image/png;base64," + base64.b64encode(signature).decode("ascii")
    html = render_to_string(
        "welcome/pdf.html",
        {"values": document, "logo_uri": logo, "signature_uri": signature_uri},
    )
    from weasyprint import HTML

    return HTML(string=html).write_pdf()


def posted_fields(data):
    return [
        {"name": key, "value": value}
        for key, values in data.lists()
        if key not in {"csrfmiddlewaretoken", "signature"}
        for value in values
    ]


@require_http_methods(["GET", "POST"])
def preview(request):
    if request.method == "GET":
        return redirect("welcome:home")
    try:
        document = build_document(request.POST)
    except FormError as exc:
        context = form_context(request.POST, exc.message)
        return render(request, "welcome/form.html", context, status=400)
    pdf_bytes = agreement_pdf(document)
    response = render(request, "welcome/preview.html", {
        "pdf_b64": base64.b64encode(pdf_bytes).decode("ascii"),
        "fields": posted_fields(request.POST),
    })
    # Chrome's PDF viewer is blocked by DENY and same-origin opener policy.
    response.headers["X-Frame-Options"] = "SAMEORIGIN"
    response.headers["Cross-Origin-Opener-Policy"] = "unsafe-none"
    return response


@require_http_methods(["GET", "POST"])
def pdf(request):
    if request.method == "GET":
        return redirect("welcome:home")
    previewing = request.POST.get("preview") == "1"
    try:
        document = build_document(request.POST)
        raw_signature = request.POST.get("signature", "")
        if previewing and not raw_signature.strip():
            signature = b""
        else:
            signature = signature_png(raw_signature)
    except FormError as exc:
        context = form_context(request.POST, exc.message)
        return render(request, "welcome/form.html", context, status=400)

    pdf_bytes = agreement_pdf(document, signature)
    if previewing:
        response = HttpResponse(pdf_bytes, content_type="application/pdf")
        response["Content-Disposition"] = 'inline; filename="wsg-forms.pdf"'
        return response

    contract = Contract.objects.create(
        reference=document["reference"],
        payload=document,
        signature_png=signature,
        pdf=pdf_bytes,
    )
    issue_code(contract)
    request.session["signed_contract_id"] = contract.pk
    response = redirect("welcome:confirm")
    response.delete_cookie("wsg_draft", samesite="Lax")
    return response


def signed_contract(request):
    contract_id = request.session.get("signed_contract_id")
    if not contract_id:
        return None
    return Contract.objects.filter(pk=contract_id).first()


def signed_pdf(contract):
    filename = f"{contract.reference or 'wsg-forms'}.pdf"
    response = HttpResponse(bytes(contract.pdf), content_type="application/pdf")
    response["Content-Disposition"] = f'attachment; filename="{filename}"'
    return response


def signed_page(request, contract):
    if request.GET.get("download") == "1":
        return signed_pdf(contract)
    return render(request, "welcome/signed.html", {
        "emailed_to": request.session.get("signed_copy_email") or "",
        "download_name": f"{contract.reference or 'wsg-forms'}.pdf",
    })


def contract_cell(contract):
    payload = contract.payload if isinstance(contract.payload, dict) else {}
    return (payload.get("cell") or "").strip()


def update_cellphone(contract, raw, country=""):
    iso = selected_phone_country(country) if country else split_stored_phone(raw)[0]
    local = local_phone_display(raw, iso)
    dial = PHONE_DIAL.get(iso, PHONE_DIAL["ZA"])
    stored = stored_cell(f"{dial} {local}" if local else raw)
    if not stored:
        return "Enter a valid cellphone number."
    payload = dict(contract.payload or {})
    old = (payload.get("cell") or "").strip()
    payload["cell"] = stored
    lines = payload.get("lines")
    if isinstance(lines, list) and old:
        payload["lines"] = [
            {**line, "cell": stored} if isinstance(line, dict) and line.get("cell") == old else line
            for line in lines
        ]
    contract.payload = payload
    contract.pdf = agreement_pdf(payload, bytes(contract.signature_png or b""))
    contract.save(update_fields=["payload", "pdf"])
    issue_code(contract)
    return ""


@require_http_methods(["GET", "POST"])
def confirm(request):
    contract = signed_contract(request)
    if contract is None:
        return redirect("welcome:home")
    if contract.otp_confirmed:
        return signed_page(request, contract)
    error = ""
    changing = request.GET.get("change") == "1"
    if request.method == "POST" and request.POST.get("change_cell") == "1":
        error = update_cellphone(
            contract,
            request.POST.get("cell_number", ""),
            request.POST.get("cell_country", ""),
        )
        if error:
            changing = True
        else:
            return redirect("welcome:confirm")
    elif request.method == "POST" and request.POST.get("resend") == "1":
        issue_code(contract)
    elif request.method == "POST":
        error = check_code(contract, request.POST.get("code", ""))
        if not error:
            emailed_to = ""
            try:
                if send_signed_copy(contract):
                    emailed_to = (contract.payload.get("email") or "").strip()
            except Exception:
                logger.exception(
                    "Could not email the signed agreement for %s",
                    contract.reference,
                )
            request.session["signed_copy_email"] = emailed_to
            return signed_page(request, contract)
    cell = contract_cell(contract)
    cell_country, cell_number = split_stored_phone(cell)
    if request.method == "POST" and request.POST.get("change_cell") == "1":
        cell_country = selected_phone_country(request.POST.get("cell_country") or cell_country)
        cell_number = local_phone_display(request.POST.get("cell_number", ""), cell_country) or request.POST.get("cell_number", "")
    return render(request, "welcome/confirm.html", {
        "contract": contract,
        "notice": confirmation_notice(contract),
        "cell": cell,
        "cell_country": cell_country,
        "cell_number": cell_number,
        "phone_countries": phone_country_rows(),
        "changing": changing,
        "error": error,
    })
