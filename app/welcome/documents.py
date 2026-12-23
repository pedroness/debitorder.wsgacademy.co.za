import base64
import binascii
import re
import secrets
from datetime import date, datetime
from zoneinfo import ZoneInfo

from django.core.exceptions import ValidationError
from django.core.validators import EmailValidator

JOHANNESBURG = ZoneInfo("Africa/Johannesburg")

PACKAGES = (
    {"id": "wsg-student", "label": "Monthly WSG Student", "price": 1100},
)
PACKAGE_BY_ID = {item["id"]: item for item in PACKAGES}

BANK_BRANCH_CODES = {
    "ABSA": "632005",
    "Access Bank": "410105",
    "African Bank": "430000",
    "Al Baraka Bank": "800000",
    "Bank Zero": "888000",
    "Bidvest Bank": "462005",
    "Capitec Bank": "470010",
    "Capitec Business": "450105",
    "Discovery Bank": "679000",
    "Finbond Mutual Bank": "589000",
    "First National Bank": "250655",
    "Grindrod Bank": "584000",
    "HBZ Bank": "570100",
    "HSBC": "587000",
    "Investec": "580105",
    "Nedbank": "198765",
    "Postbank": "460005",
    "Sasfin Bank": "683000",
    "Standard Bank": "051001",
    "TymeBank": "678910",
}
BANKS = tuple(BANK_BRANCH_CODES)
ACCOUNT_TYPES = ("Current (cheque)", "Savings", "Transmission")
DEBIT_DAYS = ("25th", "1st")
PAYMENT_DEBIT = "debit"
PAYMENT_UPFRONT = "upfront"
PAYMENT_TYPES = (PAYMENT_DEBIT, PAYMENT_UPFRONT)
UPFRONT_MONTHS = 3
PHONE_COUNTRIES = (
    ("ZA", "South Africa", "+27", "082 123 4567"),
    ("AF", "Afghanistan", "+93", "070 123 4567"),
    ("AU", "Australia", "+61", "0412 345 678"),
    ("BW", "Botswana", "+267", "71 123 456"),
    ("BR", "Brazil", "+55", "11 91234 5678"),
    ("CA", "Canada", "+1", "204 555 0123"),
    ("CN", "China", "+86", "138 0013 8000"),
    ("FR", "France", "+33", "06 12 34 56 78"),
    ("DE", "Germany", "+49", "151 23456789"),
    ("GH", "Ghana", "+233", "024 123 4567"),
    ("IN", "India", "+91", "98765 43210"),
    ("IE", "Ireland", "+353", "085 123 4567"),
    ("KE", "Kenya", "+254", "0712 345678"),
    ("LS", "Lesotho", "+266", "5012 3456"),
    ("MW", "Malawi", "+265", "0991 234 567"),
    ("MZ", "Mozambique", "+258", "82 123 4567"),
    ("NA", "Namibia", "+264", "081 123 4567"),
    ("NL", "Netherlands", "+31", "06 12345678"),
    ("NZ", "New Zealand", "+64", "021 123 4567"),
    ("NG", "Nigeria", "+234", "0803 123 4567"),
    ("PT", "Portugal", "+351", "912 345 678"),
    ("SZ", "Eswatini", "+268", "7612 3456"),
    ("TZ", "Tanzania", "+255", "0712 345 678"),
    ("UG", "Uganda", "+256", "0712 345678"),
    ("AE", "United Arab Emirates", "+971", "050 123 4567"),
    ("GB", "United Kingdom", "+44", "07123 456789"),
    ("US", "United States", "+1", "201 555 0123"),
    ("ZM", "Zambia", "+260", "097 123 4567"),
    ("ZW", "Zimbabwe", "+263", "071 234 5678"),
)
PHONE_DIAL = {iso: dial for iso, _name, dial, _example in PHONE_COUNTRIES}


def country_flag(iso):
    return "".join(chr(ord(character) + 127397) for character in iso)
TEXT_FIELDS = (
    "first_name",
    "surname",
    "cell",
    "email",
    "emergency_name",
    "emergency_tel",
    "holder",
    "address",
    "branch",
    "account",
    "reference",
    "signed_at",
    "acceptance_name",
    "district",
)


class FormError(Exception):
    def __init__(self, message):
        self.message = message
        super().__init__(message)


PNG_PREFIX = "data:image/png;base64,"
MAX_SIGNATURE_BYTES = 500_000


def signature_png(value):
    text = "".join(value.split()) if isinstance(value, str) else ""
    if not text.startswith(PNG_PREFIX):
        raise FormError("Please sign before printing.")
    try:
        raw = base64.b64decode(text[len(PNG_PREFIX):], validate=True)
    except binascii.Error as exc:
        raise FormError("Please sign before printing.") from exc
    if len(raw) > MAX_SIGNATURE_BYTES or not raw.startswith(b"\x89PNG\r\n\x1a\n"):
        raise FormError("Please sign before printing.")
    return raw


def johannesburg_today(now=None):
    moment = now or datetime.now(JOHANNESBURG)
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=JOHANNESBURG)
    return moment.astimezone(JOHANNESBURG).date()


def selected_debit_day(value):
    text = " ".join((value or "").split())
    return text if text in DEBIT_DAYS else "25th"


def selected_payment_type(value):
    text = " ".join((value or "").split())
    if not text:
        return PAYMENT_DEBIT
    if text not in PAYMENT_TYPES:
        raise FormError("Choose a payment type.")
    return text


DEBIT_START = date(2027, 1, 1)


def debit_basis(today):
    return DEBIT_START if today < DEBIT_START else today


def first_debit_date(debit_day, today):
    basis = debit_basis(today)
    day_name = selected_debit_day(debit_day)
    selected_day = int(re.match(r"(\d+)", day_name).group(1))
    if selected_day == 1:
        year = basis.year + (1 if basis.month == 12 else 0)
        month = 1 if basis.month == 12 else basis.month + 1
        return date(year, month, 1)
    return date(basis.year, basis.month, selected_day)


def format_long_date(value):
    if not value:
        return ""
    return f"{value.day} {value.strftime('%B')} {value.year}"


def format_zar(amount):
    whole = f"{amount:,}".replace(",", "\u00a0")
    return f"R\u00a0{whole},00"


def dropdown_price(amount):
    return f"R{amount:,}"


def choice_rows(options, selected=""):
    return [{"value": option, "label": option, "selected": option == selected} for option in options]


def bank_rows(selected=""):
    return [
        {
            "value": name,
            "label": name,
            "selected": name == selected,
            "branch_code": BANK_BRANCH_CODES[name],
        }
        for name in BANKS
    ]


def clean_text(value):
    text = " ".join((value or "").split())
    if len(text) > 300:
        raise FormError("One of the fields is too long.")
    return text


EMAIL_VALIDATOR = EmailValidator(message="Enter a valid email address.")


def clean_email(value):
    text = clean_text(value)
    if not text:
        return ""
    try:
        EMAIL_VALIDATOR(text)
    except ValidationError as exc:
        raise FormError("Enter a valid email address.") from exc
    return text


def national_number(number, dial):
    text = clean_text(number)
    if not text:
        return ""
    compact = re.sub(r"[\s().\-]", "", text)
    if compact.startswith("+") or compact.startswith("00"):
        raise FormError("Enter the number without the country code.")
    digits = re.sub(r"\D", "", compact)
    dial_digits = re.sub(r"\D", "", dial or "")
    if dial_digits and digits.startswith(dial_digits):
        raise FormError("Enter the number without the country code.")
    if not digits:
        raise FormError("Enter a valid phone number.")
    return text


def combine_phone(data, country_key, number_key):
    iso = (data.get(country_key) or "").strip().upper()
    dial = PHONE_DIAL.get(iso, PHONE_DIAL["ZA"])
    number = national_number(data.get(number_key, ""), dial)
    if not number:
        return ""
    return f"{dial} {number}"


def selected_phone_country(value):
    iso = (value or "").strip().upper()
    return iso if iso in PHONE_DIAL else "ZA"


PHONE_EXAMPLE = {iso: example for iso, _name, _dial, example in PHONE_COUNTRIES}


def phone_country_rows():
    return [
        {"iso": iso, "name": name, "dial": dial, "example": example, "flag": country_flag(iso)}
        for iso, name, dial, example in PHONE_COUNTRIES
    ]


def split_stored_phone(cell):
    digits = re.sub(r"\D", "", cell or "")
    matches = sorted(
        (
            (len(re.sub(r"\D", "", dial)), iso)
            for iso, dial in PHONE_DIAL.items()
            if digits.startswith(re.sub(r"\D", "", dial))
        ),
        reverse=True,
    )
    iso = matches[0][1] if matches else "ZA"
    if any(item[1] == "ZA" for item in matches):
        iso = "ZA"
    return iso, local_phone_display(cell, iso)


def local_phone_display(cell, iso="ZA"):
    iso = selected_phone_country(iso)
    dial_digits = re.sub(r"\D", "", PHONE_DIAL[iso])
    digits = re.sub(r"\D", "", cell or "")
    if digits.startswith("00"):
        digits = digits[2:]
    if digits.startswith(dial_digits) and len(digits) >= len(dial_digits) + 8:
        digits = digits[len(dial_digits):]
    example_digits = re.sub(r"\D", "", PHONE_EXAMPLE.get(iso, ""))
    if example_digits.startswith("0") and digits and not digits.startswith("0"):
        digits = "0" + digits
    return digits


def clean_choice(value, options, label):
    text = clean_text(value)
    if not text:
        return ""
    if text not in options:
        raise FormError(f"Choose a valid {label}.")
    return text


REFERENCE_RE = re.compile(r"^WSG\d{8}-[A-F0-9]{4}$")


def agreement_reference(today):
    return f"WSG{today.strftime('%Y%m%d')}-{secrets.token_hex(2).upper()}"


def clean_reference(value, today):
    text = clean_text(value).upper()
    if REFERENCE_RE.fullmatch(text):
        return text
    return agreement_reference(today)


def default_birthday(today):
    year = today.year - 18
    try:
        return date(year, today.month, today.day)
    except ValueError:
        return date(year, today.month, today.day - 1)


def parse_optional_date(value, label):
    text = (value or "").strip()
    if not text:
        return None
    for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y", "%d.%m.%Y"):
        try:
            return datetime.strptime(text, fmt).date()
        except ValueError:
            continue
    raise FormError(f"Enter a valid {label}.")


def field_list(data, name):
    if hasattr(data, "getlist"):
        return data.getlist(name)
    value = data.get(name, [])
    if value is None or value == "":
        return []
    if isinstance(value, (list, tuple)):
        return list(value)
    return [value]


def _column(values, count):
    if not values:
        return [""] * count
    if len(values) != count:
        raise FormError("Choose a package from the list.")
    return values


def parse_students(data):
    packages = field_list(data, "cart_package")
    if len(packages) > 99:
        raise FormError("Enter a smaller total quantity.")
    firsts = _column(field_list(data, "cart_first"), len(packages))
    surnames = _column(field_list(data, "cart_surname"), len(packages))
    birthdays = _column(field_list(data, "cart_birthday"), len(packages))
    countries = _column(field_list(data, "cart_cell_country"), len(packages))
    numbers = _column(field_list(data, "cart_cell_number"), len(packages))
    emails = _column(field_list(data, "cart_email"), len(packages))
    lines = []
    total = 0
    for index, package_id in enumerate(packages):
        package = PACKAGE_BY_ID.get(package_id)
        if package is None:
            raise FormError("Choose a package from the list.")
        total += package["price"]
        first_name = clean_text(firsts[index])
        surname = clean_text(surnames[index])
        birthday = parse_optional_date(birthdays[index], "student birthday")
        student = {
            "cell_country": countries[index],
            "cell_number": numbers[index],
        }
        lines.append({
            "id": package_id,
            "label": package["label"],
            "quantity": 1,
            "first_name": first_name,
            "surname": surname,
            "name": " ".join(part for part in (first_name, surname) if part),
            "birthday": format_long_date(birthday),
            "birthday_iso": birthday.isoformat() if birthday else "",
            "cell_country": selected_phone_country(countries[index]),
            "cell_number": clean_text(numbers[index]),
            "cell": combine_phone(student, "cell_country", "cell_number"),
            "email": clean_email(emails[index]),
            "subtotal": format_zar(package["price"]),
        })
    if not lines or total <= 0:
        raise FormError("Add at least one package.")
    return lines, total


def seat_label(line):
    if line["name"]:
        return f"{line['label']} ({line['name']})"
    return line["label"]


def build_document(data, today=None):
    today = today or johannesburg_today()
    values = {name: clean_text(data.get(name, "")) for name in TEXT_FIELDS}
    values["email"] = clean_email(values["email"])
    payment_type = selected_payment_type(data.get("payment_type", ""))
    upfront = payment_type == PAYMENT_UPFRONT
    debit_day = "" if upfront else selected_debit_day(clean_choice(data.get("day", ""), DEBIT_DAYS, "debit day"))
    bank = "" if upfront else clean_choice(data.get("bank", ""), BANKS, "bank")
    account_type = "" if upfront else clean_choice(data.get("account_type", ""), ACCOUNT_TYPES, "account type")
    birthday = parse_optional_date(data.get("birthday", ""), "birthday")
    lines, total = parse_students(data)

    student_name = " ".join(part for part in (values["first_name"], values["surname"]) if part)
    start = None if upfront else first_debit_date(debit_day, today)
    acceptance_name = values["acceptance_name"] or student_name
    payable = total * UPFRONT_MONTHS if upfront else total

    return {
        "student_name": student_name,
        "enrolment_name": student_name,
        "acceptance_name": acceptance_name,
        "join_date": format_long_date(today),
        "signing_date": format_long_date(today),
        "signing_day": str(today.day),
        "signing_month": today.strftime("%B"),
        "signing_month_number": f"{today.month:02d}",
        "signing_year": str(today.year),
        "birthday": format_long_date(birthday),
        "cell": combine_phone(data, "cell_country", "cell_number"),
        "email": values["email"],
        "emergency_name": values["emergency_name"],
        "emergency_tel": combine_phone(data, "emergency_tel_country", "emergency_tel_number"),
        "holder": "" if upfront else values["holder"],
        "address": values["address"],
        "bank": bank,
        "branch": "" if upfront else (values["branch"] or BANK_BRANCH_CODES.get(bank, "")),
        "account": "" if upfront else values["account"],
        "account_type": account_type,
        "package": ", ".join(seat_label(line) for line in lines),
        "amount": format_zar(payable),
        "monthly_amount": format_zar(total),
        "payment_type": payment_type,
        "payment_label": "3 months upfront" if upfront else "Monthly debit order",
        "upfront": upfront,
        "deduction_date": "" if upfront else f"{debit_day} of each month",
        "frequency": "3 months upfront" if upfront else "Monthly",
        "reference": clean_reference(values["reference"], today),
        "contract_date": format_long_date(today),
        "start_date": "" if upfront else format_long_date(start),
        "day": debit_day,
        "signed_at": values["signed_at"] or values["district"],
        "district": values["signed_at"] or values["district"],
        "lines": lines,
    }


def form_context(data=None, error=""):
    source = data or {}

    def posted(name):
        value = source.get(name, "") if hasattr(source, "get") else ""
        return value if isinstance(value, str) else ""

    packages = field_list(source, "cart_package")
    restored = []
    try:
        columns = {
            "firstName": _column(field_list(source, "cart_first"), len(packages)),
            "surname": _column(field_list(source, "cart_surname"), len(packages)),
            "birthday": _column(field_list(source, "cart_birthday"), len(packages)),
            "cellCountry": _column(field_list(source, "cart_cell_country"), len(packages)),
            "cellNumber": _column(field_list(source, "cart_cell_number"), len(packages)),
            "email": _column(field_list(source, "cart_email"), len(packages)),
        }
    except FormError:
        columns = None
    if columns is not None:
        for index, package_id in enumerate(packages):
            if package_id not in PACKAGE_BY_ID:
                continue
            restored.append({
                "id": package_id,
                "firstName": columns["firstName"][index],
                "surname": columns["surname"][index],
                "birthday": columns["birthday"][index],
                "cellCountry": selected_phone_country(columns["cellCountry"][index]),
                "cellNumber": columns["cellNumber"][index],
                "email": columns["email"][index],
            })

    today = johannesburg_today()
    posted_values = {name: posted(name) for name in (*TEXT_FIELDS, "birthday", "contract_date", "start_date", "cell_number", "emergency_tel_number", "payment_type")}
    if not posted_values["birthday"]:
        posted_values["birthday"] = default_birthday(today).isoformat()
    debit_day = selected_debit_day(posted("day"))
    posted_values["contract_date"] = today.isoformat()
    posted_values["reference"] = clean_reference(posted_values["reference"], today)
    posted_values["start_date"] = first_debit_date(debit_day, today).isoformat()
    if not posted_values["branch"]:
        posted_values["branch"] = BANK_BRANCH_CODES.get(posted("bank"), "")
    return {
        "error": error,
        "packages": [
            {**package, "price_label": dropdown_price(package["price"])}
            for package in PACKAGES
        ],
        "banks": bank_rows(posted("bank")),
        "account_types": choice_rows(ACCOUNT_TYPES, posted("account_type")),
        "debit_days": choice_rows(DEBIT_DAYS, debit_day),
        "phone_countries": phone_country_rows(),
        "cell_country": selected_phone_country(posted("cell_country")),
        "emergency_tel_country": selected_phone_country(posted("emergency_tel_country")),
        "posted": posted_values,
        "contract_date_display": today.strftime("%d/%m/%Y"),
        "restored_cart": restored,
    }
