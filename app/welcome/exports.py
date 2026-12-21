import csv
import io

UPLOAD_COLUMNS = (
    "Payment person",
    "Account holder",
    "Bank",
    "Branch code",
    "Account number",
    "Account type",
    "Amount",
)


def upload_row(contract):
    payload = contract.payload if isinstance(contract.payload, dict) else {}
    return [
        payload.get("student_name") or "",
        payload.get("holder") or "",
        payload.get("bank") or "",
        payload.get("branch") or "",
        payload.get("account") or "",
        payload.get("account_type") or "",
        payload.get("amount") or "",
    ]


def upload_csv(contracts):
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(UPLOAD_COLUMNS)
    for contract in contracts.order_by("created_at", "id"):
        payload = contract.payload if isinstance(contract.payload, dict) else {}
        if payload.get("payment_type") == "upfront":
            continue
        writer.writerow(upload_row(contract))
    return buffer.getvalue()
