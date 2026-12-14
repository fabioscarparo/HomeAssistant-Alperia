"""Check login and data against a real Alperia account, without Home Assistant.

    python scripts/verifica_accesso.py

Asks for email and password, signs in like the integration, lists customer
codes, supplies, invoices, notifications and parses the latest invoice Excel
detail and PDF (Scontrino dell'energia, F1/F2/F3 bands, meter readings,
monthly history). Nothing is saved unless you pass --salva: then raw answers
go to verifica_*.json (personal data, never commit them).

Needs only aiohttp.
"""

from __future__ import annotations

import argparse
import asyncio
import getpass
import importlib.util
import json
import sys
import types
from pathlib import Path

import aiohttp

PACKAGE_DIR = Path(__file__).resolve().parent.parent / "custom_components" / "alperia"


def _load_modules():
    """Load pure integration modules without __init__.py (which requires Home Assistant)."""
    pkg_name = "alperia_verifica"
    pkg = types.ModuleType(pkg_name)
    pkg.__path__ = [str(PACKAGE_DIR)]
    sys.modules[pkg_name] = pkg
    mods = {}
    for mod_name in ("const", "parsers", "api"):
        spec = importlib.util.spec_from_file_location(
            f"{pkg_name}.{mod_name}", PACKAGE_DIR / f"{mod_name}.py"
        )
        assert spec and spec.loader
        mod = importlib.util.module_from_spec(spec)
        sys.modules[f"{pkg_name}.{mod_name}"] = mod
        spec.loader.exec_module(mod)
        mods[mod_name] = mod
    return mods["const"], mods["api"], mods["parsers"]


async def main(save_raw: bool) -> int:
    """Run interactive verification against Alperia's Private Area API."""
    _const, api_mod, parsers_mod = _load_modules()
    email = input("Email Area Clienti Alperia: ").strip()
    password = getpass.getpass("Password: ")

    async with aiohttp.ClientSession() as session:
        client = api_mod.AlperiaApiClient(email, password, session)
        try:
            token = await client.async_login()
        except api_mod.AlperiaApiError as err:
            print(f"\nAccesso non riuscito ({type(err).__name__}): {err}")
            return 1

        print(
            f"\nAccesso riuscito. Refresh token "
            f"{'presente' if token.refresh_token else 'assente'}."
        )

        # Verify refresh flow
        try:
            await client._async_refresh_token()
            print("Rinnovo del token: ok.")
        except api_mod.AlperiaApiError as err:
            print(f"Rinnovo del token non riuscito ({type(err).__name__}): {err}")

        user_info = await client.async_get_user_info()
        customers = user_info.get("customers") or []
        print(f"\nCodici cliente trovati: {len(customers)}")

        notifs = await client.async_get_notifications(page=1, page_size=20)
        print(
            f"Notifiche: {notifs.get('unread_count', 0)} non lette "
            f"su {notifs.get('total_count', 0)} totali."
        )

        for cust in customers:
            code = str(cust.get("customerCode") or "")
            if not code:
                continue
            print(f"\n=== Codice cliente {code} ({cust.get('segment') or cust.get('customerType')}) ===")
            supplies = await client.async_get_supplies(code)
            print(f"Forniture trovate: {len(supplies)}")
            for sup in supplies:
                power = sup.get("power") or {}
                offer = ((sup.get("contract") or {}).get("offer") or {}).get("name") or "-"
                print(
                    f"  - {sup.get('supplyType')} {sup.get('supplyCode')} ({sup.get('supplyState')}) | "
                    f"POD {power.get('pointOfDelivery') or '-'} | "
                    f"Potenza {power.get('committedPower')}/{power.get('availablePower')} kW | "
                    f"Offerta: {offer}"
                )

            invoices = await client.async_get_all_invoices(code, limit=12)
            print(f"\nUltime bollette ({len(invoices)}):")
            for inv in invoices:
                stato = "pagata" if inv.get("isPaid") else ("scaduta" if inv.get("isExpired") else "da pagare")
                print(
                    f"  {inv.get('documentNumber')} | "
                    f"{(inv.get('startDate') or '')[:10]}..{(inv.get('endDate') or '')[:10]} | "
                    f"scade {(inv.get('dueDate') or '')[:10]} | "
                    f"{float(inv.get('amount') or 0):>7.2f} € | {stato}"
                )

            if invoices:
                latest = invoices[0]
                print(f"\nAnalisi documenti ultima bolletta ({latest.get('documentNumber')}):")
                try:
                    _, raw_xlsx = await client.async_download_invoice_detail_xlsx(
                        code, str(latest["documentNumber"]), str(latest["documentDate"])
                    )
                    xlsx_res = parsers_mod.parse_invoice_detail_xlsx(raw_xlsx)
                    print(
                        f"  Excel: {len(xlsx_res['line_items'])} voci | "
                        f"Prezzo energia: {xlsx_res['energy_unit_price']} €/kWh | "
                        f"Fissi: {xlsx_res['fixed_monthly_cost']} € | "
                        f"kWh fatturati: {xlsx_res['billed_kwh']}"
                    )
                except Exception as err:  # noqa: BLE001
                    print(f"  Excel non disponibile: {err}")

                if file_id := latest.get("invoiceFileId"):
                    try:
                        _, raw_pdf = await client.async_download_file(str(file_id))
                        pdf_res = parsers_mod.parse_invoice_pdf(raw_pdf)
                        cd = pdf_res.get("consumption_detail") or {}
                        mr = pdf_res.get("meter_readings") or {}
                        ob = pdf_res.get("offer_box") or {}
                        print(
                            f"  PDF: consumo={pdf_res.get('actual_consumption_kwh')} kWh "
                            f"(F1={cd.get('consumption_f1_kwh')}, F2={cd.get('consumption_f2_kwh')}, "
                            f"F3={cd.get('consumption_f3_kwh')}), PMax={cd.get('max_power_drawn_kw')} kW"
                        )
                        print(
                            f"  Letture ({mr.get('last_reading_date')}): "
                            f"totale={mr.get('meter_reading_total_kwh')} kWh | "
                            f"Scadenza condizioni: {ob.get('conditions_expiry_date') or 'n/d'} | "
                            f"Storico mesi: {len(pdf_res.get('monthly_history') or [])}"
                        )
                    except Exception as err:  # noqa: BLE001
                        print(f"  PDF non disponibile: {err}")

            if save_raw:
                out_file = Path(f"verifica_{code}.json")
                out_file.write_text(
                    json.dumps(
                        {
                            "supplies": supplies,
                            "invoices": invoices,
                            "notifications": notifs,
                        },
                        indent=2,
                        ensure_ascii=False,
                    ),
                    encoding="utf-8",
                )
                print(
                    f"  Risposte salvate in {out_file} "
                    "(contengono dati personali: non condividerle o committarle)"
                )
    return 0


if __name__ == "__main__":
    arg_parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    arg_parser.add_argument(
        "--salva",
        action="store_true",
        help="salva le risposte grezze in verifica_<codice>.json",
    )
    sys.exit(asyncio.run(main(arg_parser.parse_args().salva)))
