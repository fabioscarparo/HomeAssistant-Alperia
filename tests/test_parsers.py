"""Unit tests for Alperia pure-Python XLSX and PDF document parsers."""

from __future__ import annotations

import io
import pathlib
import sys
import unittest
import zipfile
import zlib

# Allow importing parsers module directly without Home Assistant installed
COMP_DIR = pathlib.Path(__file__).resolve().parents[1] / "custom_components" / "alperia"
sys.path.insert(0, str(COMP_DIR))

import parsers  # noqa: E402


def _build_synthetic_xlsx() -> bytes:
    """Build a minimal valid XLSX matching Alperia's Testata + Righe Fattura schema."""
    shared = [
        # Sheet 1 headers & row
        "Data emissione",
        "Numero fattura",
        "Totale fattura",
        "Importo IVA",
        "Imponibile",
        "Totale dovuto",
        "Data scadenza",
        "Numero fattura storno",
        "Data storno",
        "Tipo documento",
        "Codice cliente",
        "AEL2600000001",
        "TD01",
        "100001",
        # Sheet 2 headers
        "Codice gruppo",
        "Punto di fornitura",
        "Data inizio",
        "Data fine",
        "Codice voce fattura",
        "Descrizione voce",
        "Unità di misura",
        "Quantità",
        "Prezzo unitario",
        "Unità di misura totale",
        "Totale",
        # Sheet 2 line item strings
        "IT001E00000000",
        "ENERGIA_QE",
        "Prezzo fisso - F0",
        "kWh",
        "PERDITE_QE",
        "Prezzo Perdite di rete - Prezzo fisso - F0",
        "CVS_EE_QF",
        "Oneri CVS",
        "PdP",
        "OPZTAR_QP",
        "T2 DIS- Potenza",
        "kW",
        "OPZTAR_QF",
        "T1 DIS- Fissa",
        "ASOS_QE",
        "ASOS - Variabile",
        "ERAREE_QE",
        "Accisa energia elettrica (assoggettato)",
    ]
    idx = {s: i for i, s in enumerate(shared)}

    ss_xml = (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        + "".join(f"<si><t>{s}</t></si>" for s in shared)
        + "</sst>"
    )

    def _s_cell(ref: str, text: str) -> str:
        return f'<c r="{ref}" t="s"><v>{idx[text]}</v></c>'

    def _n_cell(ref: str, num: str) -> str:
        return f'<c r="{ref}"><v>{num}</v></c>'

    sheet1 = (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'
        "<row r=\"1\">"
        + _s_cell("A1", "Data emissione")
        + _s_cell("B1", "Numero fattura")
        + _s_cell("C1", "Totale fattura")
        + _s_cell("D1", "Importo IVA")
        + _s_cell("E1", "Imponibile")
        + _s_cell("F1", "Totale dovuto")
        + _s_cell("G1", "Data scadenza")
        + _s_cell("J1", "Tipo documento")
        + _s_cell("K1", "Codice cliente")
        + "</row>"
        "<row r=\"2\">"
        + _n_cell("A2", "46345.958333333336")
        + _s_cell("B2", "AEL2600000001")
        + _n_cell("C2", "53.72")
        + _n_cell("D2", "4.03")
        + _n_cell("E2", "40.31")
        + _n_cell("F2", "53.72")
        + _n_cell("G2", "46375.958333333336")
        + _s_cell("J2", "TD01")
        + _s_cell("K2", "100001")
        + "</row>"
        "</sheetData></worksheet>"
    )

    detail_items = [
        ("ENERGIA_QE", "Prezzo fisso - F0", "kWh", "100", "0.095", "9.50"),
        ("PERDITE_QE", "Prezzo Perdite di rete - Prezzo fisso - F0", "kWh", "10", "0.095", "0.95"),
        ("CVS_EE_QF", "Oneri CVS", "PdP", "1", "12", "12.00"),
        ("OPZTAR_QF", "T1 DIS- Fissa", "PdP", "1", "1.92", "1.92"),
        ("OPZTAR_QP", "T2 DIS- Potenza", "kW", "6", "1.96", "11.76"),
        ("ASOS_QE", "ASOS - Variabile", "kWh", "100", "0.0191", "1.91"),
        ("ERAREE_QE", "Accisa energia elettrica (assoggettato)", "kWh", "100", "0.0227", "2.27"),
    ]
    rows_xml = [
        "<row r=\"1\">"
        + _s_cell("A1", "Data emissione")
        + _s_cell("B1", "Numero fattura")
        + _s_cell("C1", "Codice gruppo")
        + _s_cell("D1", "Punto di fornitura")
        + _s_cell("E1", "Data inizio")
        + _s_cell("F1", "Data fine")
        + _s_cell("G1", "Codice voce fattura")
        + _s_cell("H1", "Descrizione voce")
        + _s_cell("I1", "Unità di misura")
        + _s_cell("J1", "Quantità")
        + _s_cell("K1", "Prezzo unitario")
        + _s_cell("L1", "Unità di misura totale")
        + _s_cell("M1", "Totale")
        + "</row>"
    ]
    for r_i, (code, desc, unit, qty, price, tot) in enumerate(detail_items, start=2):
        rows_xml.append(
            f'<row r="{r_i}">'
            + _n_cell(f"A{r_i}", "46345.958333333336")
            + _s_cell(f"B{r_i}", "AEL2600000001")
            + _s_cell(f"D{r_i}", "IT001E00000000")
            + _n_cell(f"E{r_i}", "46295.916666666664")
            + _n_cell(f"F{r_i}", "46325.958333333336")
            + _s_cell(f"G{r_i}", code)
            + _s_cell(f"H{r_i}", desc)
            + _s_cell(f"I{r_i}", unit)
            + _n_cell(f"J{r_i}", qty)
            + _n_cell(f"K{r_i}", price)
            + _n_cell(f"M{r_i}", tot)
            + "</row>"
        )

    sheet2 = (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'
        + "".join(rows_xml)
        + "</sheetData></worksheet>"
    )

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("xl/sharedStrings.xml", ss_xml)
        zf.writestr("xl/worksheets/sheet1.xml", sheet1)
        zf.writestr("xl/worksheets/sheet2.xml", sheet2)
    return buf.getvalue()


def _build_synthetic_pdf() -> bytes:
    """Build a minimal synthetic PDF with FlateDecode streams matching Alperia layout."""
    def _stream(content: str) -> bytes:
        comp = zlib.compress(content.encode("latin1"))
        return b"stream\n" + comp + b"\nendstream\n"

    page1 = (
        "BT 1 0 0 1 30 700 Tm "
        "(Situazione pagamenti: REGOLARE) Tj "
        "(Pronto intervento guasti: 803 500) Tj "
        "(Consumo totale fatturato del periodo 100,00 kWh di cui 0,00 kWh di stima) Tj "
        r"(Consumo annuo aggiornato 1.150,40 kWh \(dal 01/01/2026 al 31/10/2026\)) Tj "
        r"(Spesa per vendita di energia elettrica \(55%\)) Tj "
        r"(Spesa per la rete \(34%\)) Tj "
        r"(Oneri generali di sistema \(5%\)) Tj "
        r"(Accise \(6%\)) Tj ET"
    )
    page2 = (
        "BT 1 0 0 1 30 700 Tm "
        "(Quota Consumi 100,0 kWh x 0.150000 \x80/kWh 15,00 \x80) Tj "
        "(di cui spesa per vendita energia 0.104500 \x80/kWh 10,45 \x80) Tj "
        "(di cui spese per la rete e gli oneri generali di sistema 0.045500 \x80/kWh 4,55 \x80) Tj "
        "(Quota Fissa 1 mese x 13.920000 \x80/PdP 13,92 \x80) Tj "
        "(Quota Potenza 6,0 kW per 1 mese x 1.960000 \x80/kW 11,76 \x80) Tj "
        "(Accise e IVA 6,30 \x80) Tj "
        "(Totale bolletta 44,34 \x80) Tj "
        "(Canone di abbonamento alla televisione per uso privato 9,38 \x80) Tj "
        "(Totale da pagare 53,72 \x80) Tj "
        "(- Codice offerta: 000368ESFML02XXTEST000000001) Tj "
        "(- Tipologia di offerta: Fisso - Tipologia di prezzo: Monorario -) Tj "
        "(- Data di applicazione delle condizioni economiche: 01/01/2026) Tj "
        "(- Data di scadenza delle condizioni economiche: 31/12/2026) Tj "
        "(- Data di scadenza del contratto: A TEMPO INDETERMINATO -) Tj "
        "(- Presenza di oneri di recesso anticipato: NO) Tj ET"
    )
    page3 = (
        "BT "
        "1 0 0 1 37.4 727.6 Tm (Dettaglio consumi) Tj "
        "1 0 0 1 109.9 710.1 Tm (Tipo) Tj "
        "1 0 0 1 176.8 710.1 Tm (kWh) Tj "
        "1 0 0 1 217.9 718.6 Tm (Peak) Tj "
        "1 0 0 1 251.6 718.6 Tm (OffPeak) Tj "
        "1 0 0 1 396.1 710.1 Tm (kW) Tj "
        "1 0 0 1 114.3 701.9 Tm (R) Tj "
        "1 0 0 1 132.6 701.9 Tm (F1) Tj "
        "1 0 0 1 176.5 701.9 Tm (20.50) Tj "
        "1 0 0 1 219.0 701.9 Tm (20.50) Tj "
        "1 0 0 1 257.7 701.9 Tm (79.50) Tj "
        "1 0 0 1 391.9 701.9 Tm (3.85) Tj "
        "1 0 0 1 132.6 694.0 Tm (F2) Tj "
        "1 0 0 1 172.7 694.0 Tm (30.00) Tj "
        "1 0 0 1 391.9 694.0 Tm (3.85) Tj "
        "1 0 0 1 132.6 686.0 Tm (F3) Tj "
        "1 0 0 1 172.7 686.0 Tm (49.50) Tj "
        "1 0 0 1 391.9 686.0 Tm (3.85) Tj "
        # Meter readings
        "1 0 0 1 40.6 613.2 Tm (Matricola contatore) Tj "
        "1 0 0 1 110.0 613.2 Tm (Tipo) Tj "
        "1 0 0 1 135.0 613.2 Tm (UM) Tj "
        "1 0 0 1 173.2 613.2 Tm (Data lett.) Tj "
        "1 0 0 1 218.6 613.2 Tm (Lettura F1) Tj "
        "1 0 0 1 261.1 613.2 Tm (Lettura F2) Tj "
        "1 0 0 1 303.6 613.2 Tm (Lettura F3) Tj "
        "1 0 0 1 39.0 596.2 Tm (TESTMETER987654) Tj "
        "1 0 0 1 110.0 596.2 Tm (A) Tj "
        "1 0 0 1 135.0 596.2 Tm (kWh) Tj "
        "1 0 0 1 173.2 596.2 Tm (31/10/2026) Tj "
        "1 0 0 1 241.7 596.2 Tm (100.25) Tj "
        "1 0 0 1 280.4 596.2 Tm (200.50) Tj "
        "1 0 0 1 322.9 596.2 Tm (350.25) Tj "
        "1 0 0 1 510.0 596.2 Tm (R) Tj "
        # Monthly history with intentional blank (zero) F1 in Sep
        "1 0 0 1 109.9 399.0 Tm (Ago) Tj "
        "1 0 0 1 135.2 399.0 Tm (Set) Tj "
        "1 0 0 1 161.4 399.0 Tm (Ott) Tj "
        "1 0 0 1 43.1 384.9 Tm ( F1 kwh) Tj "
        "1 0 0 1 118.5 384.9 Tm (10) Tj "
        "1 0 0 1 172.9 384.9 Tm (21) Tj "
        "1 0 0 1 43.1 376.2 Tm ( F2 kwh) Tj "
        "1 0 0 1 118.5 376.2 Tm (15) Tj "
        "1 0 0 1 144.0 376.2 Tm (5) Tj "
        "1 0 0 1 172.9 376.2 Tm (30) Tj "
        "1 0 0 1 43.1 367.5 Tm ( F3 kwh) Tj "
        "1 0 0 1 118.5 367.5 Tm (25) Tj "
        "1 0 0 1 144.0 367.5 Tm (10) Tj "
        "1 0 0 1 169.5 367.5 Tm (49) Tj "
        "1 0 0 1 43.1 358.8 Tm ( Totale \\(kWh\\)) Tj "
        "1 0 0 1 118.5 358.8 Tm (50) Tj "
        "1 0 0 1 144.0 358.8 Tm (15) Tj "
        "1 0 0 1 169.5 358.8 Tm (100) Tj "
        "1 0 0 1 43.1 350.1 Tm ( PMax \\(kW\\)) Tj "
        "1 0 0 1 121.9 350.1 Tm (2) Tj "
        "1 0 0 1 147.4 350.1 Tm (1) Tj "
        "1 0 0 1 172.9 350.1 Tm (4) Tj "
        "ET"
    )

    return b"%PDF-1.4\n" + _stream(page1) + _stream(page2) + _stream(page3) + b"%%EOF\n"


_SEP = ("2026-09-01", "2026-09-30")
_OCT = ("2026-10-01", "2026-10-31")
_MAR = ("2026-03-01", "2026-03-31")


def _parse_lines(*lines: tuple) -> dict:
    """Parse an XLSX built from (period, code, description, unit, qty, price, total) lines."""

    def _sheet(rows: list[list[str]]) -> str:
        body = "".join(
            f'<row r="{r}">'
            + "".join(
                f'<c r="{chr(65 + c)}{r}" t="str"><v>{val}</v></c>' for c, val in enumerate(row)
            )
            + "</row>"
            for r, row in enumerate(rows, start=1)
        )
        return (
            '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            f"<sheetData>{body}</sheetData></worksheet>"
        )

    def _it_date(iso: str) -> str:
        return "/".join(reversed(iso.split("-"))) if iso else ""

    header = [
        "Data inizio", "Data fine", "Codice voce fattura", "Descrizione voce",
        "Unità di misura", "Quantità", "Prezzo unitario", "Totale",
    ]
    detail = [
        [_it_date(period[0]), _it_date(period[1]), *(str(val) for val in rest)]
        for period, *rest in lines
    ]
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr(
            "xl/worksheets/sheet1.xml",
            _sheet([["Totale fattura", "Importo IVA", "Imponibile"], ["55", "5", "50"]]),
        )
        zf.writestr("xl/worksheets/sheet2.xml", _sheet([header, *detail]))
    return parsers.parse_invoice_detail_xlsx(buf.getvalue())


class TestBilledKwh(unittest.TestCase):
    """kWh, unit prices and billed months for the different line layouts of a bill."""

    def test_credit_and_rebill_of_a_past_month_are_netted(self) -> None:
        res = _parse_lines(
            (_OCT, "ENERGIA_QE", "Prezzo - F0", "kWh", 100, 0.1, 10),
            (_MAR, "ENERGIA_QE", "Prezzo - F0", "kWh", -100, 0.1, -10),
            (_MAR, "ENERGIA_QE", "Prezzo - F0", "kWh", 95, 0.1, 9.5),
        )
        self.assertAlmostEqual(res["billed_kwh"], 95.0)
        self.assertAlmostEqual(res["energy_unit_price"], 0.1)

    def test_credit_of_an_indexed_tariff_is_netted_once(self) -> None:
        lines = [
            (_OCT, "ENERGIAFIX_QE", "PUN", "kWh", 200, 0.1, 20),
            (_OCT, "ENERGIAVAR_QE", "Spread", "kWh", 200, 0.02, 4),
        ]
        for code, name, price in (("ENERGIAFIX_QE", "PUN", 0.1), ("ENERGIAVAR_QE", "Spread", 0.02)):
            lines += [(_MAR, code, name, "kWh", qty, price, qty * price) for qty in (-100, 95)]
        res = _parse_lines(*lines)
        self.assertAlmostEqual(res["billed_kwh"], 195.0)
        self.assertAlmostEqual(res["energy_unit_price"], 0.12)

    def test_peak_and_offpeak_lines_are_different_kwh(self) -> None:
        res = _parse_lines(
            (_OCT, "ENERGIA_QE", "Prezzo Peak", "kWh", 40, 0.12, 4.8),
            (_OCT, "ENERGIA_QE", "Prezzo OffPeak", "kWh", 60, 0.1, 6),
            (_OCT, "PERDITE_QE", "Perdite di rete Peak", "kWh", 4, 0.12, 0.48),
            (_OCT, "PERDITE_QE", "Perdite di rete OffPeak", "kWh", 6, 0.1, 0.6),
        )
        self.assertAlmostEqual(res["billed_kwh"], 100.0)
        self.assertAlmostEqual(res["network_losses_kwh"], 10.0)
        self.assertAlmostEqual(res["energy_unit_price"], 0.108)
        self.assertEqual(res["energy_unit_prices_by_band"], {"PEAK": 0.12, "OFFPEAK": 0.1})

    def test_single_spread_line_repeats_the_kwh_of_the_bands(self) -> None:
        res = _parse_lines(
            (_OCT, "ENERGIAFIX_QE", "PUN - F1", "kWh", 40, 0.1, 4),
            (_OCT, "ENERGIAFIX_QE", "PUN - F2", "kWh", 30, 0.1, 3),
            (_OCT, "ENERGIAFIX_QE", "PUN - F3", "kWh", 30, 0.1, 3),
            (_OCT, "ENERGIAVAR_QE", "Spread", "kWh", 100, 0.02, 2),
        )
        self.assertAlmostEqual(res["billed_kwh"], 100.0)
        self.assertAlmostEqual(res["energy_unit_price"], 0.12)
        self.assertEqual(res["energy_unit_prices_by_band"], {"F1": 0.12, "F2": 0.12, "F3": 0.12})

    def test_spread_line_for_the_whole_bimester_repeats_monthly_kwh(self) -> None:
        res = _parse_lines(
            (_SEP, "ENERGIAFIX_QE", "PUN", "kWh", 90, 0.1, 9),
            (_OCT, "ENERGIAFIX_QE", "PUN", "kWh", 110, 0.1, 11),
            ((_SEP[0], _OCT[1]), "ENERGIAVAR_QE", "Spread", "kWh", 200, 0.02, 4),
        )
        self.assertAlmostEqual(res["billed_kwh"], 200.0)
        self.assertAlmostEqual(res["energy_unit_price"], 0.12)

    def test_fixed_adjustment_of_a_past_month_is_not_a_billed_month(self) -> None:
        res = _parse_lines(
            (_OCT, "CVS_EE_QF", "Oneri CVS", "PdP", 1, 10, 10),
            (_MAR, "CVS_EE_QF", "Ricalcolo", "PdP", 1, 0.2, 0.2),
        )
        self.assertEqual(res["months_billed"], 1)
        self.assertAlmostEqual(res["fixed_monthly_cost"], 10.2)

    def test_lines_without_dates_leave_the_months_unknown(self) -> None:
        undated = ("", "")
        res = _parse_lines(
            (undated, "ENERGIA_QE", "Prezzo - F0", "kWh", 200, 0.1, 20),
            (undated, "CVS_EE_QF", "Oneri CVS", "PdP", 2, 10, 20),
        )
        self.assertAlmostEqual(res["billed_kwh"], 200.0)
        self.assertIsNone(res["months_billed"])
        self.assertIsNone(res["fixed_monthly_cost"])


class TestAlperiaParsers(unittest.TestCase):
    """Test XLSX and PDF parsing accuracy and edge cases."""

    def test_parse_invoice_detail_xlsx(self) -> None:
        raw = _build_synthetic_xlsx()
        res = parsers.parse_invoice_detail_xlsx(raw)

        self.assertEqual(res["header"]["document_number"], "AEL2600000001")
        self.assertEqual(res["header"]["issue_date"], "2026-11-20")
        self.assertEqual(res["header"]["due_date"], "2026-12-20")
        self.assertAlmostEqual(res["header"]["total_invoice"], 53.72)
        self.assertAlmostEqual(res["header"]["taxable_amount"], 40.31)
        self.assertAlmostEqual(res["header"]["vat_amount"], 4.03)

        self.assertAlmostEqual(res["energy_unit_price"], 0.095)
        self.assertEqual(res["energy_unit_prices_by_band"], {"F0": 0.095})
        self.assertAlmostEqual(res["billed_kwh"], 100.0)
        self.assertAlmostEqual(res["network_losses_kwh"], 10.0)
        self.assertAlmostEqual(res["fixed_monthly_cost"], 25.68)  # 12 + 1.92 + 11.76
        self.assertAlmostEqual(res["other_charges_cost"], 9.38)
        self.assertAlmostEqual(res["breakdown"]["energy_sales"], 22.45)  # 9.50 + 0.95 + 12.00
        self.assertAlmostEqual(res["breakdown"]["network"], 13.68)  # 1.92 + 11.76
        self.assertAlmostEqual(res["breakdown"]["system_charges"], 1.91)
        self.assertAlmostEqual(res["breakdown"]["excise"], 2.27)
        self.assertEqual(len(res["line_items"]), 7)

    def test_parse_invoice_pdf(self) -> None:
        raw = _build_synthetic_pdf()
        res = parsers.parse_invoice_pdf(raw)

        self.assertAlmostEqual(res["actual_consumption_kwh"], 100.0)
        self.assertAlmostEqual(res["estimated_consumption_kwh"], 0.0)
        self.assertAlmostEqual(res["annual_consumption_updated_kwh"], 1150.4)
        self.assertEqual(res["annual_consumption_period"], "2026-01-01 / 2026-10-31")
        self.assertEqual(res["payment_situation"], "REGOLARE")
        self.assertEqual(res["emergency_phone"], "803 500")
        self.assertEqual(
            res["percentages"],
            {"energy_sales": 55, "network": 34, "system_charges": 5, "excise": 6},
        )

        sc = res["scontrino"]
        self.assertAlmostEqual(sc["quota_consumi_amount"], 15.0)
        self.assertAlmostEqual(sc["quota_fissa_amount"], 13.92)
        self.assertAlmostEqual(sc["quota_potenza_amount"], 11.76)
        self.assertAlmostEqual(sc["canone_tv"], 9.38)
        self.assertAlmostEqual(sc["totale_da_pagare"], 53.72)

        ob = res["offer_box"]
        self.assertEqual(ob["arera_offer_code"], "000368ESFML02XXTEST000000001")
        self.assertEqual(ob["offer_type"], "Fisso")
        self.assertEqual(ob["price_type"], "Monorario")
        self.assertEqual(ob["conditions_expiry_date"], "2026-12-31")
        self.assertFalse(ob["early_termination_fee"])

        cd = res["consumption_detail"]
        self.assertEqual(cd["reading_type"], "R")
        self.assertAlmostEqual(cd["consumption_f1_kwh"], 20.5)
        self.assertAlmostEqual(cd["consumption_f2_kwh"], 30.0)
        self.assertAlmostEqual(cd["consumption_f3_kwh"], 49.5)
        self.assertAlmostEqual(cd["max_power_drawn_kw"], 3.85)

        mr = res["meter_readings"]
        self.assertEqual(mr["meter_serial"], "TESTMETER987654")
        self.assertEqual(mr["last_reading_date"], "2026-10-31")
        self.assertAlmostEqual(mr["meter_reading_total_kwh"], 651.0)

        hist = res["monthly_history"]
        self.assertEqual(len(hist), 3)
        # Ensure Set correctly got 0.0 for missing F1 cell and Ott got 21.0
        self.assertEqual(hist[0]["month"], "Ago")
        self.assertAlmostEqual(hist[0]["f1_kwh"], 10.0)
        self.assertEqual(hist[1]["month"], "Set")
        self.assertAlmostEqual(hist[1]["f1_kwh"], 0.0)
        self.assertAlmostEqual(hist[1]["total_kwh"], 15.0)
        self.assertEqual(hist[2]["month"], "Ott")
        self.assertAlmostEqual(hist[2]["f1_kwh"], 21.0)
        self.assertAlmostEqual(hist[2]["pmax_kw"], 4.0)

    def test_parse_bimonthly_indexed_xlsx_deduplicates_kwh_and_normalizes_fixed(self) -> None:
        """Verify indexed PUN+spread and bimonthly lines do not double-count kWh or fixed costs."""
        # Serial dates: 46266=2026-09-01, 46295=2026-09-30, 46296=2026-10-01, 46326=2026-10-31
        # Plus an unrelated past adjustment period (46082=2026-03-01 .. 46112=2026-03-31)
        detail_items = [
            # Month 1 (Sep): F1 (40 kWh) + F23 (60 kWh) with PUN (0.10) + spread (0.02) = 0.12
            ("46266", "46295", "ENERGIAFIX_QE", "Prezzo PUN - F1", "kWh", "40", "0.10", "4.00"),
            ("46266", "46295", "ENERGIAVAR_QE", "Spread - F1", "kWh", "40", "0.02", "0.80"),
            ("46266", "46295", "ENERGIAFIX_QE", "Prezzo PUN - F2", "kWh", "60", "0.09", "5.40"),
            ("46266", "46295", "ENERGIAVAR_QE", "Spread - F2", "kWh", "60", "0.02", "1.20"),
            ("46266", "46295", "PERDITEFIX_QE", "Perdite di rete PUN - F1", "kWh", "4", "0.10", "0.40"),
            ("46266", "46295", "PERDITEVAR_QE", "Perdite di rete Spread - F1", "kWh", "4", "0.02", "0.08"),
            ("46266", "46295", "PERDITEFIX_QE", "Perdite di rete PUN - F2", "kWh", "6", "0.09", "0.54"),
            ("46266", "46295", "PERDITEVAR_QE", "Perdite di rete Spread - F2", "kWh", "6", "0.02", "0.12"),
            ("46266", "46295", "CVS_EE_QF", "Oneri CVS", "PdP", "1", "10.00", "10.00"),
            ("46266", "46295", "OPZTAR_QP", "T2 DIS- Potenza", "kW", "3", "2.00", "6.00"),
            ("46266", "46295", "ASOS_QE", "ASOS - Variabile", "kWh", "100", "0.03", "3.00"),
            # Month 2 (Oct): F1 (50 kWh) + F2 (50 kWh) with PUN (0.11) + spread (0.02) = 0.13
            ("46296", "46326", "ENERGIAFIX_QE", "Prezzo PUN - F1", "kWh", "50", "0.11", "5.50"),
            ("46296", "46326", "ENERGIAVAR_QE", "Spread - F1", "kWh", "50", "0.02", "1.00"),
            ("46296", "46326", "ENERGIAFIX_QE", "Prezzo PUN - F2", "kWh", "50", "0.10", "5.00"),
            ("46296", "46326", "ENERGIAVAR_QE", "Spread - F2", "kWh", "50", "0.02", "1.00"),
            ("46296", "46326", "PERDITEFIX_QE", "Perdite di rete PUN - F1", "kWh", "5", "0.11", "0.55"),
            ("46296", "46326", "PERDITEVAR_QE", "Perdite di rete Spread - F1", "kWh", "5", "0.02", "0.10"),
            ("46296", "46326", "PERDITEFIX_QE", "Perdite di rete PUN - F2", "kWh", "5", "0.10", "0.50"),
            ("46296", "46326", "PERDITEVAR_QE", "Perdite di rete Spread - F2", "kWh", "5", "0.02", "0.10"),
            ("46296", "46326", "CVS_EE_QF", "Oneri CVS", "PdP", "1", "10.00", "10.00"),
            ("46296", "46326", "OPZTAR_QP", "T2 DIS- Potenza", "kW", "3", "2.00", "6.00"),
            ("46296", "46326", "ASOS_QE", "ASOS - Variabile", "kWh", "100", "0.03", "3.00"),
            # Past non-fixed adjustment line (must not turn 2-month bill into 3 months)
            ("46082", "46112", "DISP_QE", "Ricalcolo dispacciamento", "kWh", "0", "0.01", "0.21"),
        ]
        shared: list[str] = [
            "Data emissione",
            "Numero fattura",
            "Totale fattura",
            "Importo IVA",
            "Imponibile",
            "Totale dovuto",
            "Data scadenza",
            "Tipo documento",
            "Codice cliente",
            "AEL2600000099",
            "TD01",
            "100001",
            "Codice gruppo",
            "Punto di fornitura",
            "Data inizio",
            "Data fine",
            "Codice voce fattura",
            "Descrizione voce",
            "Unità di misura",
            "Quantità",
            "Prezzo unitario",
            "Unità di misura totale",
            "Totale",
            "IT001E00000099",
        ]
        for _s, _e, code, desc, unit, *_rest in detail_items:
            for val in (code, desc, unit):
                if val not in shared:
                    shared.append(val)
        idx = {s: i for i, s in enumerate(shared)}
        ss_xml = (
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            + "".join(f"<si><t>{s}</t></si>" for s in shared)
            + "</sst>"
        )

        def _s_cell(ref: str, text: str) -> str:
            return f'<c r="{ref}" t="s"><v>{idx[text]}</v></c>'

        def _n_cell(ref: str, num: str) -> str:
            return f'<c r="{ref}"><v>{num}</v></c>'

        sheet1 = (
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'
            '<row r="1">'
            + _s_cell("A1", "Data emissione")
            + _s_cell("B1", "Numero fattura")
            + _s_cell("C1", "Totale fattura")
            + _s_cell("D1", "Importo IVA")
            + _s_cell("E1", "Imponibile")
            + _s_cell("F1", "Totale dovuto")
            + _s_cell("G1", "Data scadenza")
            + "</row>"
            '<row r="2">'
            + _n_cell("A2", "46346")
            + _s_cell("B2", "AEL2600000099")
            + _n_cell("C2", "70.40")
            + _n_cell("D2", "6.40")
            + _n_cell("E2", "64.00")
            + _n_cell("F2", "70.40")
            + _n_cell("G2", "46376")
            + "</row></sheetData></worksheet>"
        )
        rows_xml = [
            '<row r="1">'
            + _s_cell("A1", "Data emissione")
            + _s_cell("B1", "Numero fattura")
            + _s_cell("D1", "Punto di fornitura")
            + _s_cell("E1", "Data inizio")
            + _s_cell("F1", "Data fine")
            + _s_cell("G1", "Codice voce fattura")
            + _s_cell("H1", "Descrizione voce")
            + _s_cell("I1", "Unità di misura")
            + _s_cell("J1", "Quantità")
            + _s_cell("K1", "Prezzo unitario")
            + _s_cell("M1", "Totale")
            + "</row>"
        ]
        for r_i, (s_dt, e_dt, code, desc, unit, qty, price, tot) in enumerate(detail_items, start=2):
            rows_xml.append(
                f'<row r="{r_i}">'
                + _n_cell(f"A{r_i}", "46346")
                + _s_cell(f"B{r_i}", "AEL2600000099")
                + _s_cell(f"D{r_i}", "IT001E00000099")
                + _n_cell(f"E{r_i}", s_dt)
                + _n_cell(f"F{r_i}", e_dt)
                + _s_cell(f"G{r_i}", code)
                + _s_cell(f"H{r_i}", desc)
                + _s_cell(f"I{r_i}", unit)
                + _n_cell(f"J{r_i}", qty)
                + _n_cell(f"K{r_i}", price)
                + _n_cell(f"M{r_i}", tot)
                + "</row>"
            )
        sheet2 = (
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'
            + "".join(rows_xml)
            + "</sheetData></worksheet>"
        )
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
            zf.writestr("xl/sharedStrings.xml", ss_xml)
            zf.writestr("xl/worksheets/sheet1.xml", sheet1)
            zf.writestr("xl/worksheets/sheet2.xml", sheet2)

        res = parsers.parse_invoice_detail_xlsx(buf.getvalue())
        self.assertEqual(res["months_billed"], 2)
        # 100 kWh (Sep) + 100 kWh (Oct) = 200 kWh (NOT 400 kWh)
        self.assertAlmostEqual(res["billed_kwh"], 200.0)
        # Losses: 4+6 (Sep) + 5+5 (Oct) = 20 kWh (NOT 40 kWh, and NOT collapsed across bands)
        self.assertAlmostEqual(res["network_losses_kwh"], 20.0)
        # Energy cost = 4.80 + 6.60 + 6.50 + 6.00 = 23.90 / 200 = 0.1195 EUR/kWh
        self.assertAlmostEqual(res["energy_unit_price"], 0.1195, places=6)
        # F1: (4.80 + 6.50) / 90 = 0.125556, F2: (6.60 + 6.00) / 110 = 0.114545
        self.assertAlmostEqual(res["energy_unit_prices_by_band"]["F1"], 0.125556, places=6)
        self.assertAlmostEqual(res["energy_unit_prices_by_band"]["F2"], 0.114545, places=6)
        # Fixed charges = (20.00 + 12.00) / 2 months = 16.00 EUR/month
        self.assertAlmostEqual(res["fixed_monthly_cost"], 16.0)
        # All-in: (64.00 + 6.40) / 200 = 0.352
        self.assertAlmostEqual(res["effective_unit_cost_all_in"], 0.352, places=4)

    def test_one_estimated_month_makes_the_bill_estimated(self) -> None:
        items = [(37.4, 727.6, "Dettaglio consumi"), (109.9, 710.1, "Tipo"), (176.8, 710.1, "kWh")]
        for y, code, start, end in (
            (701.9, "R", "01/09/2026", "30/09/2026"),
            (668.0, "S", "01/10/2026", "31/10/2026"),
        ):
            row = ((40.0, start), (75.0, end), (114.3, code), (132.6, "F1"), (176.5, "40.00"))
            items += [(x, y, text) for x, text in row]
        res = parsers._parse_consumption_detail_table(items)
        self.assertEqual(res["reading_type"], "S")
        self.assertEqual([p["reading_type"] for p in res["periods"]], ["R", "S"])

    def test_parse_bimonthly_pdf_consumption_detail_sums_both_months(self) -> None:
        """Verify bimonthly PDF consumption table sums both month blocks without mixing bands."""
        def _stream(text: str) -> bytes:
            comp = zlib.compress(text.encode("latin-1"))
            return b"stream\n" + comp + b"\nendstream\n"

        page = (
            "BT "
            "1 0 0 1 37.4 727.6 Tm (Dettaglio consumi) Tj "
            "1 0 0 1 109.9 710.1 Tm (Tipo) Tj "
            "1 0 0 1 176.8 710.1 Tm (kWh) Tj "
            "1 0 0 1 217.9 718.6 Tm (Peak) Tj "
            "1 0 0 1 251.6 718.6 Tm (OffPeak) Tj "
            "1 0 0 1 396.1 710.1 Tm (kW) Tj "
            # Month 1 (Sep 2026)
            "1 0 0 1 40.0 701.9 Tm (01/09/2026) Tj "
            "1 0 0 1 75.0 701.9 Tm (30/09/2026) Tj "
            "1 0 0 1 114.3 701.9 Tm (R) Tj "
            "1 0 0 1 132.6 701.9 Tm (F1) Tj "
            "1 0 0 1 176.5 701.9 Tm (15.00) Tj "
            "1 0 0 1 219.0 701.9 Tm (15.00) Tj "
            "1 0 0 1 257.7 701.9 Tm (85.00) Tj "
            "1 0 0 1 391.9 701.9 Tm (2.40) Tj "
            "1 0 0 1 132.6 693.9 Tm (F2) Tj "
            "1 0 0 1 176.5 693.9 Tm (35.00) Tj "
            "1 0 0 1 391.9 693.9 Tm (2.40) Tj "
            "1 0 0 1 132.6 685.9 Tm (F3) Tj "
            "1 0 0 1 176.5 685.9 Tm (50.00) Tj "
            "1 0 0 1 391.9 685.9 Tm (2.40) Tj "
            # Month 2 (Oct 2026) - sits below the old 55pt cutoff!
            "1 0 0 1 40.0 668.0 Tm (01/10/2026) Tj "
            "1 0 0 1 75.0 668.0 Tm (31/10/2026) Tj "
            "1 0 0 1 114.3 668.0 Tm (R) Tj "
            "1 0 0 1 132.6 668.0 Tm (F1) Tj "
            "1 0 0 1 176.5 668.0 Tm (25.00) Tj "
            "1 0 0 1 219.0 668.0 Tm (25.00) Tj "
            "1 0 0 1 257.7 668.0 Tm (95.00) Tj "
            "1 0 0 1 391.9 668.0 Tm (3.60) Tj "
            "1 0 0 1 132.6 660.0 Tm (F2) Tj "
            "1 0 0 1 176.5 660.0 Tm (40.00) Tj "
            "1 0 0 1 391.9 660.0 Tm (3.60) Tj "
            "1 0 0 1 132.6 652.0 Tm (F3) Tj "
            "1 0 0 1 176.5 652.0 Tm (55.00) Tj "
            "1 0 0 1 391.9 652.0 Tm (3.60) Tj "
            # Legend footer
            "1 0 0 1 37.4 636.0 Tm (Tipologia consumi: R=Rilevato) Tj "
            "ET"
        )
        raw_pdf = b"%PDF-1.4\n" + _stream(page) + b"%%EOF\n"
        res = parsers.parse_invoice_pdf(raw_pdf)
        cd = res["consumption_detail"]
        self.assertAlmostEqual(cd["consumption_f1_kwh"], 40.0)
        self.assertAlmostEqual(cd["consumption_f2_kwh"], 75.0)
        self.assertAlmostEqual(cd["consumption_f3_kwh"], 105.0)
        self.assertEqual(cd["reading_type"], "R")
        self.assertAlmostEqual(cd["consumption_peak_kwh"], 40.0)
        self.assertAlmostEqual(cd["consumption_offpeak_kwh"], 180.0)
        self.assertAlmostEqual(cd["max_power_drawn_kw"], 3.6)
        self.assertEqual(len(cd["periods"]), 2)
        self.assertEqual(cd["periods"][0]["period_start"], "2026-09-01")
        self.assertAlmostEqual(cd["periods"][0]["f1_kwh"], 15.0)
        self.assertEqual(cd["periods"][1]["period_start"], "2026-10-01")
        self.assertAlmostEqual(cd["periods"][1]["f3_kwh"], 55.0)
        self.assertAlmostEqual(cd["periods"][1]["max_power_kw"], 3.6)


if __name__ == "__main__":
    unittest.main()
