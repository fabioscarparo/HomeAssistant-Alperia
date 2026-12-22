"""Pure-Python parsers for Alperia invoice detail XLSX and invoice PDF documents.

Uses only the Python standard library (zipfile, xml.etree.ElementTree, zlib, re)
so no third-party dependencies are required in Home Assistant.
"""

from __future__ import annotations

import io
import logging
import re
import xml.etree.ElementTree as ET
import zipfile
import zlib
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Any

_LOGGER = logging.getLogger(__name__)

_XLSX_NS = {"s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
_EXCEL_EPOCH = datetime(1899, 12, 30)

_ITALIAN_MONTHS = {
    "gen": 1,
    "feb": 2,
    "mar": 3,
    "apr": 4,
    "mag": 5,
    "giu": 6,
    "lug": 7,
    "ago": 8,
    "set": 9,
    "ott": 10,
    "nov": 11,
    "dic": 12,
    # German month abbreviations (in case of DE-DE culture bills)
    "jan": 1,
    "mär": 3,
    "mai": 5,
    "jun": 6,
    "jul": 7,
    "aug": 8,
    "sep": 9,
    "okt": 10,
    "dez": 12,
}


def _parse_float(value: Any) -> float | None:
    """Parse Italian or international numeric string into float."""
    if value is None:
        return None
    if isinstance(value, (int, float)):
        return float(value)
    text = str(value).strip()
    if not text or text == "-":
        return None
    text = text.replace("€", "").replace("%", "").replace("kWh", "").replace("kW", "").strip()
    # Handle Italian format "1.234,56" vs "1234,56" vs "1234.56"
    if "," in text and "." in text:
        if text.rfind(",") > text.rfind("."):
            text = text.replace(".", "").replace(",", ".")
        else:
            text = text.replace(",", "")
    elif "," in text:
        text = text.replace(",", ".")
    try:
        return float(text)
    except ValueError:
        return None


def _parse_it_date(text: str | None) -> str | None:
    """Parse dd/mm/yyyy date string to ISO YYYY-MM-DD."""
    if not text:
        return None
    match = re.search(r"(\d{2})/(\d{2})/(\d{4})", text.strip())
    if not match:
        return None
    day, month, year = int(match.group(1)), int(match.group(2)), int(match.group(3))
    try:
        return date(year, month, day).isoformat()
    except ValueError:
        return None


def _excel_serial_to_iso_date(value: Any) -> str | None:
    """Convert an Excel serial date number to ISO YYYY-MM-DD."""
    num = _parse_float(value)
    if num is None or num < 1:
        return _parse_it_date(str(value)) if value else None
    try:
        # Round to nearest day to absorb UTC+1/+2 midnight fractional offsets (e.g. .958333)
        dt = _EXCEL_EPOCH + timedelta(days=round(num))
        return dt.date().isoformat()
    except OverflowError:
        return None


def _merge_periods(periods: Iterable[tuple[str, str]]) -> list[tuple[date, date]]:
    """Merge overlapping or adjacent (start, end) ISO date pairs, oldest first."""
    intervals: list[tuple[date, date]] = []
    for start_iso, end_iso in periods:
        try:
            start = date.fromisoformat(start_iso[:10])
            end = date.fromisoformat(end_iso[:10])
        except ValueError:
            continue
        if end >= start:
            intervals.append((start, end))
    merged: list[tuple[date, date]] = []
    for start, end in sorted(intervals):
        if merged and start <= merged[-1][1] + timedelta(days=1):
            merged[-1] = (merged[-1][0], max(merged[-1][1], end))
        else:
            merged.append((start, end))
    return merged


def months_in_days(days: int) -> int:
    """Return the whole months closest to a number of days (at least 1)."""
    return max(1, round(days / 30.4375))


def months_covered(periods: Iterable[tuple[str, str]]) -> int:
    """Count the months covered by (start, end) ISO date pairs, each month once."""
    merged = _merge_periods(periods)
    if not merged:
        return 0
    return months_in_days(sum((end - start).days + 1 for start, end in merged))


def _months_of_latest_run(periods: Iterable[tuple[str, str]]) -> int | None:
    """Count the months of the most recent uninterrupted period.

    A bill can also list adjustments for older months: those stand apart from
    the billed period and must not count as extra billed months.
    """
    merged = _merge_periods(periods)
    if not merged:
        return None
    start, end = merged[-1]
    return months_in_days((end - start).days + 1)


# Time bands named in Alperia line items. F0 is the single all-day band.
_BAND_RE = re.compile(
    r"(?<![A-Z0-9])(F2\s*[-/+]\s*F3|F23|F[0-3]|OFF[\s-]?PEAK|PEAK)(?![A-Z0-9])"
)


@dataclass(frozen=True)
class _KwhLine:
    """One kWh line of the invoice detail."""

    period: tuple[str, str]
    component: str
    band: str | None
    quantity: float
    cost: float


def _split_band(code: str, description: str) -> tuple[str, str | None]:
    """Return (component, band) of a line; band is None when it covers all hours.

    The component is the line name without its band, so "Prezzo PUN - F1" and
    "Prezzo PUN - F2" are two parts of the same component.
    """
    text = f"{code.upper()} {description.upper()}"
    match = _BAND_RE.search(text)
    band = re.sub(r"[^A-Z0-9]", "", match.group(1)) if match else None
    if band == "F2F3":
        band = "F23"
    component = " ".join(re.sub(r"[^A-Z0-9]+", " ", _BAND_RE.sub(" ", text)).split())
    return component, None if band == "F0" else band


def _same_kwh(first: float, second: float) -> bool:
    """Return True when two quantities are the same kWh apart from rounding."""
    return abs(first - second) <= max(0.5, 0.01 * max(abs(first), abs(second)))


def _distinct_kwh(quantities: Iterable[float]) -> float:
    """Sum quantities, counting once the ones that repeat the same kWh."""
    distinct: list[float] = []
    for qty in sorted(quantities):
        if qty > 0 and not any(_same_kwh(qty, other) for other in distinct):
            distinct.append(qty)
    # The largest one can also repeat the kWh that the others split between them
    if len(distinct) > 2 and _same_kwh(distinct[-1], sum(distinct[:-1])):
        return distinct[-1]
    return sum(distinct)


def _net_kwh(lines: Iterable[_KwhLine]) -> float:
    """Return the kWh of one period: charged minus credited, components once."""
    charged: dict[str, float] = {}
    credited: dict[str, float] = {}
    for line in lines:
        target = charged if line.quantity > 0 else credited
        target[line.component] = target.get(line.component, 0.0) + abs(line.quantity)
    return _distinct_kwh(charged.values()) - _distinct_kwh(credited.values())


def _contains(outer: tuple[str, str], inner: tuple[str, str]) -> bool:
    """Return True when an ISO date period contains another one."""
    return bool(all(outer) and all(inner)) and outer[0] <= inner[0] and inner[1] <= outer[1]


def _sum_period_kwh(kwh_by_period: dict[tuple[str, str], float]) -> float:
    """Sum kWh across periods.

    A line for the whole bill can repeat the kWh already listed month by month:
    skip a period when the ones inside it add up to the same quantity.
    """

    def _days(period: tuple[str, str]) -> int:
        if not all(period):
            return 0
        return (date.fromisoformat(period[1]) - date.fromisoformat(period[0])).days

    kept: dict[tuple[str, str], float] = {}
    for period in sorted(kwh_by_period, key=_days):
        kwh = kwh_by_period[period]
        inner = [value for other, value in kept.items() if _contains(period, other)]
        if inner and _same_kwh(kwh, sum(inner)):
            continue
        kept[period] = kwh
    return sum(kept.values())


def _group_by_period(lines: Iterable[_KwhLine]) -> dict[tuple[str, str], list[_KwhLine]]:
    """Group kWh lines by their (start, end) period."""
    grouped: dict[tuple[str, str], list[_KwhLine]] = {}
    for line in lines:
        grouped.setdefault(line.period, []).append(line)
    return grouped


def _billed_kwh(lines: list[_KwhLine]) -> float:
    """Return the kWh billed by a set of lines.

    A price can be split into components that repeat the same kWh (e.g. indexed
    PUN price + spread), with or without bands: count those kWh once. Credits
    have a negative quantity and are subtracted.
    """
    return _sum_period_kwh(
        {period: _net_kwh(group) for period, group in _group_by_period(lines).items()}
    )


def _unit_prices_by_band(lines: list[_KwhLine]) -> dict[str, float]:
    """Return the energy price per band, all components included."""
    kwh: dict[str, dict[tuple[str, str], float]] = {}
    cost: dict[str, float] = {}
    all_hours: dict[tuple[str, str], list[_KwhLine]] = {}
    for period, group in _group_by_period(lines).items():
        by_band: dict[str, list[_KwhLine]] = {}
        for line in group:
            if line.band is None:
                all_hours.setdefault(period, []).append(line)
            else:
                by_band.setdefault(line.band, []).append(line)
        for band, band_lines in by_band.items():
            kwh.setdefault(band, {})[period] = _net_kwh(band_lines)
            cost[band] = cost.get(band, 0.0) + sum(line.cost for line in band_lines)

    # A component without bands (e.g. a single spread line) applies to every
    # band of its period: share its cost out by kWh.
    for period, group in all_hours.items():
        group_cost = sum(line.cost for line in group)
        shares = {
            band: sum(value for other, value in periods.items() if _contains(period, other) or period == other)
            for band, periods in kwh.items()
            if band != "F0"
        }
        total = sum(shares.values())
        if total > 0:
            for band, share in shares.items():
                cost[band] += group_cost * share / total
        else:
            kwh.setdefault("F0", {})[period] = _net_kwh(group)
            cost["F0"] = cost.get("F0", 0.0) + group_cost

    prices: dict[str, float] = {}
    for band, periods in kwh.items():
        band_kwh = _sum_period_kwh(periods)
        if band_kwh > 0:
            prices[band] = round(cost[band] / band_kwh, 6)
    return prices


def _col_index_from_ref(cell_ref: str) -> int:
    """Convert an Excel cell reference like 'AB12' to a 0-based column index."""
    col_str = "".join(ch for ch in cell_ref if ch.isalpha()).upper()
    idx = 0
    for ch in col_str:
        idx = idx * 26 + (ord(ch) - ord("A") + 1)
    return max(0, idx - 1)


def _read_xlsx_sheet_rows(
    zf: zipfile.ZipFile, sheet_path: str, shared_strings: list[str]
) -> list[list[str]]:
    """Read a worksheet XML into a list of dense string rows."""
    root = ET.fromstring(zf.read(sheet_path))
    rows: list[list[str]] = []
    for row_el in root.findall(".//s:row", _XLSX_NS):
        cells: dict[int, str] = {}
        max_col = -1
        for cell_el in row_el.findall("s:c", _XLSX_NS):
            ref = cell_el.attrib.get("r", "")
            col_idx = _col_index_from_ref(ref) if ref else (max_col + 1)
            max_col = max(max_col, col_idx)
            cell_type = cell_el.attrib.get("t")
            v_el = cell_el.find("s:v", _XLSX_NS)
            if v_el is None:
                is_el = cell_el.find("s:is", _XLSX_NS)
                val = (
                    "".join(t.text or "" for t in is_el.findall(".//s:t", _XLSX_NS))
                    if is_el is not None
                    else ""
                )
            elif cell_type == "s":
                try:
                    val = shared_strings[int(v_el.text or "0")]
                except (ValueError, IndexError):
                    val = ""
            else:
                val = v_el.text or ""
            cells[col_idx] = val.strip()
        if max_col >= 0:
            row_vals = [cells.get(i, "") for i in range(max_col + 1)]
            if any(row_vals):
                rows.append(row_vals)
    return rows


def _classify_line_item(code: str, description: str) -> str:
    """Classify an Alperia XLSX billing line item into ARERA cost macro-categories."""
    code_u = code.upper()
    desc_l = description.lower()

    if code_u.startswith("ERAR") or "accisa" in desc_l or "impost" in desc_l:
        return "excise"
    if code_u.startswith(("ASOS", "ARIM")) or "asos" in desc_l or "arim" in desc_l:
        return "system_charges"
    if (
        code_u.startswith(("OPZTAR", "UC3", "UC6", "TRASP", "MIS"))
        or "t1 dis" in desc_l
        or "t2 dis" in desc_l
        or "t3 dis" in desc_l
    ):
        return "network"
    if (
        code_u.startswith(
            (
                "ENERGIA",
                "PERDITE",
                "MLCCAP",
                "CC",
                "CVS",
                "DISP",
                "GREEN",
                "PCV",
                "PPE",
            )
        )
        or "energia" in desc_l
        or "dispacciamento" in desc_l
        or "mercato capacità" in desc_l
        or "perdite di rete" in desc_l
        or "oneri cvs" in desc_l
    ):
        return "energy_sales"
    return "other"


def parse_invoice_detail_xlsx(raw_bytes: bytes) -> dict[str, Any]:
    """Parse Alperia's invoice detail XLSX (Testata Fattura + Righe Fattura)."""
    result: dict[str, Any] = {
        "header": {},
        "line_items": [],
        "breakdown": {},
        "energy_unit_price": None,
        "energy_unit_prices_by_band": {},
        "billed_kwh": None,
        "network_losses_kwh": None,
        "months_billed": None,
        "fixed_monthly_cost": None,
        "variable_consumption_cost": None,
        "other_charges_cost": None,
        "effective_unit_cost_all_in": None,
        "effective_variable_unit_cost": None,
    }

    with zipfile.ZipFile(io.BytesIO(raw_bytes)) as zf:
        shared_strings: list[str] = []
        if "xl/sharedStrings.xml" in zf.namelist():
            ss_root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
            for si in ss_root.findall("s:si", _XLSX_NS):
                shared_strings.append(
                    "".join(t.text or "" for t in si.findall(".//s:t", _XLSX_NS))
                )

        sheet_files = sorted(
            name
            for name in zf.namelist()
            if name.startswith("xl/worksheets/sheet") and name.endswith(".xml")
        )
        if not sheet_files:
            return result

        # Sheet 1: Testata Fattura
        header_rows = _read_xlsx_sheet_rows(zf, sheet_files[0], shared_strings)
        if len(header_rows) >= 2:
            headers = [h.lower() for h in header_rows[0]]
            vals = header_rows[1]
            row_map = {
                headers[i]: vals[i] if i < len(vals) else ""
                for i in range(len(headers))
            }
            total_invoice = _parse_float(row_map.get("totale fattura"))
            vat_amount = _parse_float(row_map.get("importo iva"))
            taxable_amount = _parse_float(row_map.get("imponibile"))
            total_due = _parse_float(row_map.get("totale dovuto"))
            result["header"] = {
                "issue_date": _excel_serial_to_iso_date(row_map.get("data emissione")),
                "document_number": row_map.get("numero fattura") or None,
                "total_invoice": total_invoice,
                "vat_amount": vat_amount,
                "taxable_amount": taxable_amount,
                "total_due": total_due,
                "due_date": _excel_serial_to_iso_date(row_map.get("data scadenza")),
                "document_type": row_map.get("tipo documento") or None,
            }
            if (
                total_invoice is not None
                and taxable_amount is not None
                and vat_amount is not None
            ):
                other_charges = round(total_invoice - taxable_amount - vat_amount, 2)
                result["other_charges_cost"] = other_charges if abs(other_charges) >= 0.01 else 0.0

        # Sheet 2: Righe Fattura
        if len(sheet_files) >= 2:
            detail_rows = _read_xlsx_sheet_rows(zf, sheet_files[1], shared_strings)
            if len(detail_rows) >= 2:
                cols = [c.lower() for c in detail_rows[0]]

                def _col(row: list[str], *candidates: str) -> str:
                    for cand in candidates:
                        for idx, col_name in enumerate(cols):
                            if col_name == cand and idx < len(row):
                                return row[idx]
                    for cand in candidates:
                        for idx, col_name in enumerate(cols):
                            if cand in col_name and idx < len(row):
                                return row[idx]
                    return ""

                cat_totals: dict[str, float] = {
                    "energy_sales": 0.0,
                    "network": 0.0,
                    "system_charges": 0.0,
                    "excise": 0.0,
                    "other": 0.0,
                }
                fixed_cost = 0.0
                power_cost = 0.0
                variable_cost = 0.0
                energy_lines: list[_KwhLine] = []
                loss_lines: list[_KwhLine] = []
                # kWh of the network and tax lines, used when no energy line is found
                fallback_charged: dict[tuple[str, str], float] = {}
                fallback_credited: dict[tuple[str, str], float] = {}
                fixed_periods_seen: set[tuple[str, str]] = set()
                periods_seen: set[tuple[str, str]] = set()
                line_items: list[dict[str, Any]] = []

                for row in detail_rows[1:]:
                    code = _col(row, "codice voce")
                    description = _col(row, "descrizione voce")
                    unit = _col(row, "unità di misura")
                    qty = _parse_float(_col(row, "quantità", "quantita"))
                    unit_price = _parse_float(_col(row, "prezzo unitario"))
                    total = _parse_float(_col(row, "totale"))
                    start_dt = _excel_serial_to_iso_date(_col(row, "data inizio"))
                    end_dt = _excel_serial_to_iso_date(_col(row, "data fine"))

                    if not code and not description:
                        continue

                    category = _classify_line_item(code, description)
                    if total is not None:
                        cat_totals[category] = round(cat_totals[category] + total, 4)

                    unit_l = unit.lower()
                    code_u = code.upper()
                    desc_l = description.lower()
                    period_key = (start_dt or "", end_dt or "")
                    if start_dt and end_dt:
                        periods_seen.add(period_key)

                    if unit_l == "pdp":
                        if start_dt and end_dt:
                            fixed_periods_seen.add(period_key)
                        if total is not None:
                            fixed_cost += total
                    elif unit_l == "kw":
                        if start_dt and end_dt:
                            fixed_periods_seen.add(period_key)
                        if total is not None:
                            power_cost += total
                    elif unit_l == "kwh":
                        if total is not None:
                            variable_cost += total
                        is_loss = code_u.startswith("PERDITE") or "perdite di rete" in desc_l
                        # Lines without kWh are one-off adjustments: they count in the
                        # bill totals above, not in quantities and unit prices.
                        if qty:
                            component, band = _split_band(code, description)
                            line = _KwhLine(
                                period=period_key,
                                component=component,
                                band=band,
                                quantity=qty,
                                cost=total if total is not None else qty * (unit_price or 0.0),
                            )
                            if is_loss:
                                if code_u.startswith("PERDITE"):
                                    loss_lines.append(line)
                            elif code_u.startswith("ENERGIA"):
                                if unit_price is not None or total is not None:
                                    energy_lines.append(line)
                            elif code_u in ("ASOS_QE", "OPZTAR_QE", "ERAREE_QE"):
                                side = fallback_charged if qty > 0 else fallback_credited
                                side[period_key] = max(side.get(period_key, 0.0), abs(qty))

                    line_items.append(
                        {
                            "code": code,
                            "description": description,
                            "category": category,
                            "unit": unit,
                            "quantity": qty,
                            "unit_price": unit_price,
                            "total": total,
                            "start_date": start_dt,
                            "end_date": end_dt,
                        }
                    )

                result["line_items"] = line_items
                result["breakdown"] = {
                    "energy_sales": round(cat_totals["energy_sales"], 2),
                    "network": round(cat_totals["network"], 2),
                    "system_charges": round(cat_totals["system_charges"], 2),
                    "excise": round(cat_totals["excise"], 2),
                    "other": round(cat_totals["other"], 2),
                    "quota_fissa": round(fixed_cost, 2),
                    "quota_potenza": round(power_cost, 2),
                    "quota_variabile": round(variable_cost, 2),
                    "vat": result["header"].get("vat_amount"),
                    "other_non_taxable": result["other_charges_cost"],
                }

                energy_kwh = _billed_kwh(energy_lines)
                billed_kwh = energy_kwh
                if billed_kwh <= 0:
                    billed_kwh = _sum_period_kwh(
                        {
                            period: fallback_charged.get(period, 0.0)
                            - fallback_credited.get(period, 0.0)
                            for period in fallback_charged.keys() | fallback_credited.keys()
                        }
                    )
                if billed_kwh > 0:
                    result["billed_kwh"] = round(billed_kwh, 2)
                losses_kwh = _billed_kwh(loss_lines)
                if losses_kwh > 0:
                    result["network_losses_kwh"] = round(losses_kwh, 2)
                if energy_kwh > 0:
                    result["energy_unit_price"] = round(
                        sum(line.cost for line in energy_lines) / energy_kwh, 6
                    )
                result["energy_unit_prices_by_band"] = _unit_prices_by_band(energy_lines)
                # Fixed and power charges are totals for the whole bill: normalize
                # them per month. None when no line has readable dates, so the
                # coordinator can use the billing period of the invoice.
                months = _months_of_latest_run(fixed_periods_seen or periods_seen)
                result["months_billed"] = months
                if months is not None:
                    result["fixed_monthly_cost"] = round((fixed_cost + power_cost) / months, 2)
                result["variable_consumption_cost"] = round(variable_cost, 2)

                taxable = result["header"].get("taxable_amount")
                vat = result["header"].get("vat_amount") or 0.0
                if billed_kwh > 0:
                    if taxable is not None:
                        result["effective_unit_cost_all_in"] = round((taxable + vat) / billed_kwh, 4)
                    # Variable cost (excluding excise or including all kWh items before VAT)
                    result["effective_variable_unit_cost"] = round(variable_cost / billed_kwh, 4)

    return result


# ---------------------------------------------------------------------------
# Pure-Python PDF Parser (ARERA 2025/2026 Alperia Bill Format)
# ---------------------------------------------------------------------------

_PDF_TOKEN_RE = re.compile(
    r"BT|ET|"
    r"(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+"
    r"(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+Tm|"
    r"(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(?:Td|TD)|"
    r"\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj|"
    r"\[(.*?)\]\s*TJ",
    re.S,
)


def _unescape_pdf_str(raw: str) -> str:
    """Unescape PDF literal string escapes."""
    text = (
        raw.replace(r"\(", "(")
        .replace(r"\)", ")")
        .replace(r"\\", "\\")
        .replace(r"\n", " ")
        .replace(r"\r", " ")
        .replace(r"\t", " ")
    )
    # Convert common WinAnsi/Latin1 euro & punctuation bytes decoded via latin1
    text = text.replace("\x80", "€").replace("\x92", "'").replace("\x93", '"').replace("\x94", '"').replace("\x96", "-")
    return text


def _extract_positioned_text(stream_text: str) -> list[tuple[float, float, str]]:
    """Extract (x, y, text) tuples from a decompressed PDF content stream."""
    items: list[tuple[float, float, str]] = []
    cur_x = cur_y = line_x = line_y = 0.0

    for match in _PDF_TOKEN_RE.finditer(stream_text):
        token = match.group(0)
        if token == "BT":
            cur_x = cur_y = line_x = line_y = 0.0
        elif token == "ET":
            continue
        elif token.endswith("Tm"):
            cur_x = line_x = float(match.group(5))
            cur_y = line_y = float(match.group(6))
        elif token.endswith(("Td", "TD")):
            line_x += float(match.group(7))
            line_y += float(match.group(8))
            cur_x, cur_y = line_x, line_y
        elif token.endswith("Tj"):
            txt = _unescape_pdf_str(match.group(9))
            if txt.strip():
                items.append((round(cur_x, 1), round(cur_y, 1), txt.strip()))
        elif token.endswith("TJ"):
            parts = re.findall(r"\(([^()\\]*(?:\\.[^()\\]*)*)\)", match.group(10))
            txt = _unescape_pdf_str("".join(parts))
            if txt.strip():
                items.append((round(cur_x, 1), round(cur_y, 1), txt.strip()))

    return items


def _extract_pdf_streams(raw_bytes: bytes) -> list[tuple[str, list[tuple[float, float, str]]]]:
    """Decompress FlateDecode streams in a PDF and return text + positioned fragments."""
    extracted: list[tuple[str, list[tuple[float, float, str]]]] = []
    for match in re.finditer(rb"stream\r?\n(.*?)\r?\nendstream", raw_bytes, re.S):
        raw_stream = match.group(1)
        try:
            decoded = zlib.decompress(raw_stream).decode("latin1", errors="ignore")
        except zlib.error:
            continue
        if "Tj" not in decoded and "TJ" not in decoded:
            continue
        items = _extract_positioned_text(decoded)
        if not items:
            continue
        flat = " ".join(t for _, _, t in items)
        flat = re.sub(r"\s+", " ", flat).strip()
        extracted.append((flat, items))
    return extracted


def _parse_monthly_history_table(items: list[tuple[float, float, str]]) -> list[dict[str, Any]]:
    """Parse the coordinate-aligned monthly consumption & PMax table from page 3."""
    month_headers: list[tuple[float, str, float]] = []
    for x, y, txt in items:
        clean = txt.strip()
        if clean.lower() in _ITALIAN_MONTHS and len(clean) == 3:
            month_headers.append((x, clean, y))

    if len(month_headers) < 2:
        return []

    # Group month headers by Y coordinate (pick the row with most months)
    by_y: dict[float, list[tuple[float, str]]] = {}
    for x, label, y in month_headers:
        matched_y = next((ky for ky in by_y if abs(ky - y) <= 3.0), y)
        by_y.setdefault(matched_y, []).append((x, label))

    best_y, cols = max(by_y.items(), key=lambda kv: len(kv[1]))
    cols.sort(key=lambda item: item[0])
    if len(cols) < 2:
        return []

    # Determine column spacing for nearest-column matching
    spacings = [cols[i + 1][0] - cols[i][0] for i in range(len(cols) - 1)]
    avg_spacing = sum(spacings) / len(spacings) if spacings else 25.5
    max_x_dist = avg_spacing * 0.65

    # Locate labeled data rows just below the month header row
    row_labels: dict[str, float] = {}
    for _x, y, txt in items:
        if not (best_y - 80.0 <= y <= best_y):
            continue
        tl = txt.lower().strip()
        if tl.startswith("f1") and "kwh" in tl:
            row_labels["f1_kwh"] = y
        elif tl.startswith("f2") and "kwh" in tl:
            row_labels["f2_kwh"] = y
        elif tl.startswith("f3") and "kwh" in tl:
            row_labels["f3_kwh"] = y
        elif tl.startswith("f0") and "kwh" in tl:
            row_labels["f0_kwh"] = y
        elif "totale" in tl and "kwh" in tl:
            row_labels["total_kwh"] = y
        elif "pmax" in tl:
            row_labels["pmax_kw"] = y

    if not row_labels:
        return []

    # Build grid initialized to 0 for energy bands and None for pmax
    history: list[dict[str, Any]] = [
        {
            "month": label,
            "month_num": _ITALIAN_MONTHS[label.lower()],
            "f1_kwh": 0.0,
            "f2_kwh": 0.0,
            "f3_kwh": 0.0,
            "total_kwh": 0.0,
            "pmax_kw": None,
        }
        for _, label in cols
    ]

    # Numbers in Alperia's table are right-aligned ~8-10pt to the right of the month label's X
    # Compute actual anchor shift dynamically from the Totale or PMax row (usually fully populated)
    anchor_shift = 9.0
    ref_y = row_labels.get("total_kwh") or row_labels.get("pmax_kw")
    if ref_y is not None:
        ref_xs = sorted(
            x
            for x, y, txt in items
            if abs(y - ref_y) <= 2.5 and x > cols[0][0] - 5 and _parse_float(txt) is not None
        )
        if len(ref_xs) == len(cols):
            shifts = [rx - cx for rx, (cx, _) in zip(ref_xs, cols, strict=True)]
            anchor_shift = sum(shifts) / len(shifts)

    col_centers = [cx + anchor_shift for cx, _ in cols]

    for field, target_y in row_labels.items():
        for x, y, txt in items:
            if abs(y - target_y) > 2.5:
                continue
            val = _parse_float(txt)
            if val is None:
                continue
            # Match to closest column center
            best_idx = min(range(len(col_centers)), key=lambda i: abs(x - col_centers[i]))
            if abs(x - col_centers[best_idx]) <= max_x_dist:
                if field == "f0_kwh":
                    history[best_idx]["total_kwh"] = val
                else:
                    history[best_idx][field] = val

    return history


def _parse_consumption_detail_table(items: list[tuple[float, float, str]]) -> dict[str, Any]:
    """Parse the 'Dettaglio consumi' table (F1/F2/F3 kWh, Peak/OffPeak, Max kW, Type)."""
    out: dict[str, Any] = {}
    # Find header row containing 'kWh' and 'kW' near 'Dettaglio consumi'
    header_y: float | None = None
    col_x: dict[str, float] = {}

    for _x, y, txt in items:
        if txt.strip().lower() == "dettaglio consumi":
            header_y = y
            break

    if header_y is None:
        return out

    for x, y, txt in items:
        if not (header_y - 25.0 <= y <= header_y):
            continue
        tl = txt.strip().lower()
        if tl == "tipo":
            col_x["tipo"] = x
        elif tl == "kwh" and "kwh" not in col_x:
            col_x["kwh"] = x
        elif tl == "peak":
            col_x["peak"] = x
        elif tl == "offpeak":
            col_x["offpeak"] = x
        elif tl == "kw":
            col_x["kw"] = x

    if not col_x:
        return out

    # The table holds one block of F1/F2/F3 (or F0) rows per month of the bill:
    # a bimonthly bill has two blocks. Read every block down to the legend
    # ('Tipologia consumi ...') or the next table, and sum them so the bands
    # match the billed consumption of the entire period.
    end_y = header_y - 220.0
    for _x, y, txt in items:
        tl = txt.strip().lower()
        if y < header_y - 18.0 and (
            tl.startswith("tipologia consumi")
            or tl in ("dettaglio letture", "matricola contatore")
        ):
            end_y = max(end_y, y + 2.0)
    row_band_items = [
        (x, y, txt)
        for x, y, txt in items
        if (end_y <= y <= header_y - 18.0)
    ]
    # Group into rows by Y
    rows_by_y: dict[float, list[tuple[float, str]]] = {}
    for x, y, txt in row_band_items:
        my = next((ky for ky in rows_by_y if abs(ky - y) <= 2.5), y)
        rows_by_y.setdefault(my, []).append((x, txt))

    bands: dict[str, float] = {}
    peak_total: float | None = None
    offpeak_total: float | None = None
    max_kw_values: list[float] = []
    periods: list[dict[str, Any]] = []
    current: dict[str, Any] | None = None

    def _note_reading_type(target: dict[str, Any], code: str) -> None:
        # One estimated reading makes the whole period (or bill) estimated
        if code == "S" or "reading_type" not in target:
            target["reading_type"] = code

    for y in sorted(rows_by_y.keys(), reverse=True):
        row = sorted(rows_by_y[y], key=lambda it: it[0])
        # A row starting with two dates opens a new month block
        dates = [t.strip() for _x, t in row if re.fullmatch(r"\d{2}/\d{2}/\d{4}", t.strip())]
        if len(dates) >= 2:
            current = {
                "period_start": _parse_it_date(dates[0]),
                "period_end": _parse_it_date(dates[1]),
            }
            periods.append(current)
        # Identify band label (F1, F2, F3, F0)
        band_label: str | None = None
        for x, txt in row:
            t = txt.strip().upper()
            if t in ("F1", "F2", "F3", "F0"):
                band_label = t
            elif t in ("R", "S", "A") and "tipo" in col_x and abs(x - col_x["tipo"]) <= 15:
                _note_reading_type(out, t)
                if current is not None:
                    _note_reading_type(current, t)

        if not band_label:
            continue

        for x, txt in row:
            val = _parse_float(txt)
            if val is None:
                continue
            if "kwh" in col_x and abs(x - col_x["kwh"]) <= 20:
                bands[band_label] = round(bands.get(band_label, 0.0) + val, 2)
                if current is not None:
                    bkey = f"{band_label.lower()}_kwh"
                    current[bkey] = round(current.get(bkey, 0.0) + val, 2)
            elif "peak" in col_x and abs(x - col_x["peak"]) <= 20:
                peak_total = round((peak_total or 0.0) + val, 2)
            elif "offpeak" in col_x and abs(x - col_x["offpeak"]) <= 22:
                offpeak_total = round((offpeak_total or 0.0) + val, 2)
            elif "kw" in col_x and abs(x - col_x["kw"]) <= 20:
                max_kw_values.append(val)
                if current is not None:
                    current["max_power_kw"] = max(current.get("max_power_kw", 0.0), val)

    if "F1" in bands:
        out["consumption_f1_kwh"] = bands["F1"]
    if "F2" in bands:
        out["consumption_f2_kwh"] = bands["F2"]
    if "F3" in bands:
        out["consumption_f3_kwh"] = bands["F3"]
    if "F0" in bands:
        out["consumption_f0_kwh"] = bands["F0"]
    if peak_total is not None:
        out["consumption_peak_kwh"] = peak_total
    if offpeak_total is not None:
        out["consumption_offpeak_kwh"] = offpeak_total
    if max_kw_values:
        out["max_power_drawn_kw"] = max(max_kw_values)
    if periods:
        out["periods"] = sorted(periods, key=lambda p: p.get("period_start") or "")

    return out


def _parse_meter_readings_table(items: list[tuple[float, float, str]]) -> dict[str, Any]:
    """Parse 'Dettaglio letture' (Matricola, Data lettura, Lettura F1/F2/F3 attiva)."""
    out: dict[str, Any] = {}
    header_y: float | None = None
    col_x: dict[str, float] = {}

    for x, y, txt in items:
        if txt.strip().lower() == "matricola contatore":
            header_y = y
            col_x["matricola"] = x
            break

    if header_y is None:
        return out

    for x, y, txt in items:
        if abs(y - header_y) > 4.0:
            continue
        tl = txt.strip().lower()
        if tl == "tipo":
            col_x["tipo"] = x
        elif tl == "um":
            col_x["um"] = x
        elif "data lett" in tl:
            col_x["date"] = x
        elif tl == "lettura f1":
            col_x["f1"] = x
        elif tl == "lettura f2":
            col_x["f2"] = x
        elif tl == "lettura f3":
            col_x["f3"] = x
        elif tl == "lettura f0":
            col_x["f0"] = x
        elif "tipo let" in tl:
            col_x["reading_type"] = x

    # Group rows below header_y down to header_y - 90
    rows_by_y: dict[float, list[tuple[float, str]]] = {}
    for x, y, txt in items:
        if header_y - 90.0 <= y < header_y - 3.0:
            my = next((ky for ky in rows_by_y if abs(ky - y) <= 2.5), y)
            rows_by_y.setdefault(my, []).append((x, txt))

    active_readings: list[dict[str, Any]] = []
    for y in sorted(rows_by_y.keys(), reverse=True):
        row = sorted(rows_by_y[y], key=lambda it: it[0])
        row_texts = [t.strip() for _, t in row]
        # We only want active energy rows: Tipo == 'A' and UM == 'kWh'
        has_kwh = any(t.lower() == "kwh" for t in row_texts)
        has_active = any(t == "A" for t in row_texts)
        if not (has_kwh and has_active):
            continue

        entry: dict[str, Any] = {}
        for x, txt in row:
            t = txt.strip()
            if "matricola" in col_x and abs(x - col_x["matricola"]) <= 25 and len(t) >= 6:
                entry["meter_serial"] = t
            elif re.match(r"^\d{2}/\d{2}/\d{4}$", t):
                entry["reading_date"] = _parse_it_date(t)
            elif "f1" in col_x and abs(x - (col_x["f1"] + 20)) <= 22:
                val = _parse_float(t)
                if val is not None:
                    entry["f1_kwh"] = val
            elif "f2" in col_x and abs(x - (col_x["f2"] + 20)) <= 22:
                val = _parse_float(t)
                if val is not None:
                    entry["f2_kwh"] = val
            elif "f3" in col_x and abs(x - (col_x["f3"] + 20)) <= 22:
                val = _parse_float(t)
                if val is not None:
                    entry["f3_kwh"] = val
            elif "f0" in col_x and abs(x - (col_x["f0"] + 20)) <= 22:
                val = _parse_float(t)
                if val is not None:
                    entry["f0_kwh"] = val
            elif t in ("R", "S", "A") and x > 450:
                entry["reading_type"] = t

        if entry.get("reading_date"):
            active_readings.append(entry)

    if active_readings:
        # Pick the most recent reading by ISO date
        active_readings.sort(key=lambda r: r.get("reading_date") or "")
        latest = active_readings[-1]
        out["meter_serial"] = latest.get("meter_serial")
        out["last_reading_date"] = latest.get("reading_date")
        out["last_reading_type"] = latest.get("reading_type")
        f1 = latest.get("f1_kwh")
        f2 = latest.get("f2_kwh")
        f3 = latest.get("f3_kwh")
        f0 = latest.get("f0_kwh")
        if f1 is not None:
            out["meter_reading_f1_kwh"] = f1
        if f2 is not None:
            out["meter_reading_f2_kwh"] = f2
        if f3 is not None:
            out["meter_reading_f3_kwh"] = f3
        if f1 is not None or f2 is not None or f3 is not None:
            out["meter_reading_total_kwh"] = round((f1 or 0.0) + (f2 or 0.0) + (f3 or 0.0), 2)
        elif f0 is not None and f0 > 0:
            out["meter_reading_total_kwh"] = round(f0, 2)

    return out


def parse_invoice_pdf(raw_bytes: bytes) -> dict[str, Any]:
    """Parse Alperia's ARERA invoice PDF into structured energy, billing, and meter data."""
    streams = _extract_pdf_streams(raw_bytes)
    full_text = "\n".join(text for text, _ in streams)
    result: dict[str, Any] = {
        "scontrino": {},
        "offer_box": {},
        "percentages": {},
        "consumption_detail": {},
        "meter_readings": {},
        "monthly_history": [],
    }

    if not full_text:
        return result

    # --- Page 1: Summary, annual consumption, payment status, breakdown percentages ---
    if m := re.search(
        r"Consumo totale fatturato del periodo\s+([\d.,]+)\s*kWh(?:\s+di cui\s+([\d.,]+)\s*kWh\s+di stima)?",
        full_text,
        re.I,
    ):
        result["actual_consumption_kwh"] = _parse_float(m.group(1))
        if m.group(2) is not None:
            result["estimated_consumption_kwh"] = _parse_float(m.group(2))

    if m := re.search(
        r"Consumo annuo aggiornato\s+([\d.,]+)\s*kWh\s*\(dal\s+(\d{2}/\d{2}/\d{4})\s+al\s+(\d{2}/\d{2}/\d{4})\)",
        full_text,
        re.I,
    ):
        result["annual_consumption_updated_kwh"] = _parse_float(m.group(1))
        result["annual_consumption_period"] = (
            f"{_parse_it_date(m.group(2))} / {_parse_it_date(m.group(3))}"
        )
    elif m := re.search(
        r"Consumo annuo aggiornato\s+(\d{2}/\d{2}/\d{4})\s*-\s*(\d{2}/\d{2}/\d{4}):\s*([\d.,]+)\s*kWh",
        full_text,
        re.I,
    ):
        result["annual_consumption_updated_kwh"] = _parse_float(m.group(3))
        result["annual_consumption_period"] = (
            f"{_parse_it_date(m.group(1))} / {_parse_it_date(m.group(2))}"
        )

    if m := re.search(r"Situazione pagamenti:\s*([A-ZÀ-Ü ]+?)(?:\s+Pronto intervento|\s*$|\n)", full_text):
        result["payment_situation"] = m.group(1).strip()

    if m := re.search(r"Pronto intervento guasti:\s*([\d ]{5,15})", full_text, re.I):
        result["emergency_phone"] = m.group(1).strip()

    # Breakdown percentages on page 1 pie chart
    pct_patterns = {
        "energy_sales": r"Spesa per vendita di energia elettrica\s*\((\d+)%\)",
        "network": r"Spesa per la rete\s*\((\d+)%\)",
        "excise": r"Accise\s*\((\d+)%\)",
        "system_charges": r"Oneri generali di sistema\s*\((\d+)%\)",
    }
    for key, pattern in pct_patterns.items():
        if m := re.search(pattern, full_text, re.I):
            result["percentages"][key] = int(m.group(1))

    # --- Page 2: Scontrino dell'energia ---
    scontrino: dict[str, Any] = {}
    if m := re.search(
        r"Quota Consumi\s+([\d.,]+)\s*kWh\s*x\s*([\d.,]+)\s*€/kWh\s+([\d.,]+)\s*€",
        full_text,
        re.I,
    ):
        scontrino["quota_consumi_kwh"] = _parse_float(m.group(1))
        scontrino["quota_consumi_unit_price"] = _parse_float(m.group(2))
        scontrino["quota_consumi_amount"] = _parse_float(m.group(3))
    if m := re.search(
        r"Quota Consumi.*?di cui spesa per vendita energia\s+([\d.,]+)\s*€/kWh\s+([\d.,]+)\s*€",
        full_text,
        re.I | re.S,
    ):
        scontrino["quota_consumi_vendita_unit"] = _parse_float(m.group(1))
        scontrino["quota_consumi_vendita_amount"] = _parse_float(m.group(2))
    if m := re.search(
        r"Quota Consumi.*?di cui spese per la rete e gli oneri generali di sistema\s+([\d.,]+)\s*€/kWh\s+([\d.,]+)\s*€",
        full_text,
        re.I | re.S,
    ):
        scontrino["quota_consumi_rete_unit"] = _parse_float(m.group(1))
        scontrino["quota_consumi_rete_amount"] = _parse_float(m.group(2))
    if m := re.search(
        r"Quota Fissa\s+[\d.,]+\s*mes[ei]\s*x\s*([\d.,]+)\s*€/PdP\s+([\d.,]+)\s*€",
        full_text,
        re.I,
    ):
        scontrino["quota_fissa_unit_price"] = _parse_float(m.group(1))
        scontrino["quota_fissa_amount"] = _parse_float(m.group(2))
    if m := re.search(
        r"Quota Potenza\s+([\d.,]+)\s*kW\s+per\s+[\d.,]+\s*mes[ei]\s*x\s*([\d.,]+)\s*€/kW\s+([\d.,]+)\s*€",
        full_text,
        re.I,
    ):
        scontrino["quota_potenza_kw"] = _parse_float(m.group(1))
        scontrino["quota_potenza_unit_price"] = _parse_float(m.group(2))
        scontrino["quota_potenza_amount"] = _parse_float(m.group(3))
    if m := re.search(r"Accise e IVA\s+([\d.,]+)\s*€", full_text, re.I):
        scontrino["accise_iva_amount"] = _parse_float(m.group(1))
    if m := re.search(r"Totale bolletta\s+([\d.,]+)\s*€", full_text, re.I):
        scontrino["totale_bolletta"] = _parse_float(m.group(1))
    if (
        m := re.search(
            r"Canone di abbonamento alla televisione per uso privato\s+([\d.,]+)\s*€",
            full_text,
            re.I,
        )
    ) or (
        m := re.search(
            r"di cui\s+([\d.,]+)\s*€\s+per il canone di abbonamento alla televisione",
            full_text,
            re.I,
        )
    ):
        scontrino["canone_tv"] = _parse_float(m.group(1))
    if m := re.search(r"Totale da pagare\s+([\d.,]+)\s*€", full_text, re.I):
        scontrino["totale_da_pagare"] = _parse_float(m.group(1))
    result["scontrino"] = scontrino

    # --- Page 2: Box dell'offerta ---
    offer_box: dict[str, Any] = {}
    if m := re.search(r"Codice offerta:\s*([A-Z0-9]+)", full_text):
        offer_box["arera_offer_code"] = m.group(1).strip()
    if m := re.search(r"Tipologia di offerta:\s*([A-Za-zÀ-ü ]+?)(?:\s*-|\n)", full_text):
        offer_box["offer_type"] = m.group(1).strip()
    if m := re.search(r"Tipologia di prezzo:\s*([A-Za-zÀ-ü ]+?)(?:\s*-|\n)", full_text):
        offer_box["price_type"] = m.group(1).strip()
    if m := re.search(
        r"Data di applicazione delle condizioni economiche:\s*(\d{2}/\d{2}/\d{4})",
        full_text,
        re.I,
    ):
        offer_box["conditions_start_date"] = _parse_it_date(m.group(1))
    if m := re.search(
        r"Data di scadenza delle condizioni economiche:\s*(\d{2}/\d{2}/\d{4})",
        full_text,
        re.I,
    ):
        offer_box["conditions_expiry_date"] = _parse_it_date(m.group(1))
    if m := re.search(r"Data di scadenza del contratto:\s*([A-Za-zÀ-ü0-9 /]+?)(?:\s*-|\n)", full_text, re.I):
        offer_box["contract_expiry"] = m.group(1).strip()
    if m := re.search(r"Presenza di oneri di recesso anticipato:\s*(SI|SÌ|NO)", full_text, re.I):
        offer_box["early_termination_fee"] = m.group(1).upper() != "NO"
    result["offer_box"] = offer_box

    # --- Page 3: Coordinate-aligned tables (Consumption Detail, Meter Readings, Monthly History) ---
    for flat, items in streams:
        if "Dettaglio consumi" in flat and not result["consumption_detail"]:
            result["consumption_detail"] = _parse_consumption_detail_table(items)
        if "Matricola contatore" in flat and not result["meter_readings"]:
            result["meter_readings"] = _parse_meter_readings_table(items)
        if "PMax" in flat and not result["monthly_history"]:
            result["monthly_history"] = _parse_monthly_history_table(items)

    return result
