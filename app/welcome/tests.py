import re
import tempfile
from datetime import date, datetime
from pathlib import Path
from unittest.mock import patch
from zoneinfo import ZoneInfo

from django.conf import settings
from django.contrib.auth.models import User
from django.core import mail
from django.core.management import call_command
from django.template.loader import render_to_string
from django.test import Client, TestCase, override_settings

from welcome.documents import FormError, build_document, default_birthday, first_debit_date, format_zar, johannesburg_today, signature_png
from welcome.models import Contract

TINY_PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="


class DocumentTests(TestCase):
    def test_first_debit_date_uses_the_month_the_form_is_completed(self):
        self.assertEqual(first_debit_date("25th", date(2026, 12, 7)), date(2027, 1, 25))
        self.assertEqual(first_debit_date("1st", date(2026, 12, 7)), date(2027, 2, 1))
        self.assertEqual(first_debit_date("1st", date(2026, 6, 1)), date(2027, 2, 1))
        self.assertEqual(first_debit_date("", date(2026, 12, 26)), date(2027, 1, 25))
        self.assertEqual(first_debit_date("25th", date(2027, 1, 7)), date(2027, 1, 25))
        self.assertEqual(first_debit_date("1st", date(2027, 3, 4)), date(2027, 4, 1))
        self.assertEqual(build_document({
            "day": "1st",
            "cart_package": ["wsg-student"],
        }, today=date(2026, 12, 7))["start_date"], "1 February 2027")

    def test_home_defaults_the_debit_day_to_the_25th_of_this_month(self):
        response = Client().get("/")
        self.assertContains(response, 'value="25th" selected')
        self.assertNotContains(response, 'name="december"')
        self.assertNotContains(response, "December debit date")
        self.assertNotContains(response, 'name="start_date"')
        self.assertNotContains(response, "First deduction date")

    def test_build_document_prices_packages_and_names_on_the_server(self):
        document = build_document(
            {
                "first_name": "Thabo",
                "surname": "Mokoena",
                "holder": "Lerato Mokoena",
                "day": "25th",
                "bank": "Capitec Bank",
                "cart_package": ["wsg-student", "wsg-student", "wsg-student"],
                "cart_first": ["Thabo", "Thabo", "Thabo"],
                "cart_surname": ["Mokoena", "Mokoena", "Mokoena"],
            },
            today=date(2026, 12, 7),
        )
        self.assertEqual(document["student_name"], "Thabo Mokoena")
        self.assertEqual(document["holder"], "Lerato Mokoena")
        self.assertEqual(
            document["package"],
            "Monthly WSG Student (Thabo Mokoena), Monthly WSG Student (Thabo Mokoena), Monthly WSG Student (Thabo Mokoena)",
        )
        self.assertEqual(document["amount"], format_zar(3300))
        self.assertEqual(document["start_date"], "25 January 2027")
        self.assertEqual(document["join_date"], "7 December 2026")

    def test_birthday_defaults_to_the_same_day_eighteen_years_ago(self):
        self.assertEqual(default_birthday(date(2026, 12, 7)), date(2008, 12, 7))
        self.assertEqual(default_birthday(date(2024, 2, 29)), date(2006, 2, 28))
        self.assertEqual(build_document({
            "day": "25th",
            "cart_package": ["wsg-student"],
            "birthday": "2008-12-07",
        }, today=date(2026, 12, 7))["birthday"], "7 December 2008")
        self.assertEqual(build_document({
            "day": "25th",
            "cart_package": ["wsg-student"],
            "birthday": "07/12/2008",
        }, today=date(2026, 12, 7))["birthday"], "7 December 2008")
        with self.assertRaises(FormError) as invalid:
            build_document({
                "day": "25th",
                "cart_package": ["wsg-student"],
                "birthday": "32/12/2008",
            }, today=date(2026, 12, 7))
        self.assertEqual(invalid.exception.message, "Enter a valid birthday.")

    def test_home_birthday_picker_defaults_eighteen_years_ago(self):
        response = Client().get("/")
        self.assertContains(response, f'value="{default_birthday(johannesburg_today()).isoformat()}"')
        self.assertContains(response, 'type="date" name="birthday"')
        self.assertNotContains(response, "rolldate")

    def test_phones_default_to_south_africa_and_keep_another_country(self):
        document = build_document({
            "day": "25th",
            "cart_package": ["wsg-student"],
            "cell_country": "ZA",
            "cell_number": "082 331 9653",
            "emergency_tel_country": "GB",
            "emergency_tel_number": "20 7946 0958",
        }, today=date(2026, 12, 7))
        self.assertEqual(document["cell"], "+27 082 331 9653")
        self.assertEqual(document["emergency_tel"], "+44 20 7946 0958")
        for number in ("+27 82 331 9653", "0027823319653", "27823319653"):
            with self.assertRaises(FormError) as error:
                build_document({
                    "day": "25th",
                    "cart_package": ["wsg-student"],
                    "cell_country": "ZA",
                    "cell_number": number,
                }, today=date(2026, 12, 7))
            self.assertEqual(error.exception.message, "Enter the number without the country code.")
        with self.assertRaises(FormError) as student:
            build_document({
                "day": "25th",
                "cart_package": ["wsg-student"],
                "cart_cell_country": ["ZA"],
                "cart_cell_number": ["+27821111111"],
            }, today=date(2026, 12, 7))
        self.assertEqual(student.exception.message, "Enter the number without the country code.")

    def test_home_phone_country_defaults_to_south_africa(self):
        response = Client().get("/")
        self.assertContains(response, 'value="ZA" data-example="082 123 4567" data-name="South Africa" selected>🇿🇦 +27</option>', count=2)
        self.assertContains(response, 'placeholder="082 123 4567"', count=2)
        self.assertContains(response, 'class="contact-row"', count=2)
        self.assertContains(response, "<title>WSG Sign up</title>")
        self.assertContains(response, "<h1>WSG Sign up</h1>")
        self.assertNotContains(response, "WSG Fast Form")
        self.assertContains(response, "Complete this form to sign up. An autogenerated liability release and payment information is included.")
        self.assertNotContains(response, "Fill in details to sign up and auto generate the indemnity contract.")
        self.assertContains(response, 'name="payment_type" value="debit"')
        self.assertContains(response, 'name="payment_type" value="upfront"')
        self.assertContains(response, "3 months upfront")
        self.assertContains(response, "Send proof of payment to Monique Swart at")
        self.assertContains(response, 'href="mailto:monique@wsgacademy.co.za"')
        self.assertContains(response, "Capitec Business")
        self.assertContains(response, "WSG Academy")
        self.assertContains(response, "1056171197")
        self.assertContains(response, 'id="payment-reference">your full name, no spaces</span>')
        self.assertContains(response, 'id="upfront-finish" hidden')
        self.assertContains(response, 'type="email" name="email"')
        self.assertContains(response, 'pattern="[^@\\s]+@[^@\\s]+\\.[^@\\s]{2,}"')
        self.assertContains(response, ">Your Address<input")
        self.assertNotContains(response, "step-count")
        self.assertContains(response, "© WSG ACADEMY - 2026")
        self.assertNotContains(response, "Welcome forms")
        self.assertNotContains(response, "Class and payment information")
        self.assertContains(response, "Payment Person")
        self.assertNotContains(response, "Complete each form, then select Next")
        self.assertContains(response, 'class="form-tabs" role="tablist" aria-label="Forms" hidden')
        self.assertContains(response, 'id="tab-payment" aria-controls="step-payment" aria-selected="true"')
        self.assertContains(response, 'id="tab-paytype" aria-controls="step-paytype" aria-selected="false" disabled>Payment type</button>')
        self.assertContains(response, 'id="tab-cart" aria-controls="step-cart" aria-selected="false" disabled>Membership/Student Details</button>')
        self.assertContains(response, '<legend>Membership/Student Details</legend>')
        self.assertContains(response, 'id="tab-debit" aria-controls="step-debit" aria-selected="false" disabled>Bank Debit Details</button>')
        self.assertContains(response, 'class="step-next"', count=3)
        self.assertContains(response, 'class="step-next" hidden>Next</button>')
        self.assertContains(response, 'id="package-prompt" class="package-prompt">Please add your package to continue.</p>')
        self.assertNotContains(response, "Place Signed")
        self.assertContains(response, 'type="hidden" name="signed_at"')
        self.assertNotContains(response, "Use current location")
        self.assertContains(response, 'id="preview-agreement" class="preview-agreement">Preview agreement</button>')
        self.assertNotContains(response, "Create JSON")
        self.assertNotContains(response, 'id="signature-pad"')
        self.assertNotContains(response, "Print / Save as PDF")
        self.assertNotContains(response, "Please sign before printing.")
        self.assertNotContains(response, 'name="district"')
        self.assertContains(response, 'id="step-paytype" role="tabpanel" aria-labelledby="tab-paytype" hidden')
        self.assertContains(response, 'id="step-cart" role="tabpanel" aria-labelledby="tab-cart" hidden')
        self.assertContains(response, 'id="step-debit" role="tabpanel" aria-labelledby="tab-debit" hidden')
        html = response.content.decode()
        self.assertLess(html.index('name="emergency_name"'), html.index('data-step="paytype"'))
        self.assertLess(html.index('data-step="paytype"'), html.index('data-step="cart"'))
        self.assertLess(html.index('name="payment_type"'), html.index('<legend>Membership/Student Details</legend>'))
        self.assertIn("debitorder.wsgacademy.co.za", settings.ALLOWED_HOSTS)
        self.assertIn("https://debitorder.wsgacademy.co.za", settings.CSRF_TRUSTED_ORIGINS)

    def test_extra_students_on_one_package_keep_their_own_details(self):
        document = build_document({
            "day": "25th",
            "cart_package": ["wsg-student", "wsg-student"],
            "cart_first": ["Thabo", "Aya"],
            "cart_surname": ["Mokoena", "Dlamini"],
            "cart_birthday": ["07/12/2008", "02/04/2016"],
            "cart_cell_country": ["ZA", "ZA"],
            "cart_cell_number": ["082 111 1111", ""],
            "cart_email": ["thabo@example.com", "aya@example.com"],
        }, today=date(2026, 12, 7))
        self.assertEqual(
            document["package"],
            "Monthly WSG Student (Thabo Mokoena), Monthly WSG Student (Aya Dlamini)",
        )
        self.assertEqual(document["lines"][0]["birthday"], "7 December 2008")
        self.assertEqual(document["lines"][1]["birthday"], "2 April 2016")
        self.assertEqual(document["lines"][0]["cell"], "+27 082 111 1111")
        self.assertEqual(document["lines"][1]["email"], "aya@example.com")
        self.assertEqual(document["amount"], format_zar(2200))

    def test_agreement_date_is_today_and_a_changed_reference_is_replaced(self):
        document = build_document({
            "day": "25th",
            "cart_package": ["wsg-student"],
            "contract_date": "2020-01-01",
            "reference": "typed by hand",
        }, today=date(2026, 12, 7))
        self.assertEqual(document["contract_date"], "7 December 2026")
        self.assertRegex(document["reference"], r"^WSG20261207-[A-F0-9]{4}$")

    def test_generated_reference_is_kept(self):
        document = build_document({
            "day": "25th",
            "cart_package": ["wsg-student"],
            "reference": "wsg20261207-ab12",
        }, today=date(2026, 12, 7))
        self.assertEqual(document["reference"], "WSG20261207-AB12")

    def test_home_agreement_fields_are_locked_to_today(self):
        response = Client().get("/")
        today = johannesburg_today()
        self.assertContains(response, today.strftime("%d/%m/%Y"))
        self.assertNotContains(response, 'name="contract_date"')
        html = response.content.decode()
        match = re.search(r"WSG\d{8}-[A-F0-9]{4}", html)
        self.assertIsNotNone(match)
        self.assertIn(f'name="reference" value="{match.group(0)}" readonly', html)

    def test_branch_code_defaults_from_the_bank_and_keeps_a_typed_code(self):
        common = {"day": "25th", "cart_package": ["wsg-student"]}
        self.assertEqual(
            build_document({**common, "bank": "Capitec Bank"}, today=date(2026, 12, 7))["branch"],
            "470010",
        )
        self.assertEqual(
            build_document({**common, "bank": "Capitec Business"}, today=date(2026, 12, 7))["branch"],
            "450105",
        )
        self.assertEqual(
            build_document({**common, "bank": "Standard Bank", "branch": "051001"}, today=date(2026, 12, 7))["branch"],
            "051001",
        )
        self.assertEqual(
            build_document({**common, "bank": "First National Bank", "branch": "250655 Sandton"}, today=date(2026, 12, 7))["branch"],
            "250655 Sandton",
        )

    def test_home_bank_options_include_branch_codes(self):
        response = Client().get("/")
        self.assertContains(response, 'data-branch-code="632005"')
        self.assertContains(response, 'data-branch-code="470010"')
        self.assertContains(response, 'data-branch-code="450105"')
        self.assertContains(response, 'data-branch-code="051001"')

    def test_signing_location_fills_the_debit_order_and_liability_forms(self):
        document = build_document({
            "day": "25th",
            "cart_package": ["wsg-student"],
            "signed_at": "Durban",
        }, today=date(2026, 12, 7))
        self.assertEqual(document["signed_at"], "Durban")
        self.assertEqual(document["district"], "Durban")
        self.assertEqual(document["signing_day"], "7")
        self.assertEqual(document["signing_month"], "December")
        self.assertEqual(document["signing_month_number"], "12")
        self.assertEqual(document["signing_year"], "2026")

    def test_email_addresses_must_be_valid(self):
        document = build_document({
            "day": "25th",
            "cart_package": ["wsg-student"],
            "email": "monique@wsgacademy.co.za",
            "cart_email": [""],
        }, today=date(2026, 12, 8))
        self.assertEqual(document["email"], "monique@wsgacademy.co.za")
        self.assertEqual(document["lines"][0]["email"], "")
        with self.assertRaises(FormError) as payer:
            build_document({
                "day": "25th",
                "cart_package": ["wsg-student"],
                "email": "not-an-email",
            }, today=date(2026, 12, 8))
        self.assertEqual(payer.exception.message, "Enter a valid email address.")
        with self.assertRaises(FormError) as student:
            build_document({
                "day": "25th",
                "cart_package": ["wsg-student"],
                "cart_email": ["student@"],
            }, today=date(2026, 12, 8))
        self.assertEqual(student.exception.message, "Enter a valid email address.")

    def test_empty_cart_is_rejected(self):
        with self.assertRaises(FormError):
            build_document({"day": "25th", "cart_package": []}, today=date(2026, 12, 7))

    def test_signature_must_be_a_png(self):
        raw = signature_png(TINY_PNG)
        self.assertTrue(raw.startswith(b"\x89PNG"))
        with self.assertRaises(FormError):
            signature_png("data:image/jpeg;base64,aaaa")
        with self.assertRaises(FormError):
            signature_png("")

    def test_pdf_places_the_same_signature_three_times(self):
        document = build_document({
            "day": "25th",
            "cart_package": ["wsg-student"],
        }, today=date(2026, 12, 8))
        html = render_to_string("welcome/pdf.html", {
            "values": document,
            "logo_uri": "file:///tmp/wsg-logo.png",
            "signature_uri": TINY_PNG,
        })
        self.assertEqual(html.count(TINY_PNG), 3)
        self.assertIn("Authority given to Q LINK Transact (Pty) Ltd by (Accountholder)", html)
        self.assertIn("on or after the 3rd of each month", html)
        self.assertIn("in respect of service fees", html)
        self.assertIn("Name of Signatory", html)
        self.assertNotIn("abbreviated name", html)
        self.assertNotIn("Payment Instructions due in December", html)
        self.assertIn("Monthly WSG Student", html)
        self.assertIn("MONTHLY STUDENT FEE:", html)
        self.assertIn("R 1 100.00", html)
        self.assertIn("CLASS SCHEDULE", html)
        self.assertIn("Ladies Only: Gi &amp; No-Gi", html)
        self.assertIn("1056 1711 97", html)
        self.assertIn("CLASS &amp; PAYMENT DETAILS &amp; LIABILITY RELEASE", html)
        self.assertNotIn("WSG Mixed Martial Arts Academy", html)
        self.assertNotIn("Please complete the following 2 forms", html)
        self.assertNotIn("Brazilian Jiu Jitsu", html)
        self.assertNotIn("Open Mat ONLY", html)
        self.assertNotIn("WSG Kidz", html)
        self.assertNotIn("R 450.00", html)
        self.assertNotIn("R 350.00", html)
        self.assertNotIn("R 200.00", html)
        self.assertNotIn("24 December", html)
        self.assertNotIn("20 ordinary working days", html)
        self.assertNotIn("insufficient funds", html)

    def test_upfront_payment_leaves_out_the_bank_mandate(self):
        document = build_document({
            "payment_type": "upfront",
            "day": "25th",
            "bank": "Capitec Bank",
            "account": "1234567890",
            "holder": "Thabo Mokoena",
            "cart_package": ["wsg-student"],
            "first_name": "Thabo",
            "surname": "Mokoena",
        }, today=date(2026, 12, 8))
        self.assertTrue(document["upfront"])
        self.assertEqual(document["payment_label"], "3 months upfront")
        self.assertEqual(document["amount"], format_zar(3300))
        self.assertEqual(document["monthly_amount"], format_zar(1100))
        self.assertEqual(document["bank"], "")
        self.assertEqual(document["account"], "")
        self.assertEqual(document["holder"], "")
        self.assertEqual(document["start_date"], "")
        html = render_to_string("welcome/pdf.html", {
            "values": document,
            "logo_uri": "file:///tmp/wsg-logo.png",
            "signature_uri": TINY_PNG,
        })
        self.assertEqual(html.count(TINY_PNG), 1)
        self.assertIn("ENROLMENT &amp; LIABILITY RELEASE FORM", html)
        self.assertIn("3 months in advance", html)
        self.assertIn("EFT Bank Transfer (3 months at a time)", html)
        self.assertNotIn("Q LINK Transact", html)
        self.assertNotIn("Payment Authority and Mandate", html)
        self.assertNotIn("WSG Mixed Martial Arts Academy", html)

    def test_unknown_payment_type_is_rejected(self):
        with self.assertRaises(FormError) as error:
            build_document({
                "payment_type": "cash",
                "cart_package": ["wsg-student"],
            }, today=date(2026, 12, 8))
        self.assertEqual(error.exception.message, "Choose a payment type.")


@override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
class PdfViewTests(TestCase):
    def signed_post(self, **extra):
        payload = {
            "first_name": "Thabo",
            "surname": "Mokoena",
            "email": "thabo@example.com",
            "cell_country": "ZA",
            "cell_number": "0823319653",
            "day": "1st",
            "bank": "Standard Bank",
            "signed_at": "Durban",
            "cart_package": ["wsg-student"],
            "signature": TINY_PNG,
        }
        payload.update(extra)
        return payload

    def test_pdf_response_is_a_pdf(self):
        client = Client()
        with patch("welcome.otp.one_time_code", return_value="123456"), patch("welcome.otp.send_sms"):
            response = client.post("/pdf/", self.signed_post())
        self.assertRedirects(response, "/confirm/")
        self.assertEqual(response.cookies["wsg_draft"].value, "")
        self.assertEqual(response.cookies["wsg_draft"]["max-age"], 0)
        saved = Contract.objects.get()
        self.assertEqual(saved.payload["bank"], "Standard Bank")
        self.assertTrue(bytes(saved.pdf).startswith(b"%PDF"))
        self.assertTrue(bytes(saved.signature_png).startswith(b"\x89PNG"))
        self.assertEqual(saved.otp_channel, "sms")
        self.assertFalse(saved.otp_confirmed)
        notice = client.get("/confirm/")
        self.assertContains(notice, "sent by SMS")
        self.assertContains(notice, 'href="/confirm/?change=1"')
        self.assertContains(notice, "Update Number: 0823319653")
        change = client.get("/confirm/?change=1")
        self.assertContains(change, 'name="cell_number" value="0823319653"')
        self.assertContains(change, 'name="cell_country"')
        self.assertContains(change, 'data-dial="+27"')
        self.assertContains(change, "Update number and send a new code")
        confirmed = client.post("/confirm/", {"code": "123456"})
        self.assertEqual(confirmed.status_code, 200)
        self.assertContains(confirmed, "A copy has been emailed to thabo@example.com")
        self.assertContains(confirmed, "signed agreement is downloading")
        self.assertContains(confirmed, "?download=1")
        self.assertNotContains(confirmed, "WELCOME TO THE WOLF PACK")
        self.assertNotContains(confirmed, "Confirm the code")
        saved.refresh_from_db()
        self.assertTrue(saved.otp_confirmed)
        self.assertIsNotNone(saved.confirmed_at)
        self.assertEqual(len(mail.outbox), 1)
        sent = mail.outbox[0]
        self.assertEqual(sent.to, ["thabo@example.com"])
        self.assertEqual(sent.subject, "Your signed WSG Academy agreement")
        self.assertEqual(len(sent.attachments), 1)
        filename, content, mime = sent.attachments[0]
        self.assertEqual(filename, f"{saved.reference}.pdf")
        self.assertTrue(content.startswith(b"%PDF"))
        self.assertEqual(mime, "application/pdf")
        download = client.get("/confirm/?download=1")
        self.assertEqual(download["Content-Type"], "application/pdf")
        self.assertIn("attachment", download["Content-Disposition"])
        self.assertIn(f"{saved.reference}.pdf", download["Content-Disposition"])
        self.assertTrue(download.content.startswith(b"%PDF"))
        again = client.get("/confirm/")
        self.assertContains(again, "emailed to thabo@example.com")
        self.assertNotContains(again, "Confirm the code")
        self.assertEqual(len(mail.outbox), 1)

    def test_confirm_can_replace_an_incorrect_cellphone(self):
        client = Client()
        with patch("welcome.otp.one_time_code", return_value="123456"), patch("welcome.otp.send_sms") as send_sms:
            client.post("/pdf/", self.signed_post())
            rejected = client.post("/confirm/", {"change_cell": "1", "cell_number": "123"})
            self.assertContains(rejected, "Enter a valid cellphone number.")
            self.assertEqual(Contract.objects.get().payload["cell"], "+27 0823319653")
            send_sms.reset_mock()
            with patch("welcome.otp.one_time_code", return_value="222333"):
                response = client.post("/confirm/", {"change_cell": "1", "cell_country": "ZA", "cell_number": "+27 83 123 4567"})
        self.assertRedirects(response, "/confirm/")
        saved = Contract.objects.get()
        self.assertEqual(saved.payload["cell"], "+27 0831234567")
        self.assertTrue(bytes(saved.pdf).startswith(b"%PDF"))
        send_sms.assert_called_once()
        self.assertEqual(send_sms.call_args.args[0], "27831234567")
        page = client.get("/confirm/")
        self.assertContains(page, 'href="/confirm/?change=1"')
        self.assertContains(page, "Update Number: 0831234567")
        wrong = client.post("/confirm/", {"code": "123456"})
        self.assertContains(wrong, "That code is not correct.")
        confirmed = client.post("/confirm/", {"code": "222333"})
        self.assertContains(confirmed, "signed agreement is downloading")

    def test_sms_failure_sends_the_code_by_email(self):
        from welcome.otp import OtpDeliveryError

        client = Client()
        with patch("welcome.otp.one_time_code", return_value="654321"), patch(
            "welcome.otp.send_sms", side_effect=OtpDeliveryError("down")
        ):
            response = client.post("/pdf/", self.signed_post())
        self.assertRedirects(response, "/confirm/")
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn("654321", mail.outbox[0].body)
        self.assertEqual(mail.outbox[0].to, ["thabo@example.com"])
        notice = client.get("/confirm/")
        self.assertContains(notice, "SMS could not be sent")
        self.assertContains(notice, "emailed to t***@example.com")
        self.assertNotContains(notice, "654321")

    def test_preview_page_shows_the_agreement_without_saving_it(self):
        response = Client().post("/preview/", {
            "first_name": "Thabo",
            "surname": "Mokoena",
            "day": "25th",
            "bank": "Standard Bank",
            "signed_at": "Durban",
            "cart_package": ["wsg-student"],
        })
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["X-Frame-Options"], "SAMEORIGIN")
        self.assertEqual(response.headers["Cross-Origin-Opener-Policy"], "unsafe-none")
        self.assertContains(response, "welcome/pdfjs/pdf.min.js")
        self.assertContains(response, "welcome/pdfjs/pdf.worker.min.js")
        self.assertNotContains(response, "<iframe")
        self.assertContains(response, "The agreement can be viewed below.")
        self.assertContains(response, "Use your finger or mouse to sign here to agree.")
        self.assertContains(response, 'id="review-agreement">Review agreement</button>')
        self.assertContains(response, 'id="back-to-sign">Back to sign</button>')
        self.assertContains(response, 'id="agreement-frame"')
        html = response.content.decode()
        self.assertLess(html.index('id="review-agreement"'), html.index('id="agreement-frame"'))
        self.assertLess(html.index('id="agreement-frame"'), html.index('id="back-to-sign"'))
        self.assertLess(html.index('id="signature-pad"'), html.index('id="agreement-frame"'))
        self.assertContains(response, 'id="agreement-pdf"')
        self.assertContains(response, 'id="signature-pad"')
        self.assertContains(response, 'id="confirm-sign">Confirm and sign</button>')
        self.assertContains(response, 'id="place-signed" hidden>Place Signed<input type="text" id="place-signed-input"')
        self.assertLess(html.index('id="signature-pad"'), html.index('id="place-signed"'))
        self.assertContains(response, 'name="first_name" value="Thabo"')
        self.assertContains(response, "Back to the form")
        self.assertEqual(Contract.objects.count(), 0)

    def test_preview_page_get_returns_to_the_form(self):
        response = Client().get("/preview/")
        self.assertRedirects(response, "/")

    def test_preview_opens_the_agreement_without_saving_it(self):
        response = Client().post("/pdf/", {
            "first_name": "Thabo",
            "surname": "Mokoena",
            "day": "25th",
            "bank": "Standard Bank",
            "signed_at": "Durban",
            "cart_package": ["wsg-student"],
            "preview": "1",
        })
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Content-Type"], "application/pdf")
        self.assertTrue(response.content.startswith(b"%PDF"))
        self.assertNotIn("wsg_draft", response.cookies)
        self.assertEqual(Contract.objects.count(), 0)

    def test_pdf_without_a_signature_is_rejected(self):
        response = Client().post("/pdf/", {
            "day": "25th",
            "bank": "Standard Bank",
            "cart_package": ["wsg-student"],
        })
        self.assertEqual(response.status_code, 400)
        self.assertContains(response, "Please sign before printing.", status_code=400)
        self.assertEqual(Contract.objects.count(), 0)

    def test_saved_contract_exports_upload_columns_only(self):
        Client().post("/pdf/", {
            "first_name": "Thabo",
            "surname": "Mokoena",
            "holder": "Thabo Mokoena",
            "account": "1234567890",
            "account_type": "Savings",
            "day": "25th",
            "bank": "Capitec Business",
            "cart_package": ["wsg-student"],
            "signature": TINY_PNG,
        })
        with tempfile.TemporaryDirectory() as folder:
            destination = Path(folder) / "debit-orders.csv"
            call_command("export_contracts", destination)
            text = destination.read_text()
        self.assertTrue(text.startswith(
            "Payment person,Account holder,Bank,Branch code,Account number,Account type,Amount\n"
        ))
        self.assertIn("Thabo Mokoena", text)
        self.assertIn("Capitec Business", text)
        self.assertIn("1234567890", text)
        self.assertIn("Savings", text)
        self.assertNotIn("signature", text)
        self.assertNotIn("monique@", text)

    def test_get_pdf_returns_to_the_form(self):
        response = Client().get("/pdf/")
        self.assertRedirects(response, "/")

    def test_rejected_form_keeps_the_draft_cookie(self):
        response = Client().post("/pdf/", {"day": "25th", "cart_package": []})
        self.assertEqual(response.status_code, 400)
        self.assertNotIn("wsg_draft", response.cookies)

    def test_home_uses_johannesburg_zone(self):
        self.assertEqual(datetime.now(ZoneInfo("Africa/Johannesburg")).tzinfo.key, "Africa/Johannesburg")


class DebitOrderAdminTests(TestCase):
    def setUp(self):
        User.objects.create_superuser("admin", "admin@example.com", "secret")
        self.client = Client()
        self.client.force_login(User.objects.get(username="admin"))
        Contract.objects.create(
            reference="WSG-1",
            payload={
                "student_name": "Thabo Mokoena",
                "holder": "Thabo Mokoena",
                "bank": "Capitec Business",
                "branch": "450105",
                "account": "1234567890",
                "account_type": "Savings",
                "amount": "R 1 100,00",
                "email": "thabo@example.com",
            },
            signature_png=b"png",
            pdf=b"%PDF-1",
        )
        Contract.objects.create(
            reference="WSG-2",
            payload={
                "student_name": "Aya Nkosi",
                "holder": "Aya Nkosi",
                "bank": "Standard Bank",
                "branch": "051001",
                "account": "99887766",
                "account_type": "Current (cheque)",
                "amount": "R 450,00",
            },
            signature_png=b"png",
            pdf=b"%PDF-2",
        )

    def test_list_has_one_row_per_account_holder_with_the_mandate(self):
        response = self.client.get("/admin/welcome/contract/")
        self.assertContains(response, "Thabo Mokoena")
        self.assertContains(response, "Aya Nkosi")
        self.assertContains(response, "Debit mandate")
        self.assertContains(response, "Export all")
        self.assertContains(response, "Payment type")
        self.assertContains(response, "Forms completed")
        self.assertContains(response, "3 months upfront")

    def test_admin_toggles_payment_type_and_completed_forms(self):
        Contract.objects.filter(reference="WSG-1").update(otp_confirmed=True)
        Contract.objects.create(
            reference="WSG-UPFRONT",
            payload={
                "student_name": "Lebo Dlamini",
                "payment_type": "upfront",
                "amount": "R 3 300,00",
            },
            signature_png=b"png",
            pdf=b"%PDF-3",
            otp_confirmed=True,
        )
        upfront = self.client.get("/admin/welcome/contract/?payment_type=upfront")
        self.assertContains(upfront, "Lebo Dlamini")
        self.assertNotContains(upfront, "Thabo Mokoena")
        self.assertNotContains(upfront, "Aya Nkosi")
        debit = self.client.get("/admin/welcome/contract/?payment_type=debit")
        self.assertContains(debit, "Thabo Mokoena")
        self.assertContains(debit, "Aya Nkosi")
        self.assertNotContains(debit, "Lebo Dlamini")
        completed = self.client.get("/admin/welcome/contract/?forms_completed=yes")
        self.assertContains(completed, "Thabo Mokoena")
        self.assertContains(completed, "Lebo Dlamini")
        self.assertNotContains(completed, "Aya Nkosi")
        pending = self.client.get("/admin/welcome/contract/?payment_type=debit&forms_completed=no")
        self.assertContains(pending, "Aya Nkosi")
        self.assertNotContains(pending, "Thabo Mokoena")
        self.assertNotContains(pending, "Lebo Dlamini")

    def test_export_includes_every_debit_order_and_only_upload_columns(self):
        response = self.client.get("/admin/welcome/contract/export/")
        text = response.content.decode()
        self.assertEqual(response["Content-Type"], "text/csv")
        self.assertTrue(text.startswith(
            "Payment person,Account holder,Bank,Branch code,Account number,Account type,Amount"
        ))
        self.assertIn("Thabo Mokoena", text)
        self.assertIn("Aya Nkosi", text)
        self.assertIn("1234567890", text)
        self.assertIn("99887766", text)
        self.assertNotIn("thabo@example.com", text)
        self.assertNotIn("WSG-1", text)
        Contract.objects.create(
            reference="WSG-UPFRONT",
            payload={
                "student_name": "Upfront Student",
                "payment_type": "upfront",
                "amount": "R 3 300,00",
            },
            signature_png=b"png",
            pdf=b"%PDF-3",
        )
        upfront_export = self.client.get("/admin/welcome/contract/export/")
        self.assertNotIn("Upfront Student", upfront_export.content.decode())

    def test_delete_removes_the_debit_order(self):
        pk = Contract.objects.get(reference="WSG-2").pk
        response = self.client.post(f"/admin/welcome/contract/{pk}/delete/", {"post": "yes"})
        self.assertEqual(response.status_code, 302)
        self.assertFalse(Contract.objects.filter(pk=pk).exists())
        self.assertEqual(Contract.objects.count(), 1)
