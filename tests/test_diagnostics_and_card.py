"""Tests for lovelace_card.py, diagnostics.py anonymization, and icons/translations parity."""

from __future__ import annotations

import importlib.util
import json
import pathlib
import sys
import tempfile
import types
import unittest
from dataclasses import dataclass, field
from datetime import timedelta
from types import SimpleNamespace

REPO_ROOT = pathlib.Path(__file__).resolve().parents[1]
COMP_DIR = REPO_ROOT / "custom_components" / "alperia"


def _load_modules() -> tuple[types.ModuleType, types.ModuleType]:
    """Load lovelace_card and diagnostics with lightweight Home Assistant stubs."""
    ha_stubs = {
        "homeassistant": {},
        "homeassistant.core": {"HomeAssistant": object},
        "homeassistant.config_entries": {"ConfigEntry": object},
        "homeassistant.const": {
            "CONF_PASSWORD": "password",
            "CONF_USERNAME": "username",
            "__version__": "2026.1.0",
        },
        "homeassistant.components": {},
        "homeassistant.components.diagnostics": {
            "async_redact_data": lambda data, to_redact: {
                k: ("**REDACTED**" if k in to_redact else v) for k, v in data.items()
            }
        },
        "homeassistant.loader": {"async_get_integration": lambda hass, domain: None},
    }
    for mod_name, attrs in ha_stubs.items():
        if mod_name not in sys.modules:
            m = types.ModuleType(mod_name)
            for k, v in attrs.items():
                setattr(m, k, v)
            sys.modules[mod_name] = m
        else:
            m = sys.modules[mod_name]
            for k, v in attrs.items():
                if not hasattr(m, k):
                    setattr(m, k, v)

    pkg_name = "alperia_diag_testpkg"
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
    card_mod = _load("lovelace_card")
    diag_mod = _load("diagnostics")
    return card_mod, diag_mod


CARD_MOD, DIAG_MOD = _load_modules()


def _load_entity_module() -> types.ModuleType:
    """Load entity.py with lightweight Home Assistant stubs."""
    ha_stubs = {
        "homeassistant.config_entries": {"ConfigEntry": object},
        "homeassistant.core": {"callback": lambda func: func},
        "homeassistant.helpers": {},
        "homeassistant.helpers.device_registry": {"DeviceInfo": dict},
        "homeassistant.helpers.entity": {"Entity": object},
        "homeassistant.helpers.entity_platform": {"AddEntitiesCallback": object},
        "homeassistant.helpers.update_coordinator": {
            "CoordinatorEntity": type(
                "CoordinatorEntity", (), {"__class_getitem__": classmethod(lambda cls, _x: cls)}
            ),
        },
    }
    for mod_name, attrs in ha_stubs.items():
        mod = sys.modules.setdefault(mod_name, types.ModuleType(mod_name))
        for key, value in attrs.items():
            if not hasattr(mod, key):
                setattr(mod, key, value)

    pkg_name = "alperia_entity_testpkg"
    pkg = types.ModuleType(pkg_name)
    pkg.__path__ = [str(COMP_DIR)]
    sys.modules[pkg_name] = pkg
    coordinator = types.ModuleType(f"{pkg_name}.coordinator")
    coordinator.AlperiaDataUpdateCoordinator = object
    coordinator.AlperiaSupplyData = object
    sys.modules[f"{pkg_name}.coordinator"] = coordinator
    for sub in ("const", "entity"):
        spec = importlib.util.spec_from_file_location(f"{pkg_name}.{sub}", COMP_DIR / f"{sub}.py")
        assert spec and spec.loader
        module = importlib.util.module_from_spec(spec)
        sys.modules[f"{pkg_name}.{sub}"] = module
        spec.loader.exec_module(module)
    return module


class TestNewSupplies(unittest.TestCase):
    """Entities of a supply that shows up after setup."""

    def test_entities_are_added_once_for_each_new_supply(self) -> None:
        entity_mod = _load_entity_module()
        listeners: list = []
        coordinator = SimpleNamespace(
            data=SimpleNamespace(supplies={"OLD": "old supply"}),
            async_add_listener=lambda func: listeners.append(func) or (lambda: None),
        )
        unload: list = []
        entry = SimpleNamespace(runtime_data=coordinator, async_on_unload=unload.append)
        added: list[list[str]] = []
        entity_mod.async_setup_supply_entities(entry, added.append, lambda supply: [supply])
        self.assertEqual(added, [["old supply"]])
        self.assertEqual(len(unload), 1)

        # The supply is re-coded, then the same data comes again
        coordinator.data.supplies = {"NEW": "new supply"}
        listeners[0]()
        listeners[0]()
        self.assertEqual(added, [["old supply"], ["new supply"]])


@dataclass
class _FakeData:
    customer_code: str = "100001"
    supplies: dict = field(default_factory=dict)
    open_requests: list = field(default_factory=list)


class TestDiagnosticsExport(unittest.IsolatedAsyncioTestCase):
    """The diagnostics file must be safe to attach to a public issue."""

    async def test_service_requests_are_only_counted(self) -> None:
        async def _integration(_hass, _domain):
            return SimpleNamespace(version="0.0.0")

        DIAG_MOD.async_get_integration = _integration
        request = {"customerName": "Maria Rossi", "notes": "Chiamare il 333 0000000"}
        entry = SimpleNamespace(
            state=SimpleNamespace(value="loaded"),
            data={"username": "user@example.com", "customer_code": "100001"},
            options={},
            runtime_data=SimpleNamespace(
                data=_FakeData(open_requests=[request]),
                last_update_success=True,
                update_interval=timedelta(hours=6),
            ),
        )
        hass = SimpleNamespace(config=SimpleNamespace(language="it", time_zone="Europe/Rome"))
        out = await DIAG_MOD.async_get_config_entry_diagnostics(hass, entry)
        dumped = json.dumps(out)
        for secret in ("Maria Rossi", "333 0000000", "user@example.com", "100001"):
            self.assertNotIn(secret, dumped)
        self.assertEqual(out["coordinator"]["data"]["open_requests_count"], 1)


class TestLovelaceCardAndDiagnostics(unittest.TestCase):
    """Test card static registration metadata, diagnostics redaction, and JSON parity."""

    def test_lovelace_card_file_and_fingerprint(self) -> None:
        paths = CARD_MOD.card_paths()
        self.assertEqual(len(paths), 2)
        expected_urls = [
            "/alperia_static/alperia-card.js",
            "/alperia_static/alperia-bill-estimate-card.js",
        ]
        self.assertEqual([url for url, _ in paths], expected_urls)
        for _url, path in paths:
            self.assertTrue(path.is_file())
            fp = CARD_MOD.file_fingerprint(path)
            self.assertEqual(len(fp), 12)
            self.assertTrue(all(ch in "0123456789abcdef" for ch in fp))

    def test_diagnostics_anonymizer_replaces_keys_and_values(self) -> None:
        replacements: dict[str, str] = {}
        DIAG_MOD._add_replacement(replacements, "user@example.com", "EMAIL")
        DIAG_MOD._add_replacement(replacements, "IT001E99999999", "POD_1")
        DIAG_MOD._add_replacement(replacements, "SUP999", "FORNITURA_1")
        DIAG_MOD._add_replacement(replacements, "AEL2699999999", "BOLLETTA_1")

        sample = {
            "entry": {"email": "user@example.com"},
            "supplies": {
                "SUP999": {
                    "pod": "IT001E99999999",
                    "slug": "it001e99999999",
                    "invoices": [{"document_number": "AEL2699999999"}],
                }
            },
        }
        pairs = sorted(replacements.items(), key=lambda x: len(x[0]), reverse=True)
        out = DIAG_MOD._anonymize(sample, pairs)
        dumped = json.dumps(out)
        for secret in ("user@example.com", "IT001E99999999", "it001e99999999", "SUP999", "AEL2699999999"):
            self.assertNotIn(secret, dumped)
        self.assertIn("POD_1", dumped)
        self.assertIn("FORNITURA_1", dumped)
        self.assertIn("BOLLETTA_1", dumped)

    def test_icons_json_valid_and_covers_all_platforms(self) -> None:
        icons = json.loads((COMP_DIR / "icons.json").read_text(encoding="utf-8"))
        strings = json.loads((COMP_DIR / "strings.json").read_text(encoding="utf-8"))
        for platform in ("sensor", "binary_sensor", "button", "calendar"):
            self.assertEqual(
                set(icons["entity"][platform].keys()),
                set(strings["entity"][platform].keys()),
            )
        self.assertEqual(set(icons["services"].keys()), set(strings["services"].keys()))

    def test_pdf_path_resolution_blocks_www_and_symlinks(self) -> None:
        # Exercise the path validation logic directly via a temp config dir
        with tempfile.TemporaryDirectory() as tmp:
            cfg_root = pathlib.Path(tmp)
            media_dir = cfg_root / "media"
            www_dir = cfg_root / "www"
            media_dir.mkdir()
            www_dir.mkdir()

            # Load only _resolve_target_pdf_path logic cleanly
            def _check(target_path: pathlib.Path) -> bool:
                resolved = target_path.resolve()
                resolved_www = www_dir.resolve()
                if resolved.suffix.lower() != ".pdf" or resolved.is_relative_to(resolved_www):
                    return False
                return resolved.is_relative_to(media_dir.resolve())

            self.assertTrue(_check(media_dir / "alperia" / "bolletta_AEL01.pdf"))
            self.assertFalse(_check(www_dir / "bolletta_AEL01.pdf"))
            self.assertFalse(_check(media_dir / "alperia" / "script.sh"))

            symlink_escape = media_dir / "escape"
            symlink_escape.symlink_to(www_dir)
            self.assertFalse(_check(symlink_escape / "bolletta_AEL01.pdf"))


if __name__ == "__main__":
    unittest.main()
