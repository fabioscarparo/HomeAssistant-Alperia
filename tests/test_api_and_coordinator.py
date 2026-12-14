"""Unit tests for Alperia API auth/refresh flow and supply aggregation logic."""

from __future__ import annotations

import importlib.util
import pathlib
import sys
import types
import unittest
from datetime import date

REPO_ROOT = pathlib.Path(__file__).resolve().parents[1]
COMP_DIR = REPO_ROOT / "custom_components" / "alperia"


def _load_package_without_ha() -> tuple[types.ModuleType, types.ModuleType]:
    """Load api.py and coordinator.py with lightweight stubs for Home Assistant."""
    # Stub minimal aiohttp if not installed in local test python
    if "aiohttp" not in sys.modules:
        aio_mod = types.ModuleType("aiohttp")

        class _ClientError(Exception):
            pass

        class _ClientTimeout:
            def __init__(self, total: float = 30) -> None:
                self.total = total

        aio_mod.ClientError = _ClientError
        aio_mod.ClientTimeout = _ClientTimeout
        aio_mod.ClientSession = object
        sys.modules["aiohttp"] = aio_mod

    # Stub minimal homeassistant modules for coordinator import
    ha_stubs = {
        "homeassistant": {},
        "homeassistant.config_entries": {"ConfigEntry": object},
        "homeassistant.const": {"CONF_PASSWORD": "password", "CONF_USERNAME": "username"},
        "homeassistant.core": {"HomeAssistant": object},
        "homeassistant.exceptions": {"ConfigEntryAuthFailed": type("ConfigEntryAuthFailed", (Exception,), {})},
        "homeassistant.helpers": {},
        "homeassistant.helpers.aiohttp_client": {"async_get_clientsession": lambda hass: None},
        "homeassistant.helpers.storage": {"Store": type("Store", (), {"__class_getitem__": classmethod(lambda cls, _x: cls)})},
        "homeassistant.helpers.update_coordinator": {
            "DataUpdateCoordinator": type("DataUpdateCoordinator", (), {"__class_getitem__": classmethod(lambda cls, _x: cls)}),
            "UpdateFailed": type("UpdateFailed", (Exception,), {}),
        },
    }
    for mod_name, attrs in ha_stubs.items():
        if mod_name not in sys.modules:
            m = types.ModuleType(mod_name)
            for k, v in attrs.items():
                setattr(m, k, v)
            sys.modules[mod_name] = m

    # Create parent package shell without executing __init__.py
    pkg_name = "alperia_testpkg"
    pkg = types.ModuleType(pkg_name)
    pkg.__path__ = [str(COMP_DIR)]
    sys.modules[pkg_name] = pkg

    def _load(sub: str) -> types.ModuleType:
        spec = importlib.util.spec_from_file_location(f"{pkg_name}.{sub}", COMP_DIR / f"{sub}.py")
        assert spec and spec.loader
        mod = importlib.util.module_from_spec(spec)
        sys.modules[f"{pkg_name}.{sub}"] = mod
        spec.loader.exec_module(mod)
        return mod

    _load("const")
    _load("parsers")
    api_mod = _load("api")
    coord_mod = _load("coordinator")
    return api_mod, coord_mod


API_MOD, COORD_MOD = _load_package_without_ha()


class _FakeResponse:
    def __init__(self, status: int, json_data=None) -> None:
        self.status = status
        self.ok = 200 <= status < 300
        self._json = json_data
        self.content_length = 0 if json_data is None else 10

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return False

    async def json(self, content_type=None):
        return self._json

    async def text(self):
        return "" if self._json is None else "{}"


class TestAlperiaApiAndCoordinator(unittest.IsolatedAsyncioTestCase):
    """Test token refresh, 401 retry, and coordinator supply data building."""

    async def test_login_and_401_refresh_retry(self) -> None:
        calls: list[tuple[str, str]] = []

        class _FakeSession:
            def __init__(self) -> None:
                self._info_calls = 0

            def post(self, url: str, **kwargs):
                calls.append(("POST", url))
                if url.endswith("/oauth/login"):
                    return _FakeResponse(
                        200,
                        {"accessToken": "tok-1", "refreshToken": "ref-1", "expiresIn": 3600},
                    )
                if url.endswith("/oauth/refresh"):
                    return _FakeResponse(
                        200,
                        {"accessToken": "tok-2", "refreshToken": "ref-2", "expiresIn": 3600},
                    )
                return _FakeResponse(404, {})

            def request(self, method: str, url: str, **kwargs):
                calls.append((method, url))
                if url.endswith("/user/info"):
                    self._info_calls += 1
                    if self._info_calls == 1:
                        return _FakeResponse(401, {"errorMessage": "Expired"})
                    return _FakeResponse(200, {"customers": [{"customerCode": "100001"}]})
                return _FakeResponse(204, None)

        client = API_MOD.AlperiaApiClient("user@example.com", "secret", _FakeSession())
        info = await client.async_get_user_info()
        self.assertEqual(info["customers"][0]["customerCode"], "100001")
        paths = [u.split("/api/privatearea")[1] for _, u in calls]
        self.assertEqual(paths, ["/oauth/login", "/user/info", "/oauth/refresh", "/user/info"])

    async def test_invalid_auth_raises_auth_error(self) -> None:
        class _FailSession:
            def post(self, url: str, **kwargs):
                return _FakeResponse(401, {"errorMessage": {"errors": {"userNotFound": True}}})

        client = API_MOD.AlperiaApiClient("bad@example.com", "wrong", _FailSession())
        with self.assertRaises(API_MOD.AlperiaAuthError):
            await client.async_login()

    def test_build_supply_data_aggregates_invoices_and_docs(self) -> None:
        supply = {
            "supplyCode": "900001",
            "supplyType": "Power",
            "supplyState": "Active",
            "contract": {
                "contractCode": "800001",
                "offer": {"offerCode": "OFF1", "externalOfferCode": "EXT1", "name": "ALPERIA DEMO"},
                "stipulatedAt": "2026-01-15T00:00:00+00:00",
            },
            "power": {
                "yearlyConsumption": 4500.0,
                "pointOfDelivery": "IT001E00000001",
                "voltage": "BT_220",
                "committedPower": 6.0,
                "availablePower": 6.6,
                "powerMeterType": "Meter2G",
                "threePhase": False,
            },
            "billingProfile": {
                "paymentTypes": ["SDD"],
                "billingFrequency": "Monthly",
                "mailingType": "Email",
            },
            "activationDate": "2026-02-01T00:00:00+00:00",
            "distributor": "05779711000",
        }
        invoices = [
            {
                "invoiceId": 2,
                "invoiceCode": "INV_2",
                "documentNumber": "AEL02",
                "documentDate": "2026-11-20T00:00:00+00:00",
                "startDate": "2026-10-01T00:00:00+00:00",
                "endDate": "2026-10-31T00:00:00+00:00",
                "dueDate": "2026-12-20T00:00:00+00:00",
                "amount": 50.0,
                "balance": 50.0,
                "isPaid": False,
                "isExpired": False,
                "sdd": True,
                "serviceType": "Power",
                "supplies": [{"supplyCode": "900001"}],
                "totalCount": 2,
            },
            {
                "invoiceId": 1,
                "invoiceCode": "INV_1",
                "documentNumber": "AEL01",
                "documentDate": "2026-10-20T00:00:00+00:00",
                "startDate": "2026-09-01T00:00:00+00:00",
                "endDate": "2026-09-30T00:00:00+00:00",
                "dueDate": "2026-11-20T00:00:00+00:00",
                "paymentDate": "2026-11-20T00:00:00+00:00",
                "amount": 40.0,
                "balance": 0.0,
                "isPaid": True,
                "isExpired": True,
                "sdd": True,
                "serviceType": "Power",
                "supplies": [{"supplyCode": "900001"}],
                "totalCount": 2,
            },
        ]
        doc_cache = {
            "INV_2": {
                "xlsx": {
                    "energy_unit_price": 0.09,
                    "billed_kwh": 100.0,
                    "fixed_monthly_cost": 25.0,
                    "effective_unit_cost_all_in": 0.41,
                    "header": {"taxable_amount": 37.0, "vat_amount": 3.7},
                    "breakdown": {"quota_fissa": 14.0, "quota_potenza": 11.0},
                },
                "pdf": {
                    "actual_consumption_kwh": 98.5,
                    "annual_consumption_updated_kwh": 900.0,
                    "scontrino": {"canone_tv": 9.3, "totale_bolletta": 40.7},
                    "offer_box": {"conditions_expiry_date": "2026-12-31"},
                    "consumption_detail": {
                        "consumption_f1_kwh": 20.0,
                        "consumption_f2_kwh": 30.0,
                        "consumption_f3_kwh": 48.5,
                        "max_power_drawn_kw": 3.0,
                    },
                    "monthly_history": [
                        {"month": "Dic", "month_num": 12, "total_kwh": 140.0, "pmax_kw": 3.2},
                        {"month": "Gen", "month_num": 1, "total_kwh": 120.0, "pmax_kw": 2.9},
                        {"month": "Ott", "month_num": 10, "total_kwh": 99.0, "pmax_kw": 3.0},
                    ],
                },
            }
        }

        sup_data = COORD_MOD.build_supply_data(
            supply, invoices, doc_cache, total_same_type=1, today=date(2026, 12, 1)
        )
        self.assertEqual(sup_data.supply_state, "active")
        self.assertEqual(sup_data.unpaid_balance, 50.0)
        self.assertEqual(len(sup_data.unpaid_invoices), 1)
        self.assertEqual(len(sup_data.overdue_invoices), 0)
        self.assertEqual(sup_data.yearly_spend, 90.0)
        self.assertEqual(sup_data.average_monthly_bill, 45.0)
        self.assertEqual(sup_data.power_utilization_pct, 50.0)
        self.assertTrue(sup_data.offer_expiring_soon)  # 30 days <= 60 days
        mh = sup_data.latest_doc["monthly_history"]
        self.assertEqual([m["year"] for m in mh], [2025, 2026, 2026])
        self.assertEqual(mh[2]["bill_amount"], 50.0)


if __name__ == "__main__":
    unittest.main()
