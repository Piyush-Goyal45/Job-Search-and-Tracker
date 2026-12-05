"""Render only salary provided by a job listing, preserving currency and period."""
import json
from decimal import Decimal, InvalidOperation
from urllib.parse import urlsplit

PERIODS = {"yr": "year", "mo": "month", "hr": "hour", "wk": "week", "day": "day",
           "year": "year", "month": "month", "hour": "hour", "week": "week"}

def listing_salary(raw, source):
    if not raw or not source or urlsplit(source).scheme not in {"http", "https"}:
        return None, None
    try:
        data = json.loads(raw) if isinstance(raw, str) else raw
        cur = data["currency"]
        period = PERIODS[str(data["payment_period"]).lower()]
        amounts = [Decimal(str(data[k])) for k in ("min_amount", "max_amount") if data.get(k) is not None]
        if not amounts or any(not n.is_finite() or not 0 < n < Decimal("10000000000") for n in amounts):
            return None, None
    except (KeyError, TypeError, AttributeError, ValueError, InvalidOperation):
        return None, None
    if cur in {"₹", "INR"}:
        def fmt(n):
            if period == "year" and n >= 100000:
                return f"₹{n / 100000:g} lakh"
            return f"₹{n:,.0f}" if n == n.to_integral_value() else f"₹{n:,.2f}"
    elif cur in {"USD", "$", "GBP", "EUR", "AUD", "CAD", "SGD", "AED", "JPY"}:
        def fmt(n): return f"{cur} {n:,.0f}" if n == n.to_integral_value() else f"{cur} {n:,.2f}"
    else:
        return None, None
    lo, hi = min(amounts), max(amounts)
    return f"{fmt(lo)}{('–'+fmt(hi)) if hi != lo else ''}/{period}", source
