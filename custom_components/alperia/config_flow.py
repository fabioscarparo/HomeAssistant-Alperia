"""Config flow and options flow for the Alperia integration."""

from __future__ import annotations

import logging
from collections.abc import Mapping
from typing import Any

import voluptuous as vol
from homeassistant.config_entries import ConfigEntry, ConfigFlow, ConfigFlowResult, OptionsFlow
from homeassistant.const import CONF_PASSWORD, CONF_USERNAME
from homeassistant.core import callback
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.selector import (
    BooleanSelector,
    NumberSelector,
    NumberSelectorConfig,
    NumberSelectorMode,
    SelectOptionDict,
    SelectSelector,
    SelectSelectorConfig,
    SelectSelectorMode,
    TextSelector,
    TextSelectorConfig,
    TextSelectorType,
)

from .api import (
    AlperiaApiClient,
    AlperiaApiError,
    AlperiaAuthError,
    AlperiaConnectionError,
)
from .const import (
    CONF_CUSTOMER_CODE,
    CONF_INVOICE_LIMIT,
    CONF_PARSE_DOCUMENTS,
    CONF_SCAN_INTERVAL,
    DEFAULT_INVOICE_LIMIT,
    DEFAULT_PARSE_DOCUMENTS,
    DEFAULT_SCAN_INTERVAL_HOURS,
    DOMAIN,
    MAX_SCAN_INTERVAL_HOURS,
    MIN_SCAN_INTERVAL_HOURS,
)

_LOGGER = logging.getLogger(__name__)


def _credentials_schema(default_username: str = "") -> vol.Schema:
    """Return the credentials form schema."""
    return vol.Schema(
        {
            vol.Required(CONF_USERNAME, default=default_username): TextSelector(
                TextSelectorConfig(
                    type=TextSelectorType.EMAIL,
                    autocomplete="username",
                )
            ),
            vol.Required(CONF_PASSWORD): TextSelector(
                TextSelectorConfig(
                    type=TextSelectorType.PASSWORD,
                    autocomplete="current-password",
                )
            ),
        }
    )


class AlperiaConfigFlow(ConfigFlow, domain=DOMAIN):
    """Handle a config flow for Alperia."""

    VERSION = 1

    def __init__(self) -> None:
        """Initialize the config flow state."""
        self._username: str = ""
        self._password: str = ""
        self._customers: list[dict[str, Any]] = []
        self._reauth_entry: ConfigEntry | None = None

    @staticmethod
    @callback
    def async_get_options_flow(config_entry: ConfigEntry) -> OptionsFlow:
        """Return the options flow handler."""
        return AlperiaOptionsFlow()

    async def _async_validate_login(
        self, username: str, password: str
    ) -> tuple[list[dict[str, Any]], dict[str, str]]:
        """Validate credentials and return (customers, errors)."""
        errors: dict[str, str] = {}
        session = async_get_clientsession(self.hass)
        client = AlperiaApiClient(
            username=username,
            password=password,
            session=session,
            language=self.hass.config.language or "it-IT",
        )
        try:
            await client.async_login()
            user_info = await client.async_get_user_info()
        except AlperiaAuthError:
            errors["base"] = "invalid_auth"
            return [], errors
        except AlperiaConnectionError:
            errors["base"] = "cannot_connect"
            return [], errors
        except AlperiaApiError as err:
            _LOGGER.error("Alperia API error during config flow: %s", err)
            errors["base"] = "unknown"
            return [], errors
        except Exception:  # noqa: BLE001
            _LOGGER.exception("Unexpected error during Alperia config flow")
            errors["base"] = "unknown"
            return [], errors

        customers = user_info.get("customers") or []
        if not customers:
            # Fallback to authorizations list if customers array is empty
            auths = user_info.get("authorizations") or []
            customers = [
                {"customerCode": a.get("customerCode"), "segment": "RESIDENT"}
                for a in auths
                if isinstance(a, dict) and a.get("customerCode")
            ]

        if not customers:
            errors["base"] = "no_customers"
            return [], errors

        return customers, errors

    async def async_step_user(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Handle the initial credentials step."""
        errors: dict[str, str] = {}

        if user_input is not None:
            username = user_input[CONF_USERNAME].strip()
            password = user_input[CONF_PASSWORD]
            customers, errors = await self._async_validate_login(username, password)
            if not errors:
                self._username = username
                self._password = password
                self._customers = customers
                if len(customers) == 1:
                    return await self._async_create_for_customer(customers[0])
                return await self.async_step_select_customer()

        return self.async_show_form(
            step_id="user",
            data_schema=_credentials_schema(
                user_input.get(CONF_USERNAME, "") if user_input else ""
            ),
            errors=errors,
        )

    async def async_step_select_customer(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Let the user choose a customer code when multiple are linked to the account."""
        if user_input is not None:
            chosen_code = str(user_input[CONF_CUSTOMER_CODE])
            chosen = next(
                (c for c in self._customers if str(c.get("customerCode")) == chosen_code),
                self._customers[0],
            )
            return await self._async_create_for_customer(chosen)

        options = [
            SelectOptionDict(
                value=str(c.get("customerCode")),
                label=f"{c.get('customerCode')} ({c.get('segment') or c.get('customerType') or 'Cliente'})",
            )
            for c in self._customers
            if c.get("customerCode")
        ]
        schema = vol.Schema(
            {
                vol.Required(CONF_CUSTOMER_CODE): SelectSelector(
                    SelectSelectorConfig(options=options, mode=SelectSelectorMode.DROPDOWN)
                )
            }
        )
        return self.async_show_form(step_id="select_customer", data_schema=schema)

    async def _async_create_for_customer(self, customer: dict[str, Any]) -> ConfigFlowResult:
        """Create the config entry for a selected Alperia customer."""
        customer_code = str(customer["customerCode"])
        await self.async_set_unique_id(customer_code)
        self._abort_if_unique_id_configured()

        return self.async_create_entry(
            title=f"Alperia ({customer_code})",
            data={
                CONF_USERNAME: self._username,
                CONF_PASSWORD: self._password,
                CONF_CUSTOMER_CODE: customer_code,
            },
            options={
                CONF_SCAN_INTERVAL: DEFAULT_SCAN_INTERVAL_HOURS,
                CONF_INVOICE_LIMIT: DEFAULT_INVOICE_LIMIT,
                CONF_PARSE_DOCUMENTS: DEFAULT_PARSE_DOCUMENTS,
            },
        )

    async def async_step_reauth(
        self, entry_data: Mapping[str, Any]
    ) -> ConfigFlowResult:
        """Handle re-authentication when credentials expire or change."""
        self._reauth_entry = self.hass.config_entries.async_get_entry(
            self.context["entry_id"]
        )
        return await self.async_step_reauth_confirm()

    async def async_step_reauth_confirm(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Confirm new credentials for an existing entry."""
        errors: dict[str, str] = {}
        existing_username = (
            self._reauth_entry.data.get(CONF_USERNAME, "")
            if self._reauth_entry
            else ""
        )

        if user_input is not None:
            username = user_input[CONF_USERNAME].strip()
            password = user_input[CONF_PASSWORD]
            _, errors = await self._async_validate_login(username, password)
            if not errors and self._reauth_entry:
                return self.async_update_reload_and_abort(
                    self._reauth_entry,
                    data_updates={
                        CONF_USERNAME: username,
                        CONF_PASSWORD: password,
                    },
                )

        return self.async_show_form(
            step_id="reauth_confirm",
            data_schema=_credentials_schema(
                user_input.get(CONF_USERNAME, existing_username)
                if user_input
                else existing_username
            ),
            errors=errors,
        )


class AlperiaOptionsFlow(OptionsFlow):
    """Handle options for the Alperia integration."""

    async def async_step_init(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Manage Alperia polling and document parsing options."""
        if user_input is not None:
            return self.async_create_entry(
                title="",
                data={
                    CONF_SCAN_INTERVAL: int(user_input[CONF_SCAN_INTERVAL]),
                    CONF_INVOICE_LIMIT: int(user_input[CONF_INVOICE_LIMIT]),
                    CONF_PARSE_DOCUMENTS: bool(user_input[CONF_PARSE_DOCUMENTS]),
                },
            )

        current_scan = self.config_entry.options.get(
            CONF_SCAN_INTERVAL, DEFAULT_SCAN_INTERVAL_HOURS
        )
        current_limit = self.config_entry.options.get(
            CONF_INVOICE_LIMIT, DEFAULT_INVOICE_LIMIT
        )
        current_parse = self.config_entry.options.get(
            CONF_PARSE_DOCUMENTS, DEFAULT_PARSE_DOCUMENTS
        )

        schema = vol.Schema(
            {
                vol.Required(CONF_SCAN_INTERVAL, default=current_scan): NumberSelector(
                    NumberSelectorConfig(
                        min=MIN_SCAN_INTERVAL_HOURS,
                        max=MAX_SCAN_INTERVAL_HOURS,
                        step=1,
                        unit_of_measurement="h",
                        mode=NumberSelectorMode.BOX,
                    )
                ),
                vol.Required(CONF_INVOICE_LIMIT, default=current_limit): NumberSelector(
                    NumberSelectorConfig(
                        min=6,
                        max=36,
                        step=1,
                        mode=NumberSelectorMode.BOX,
                    )
                ),
                vol.Required(CONF_PARSE_DOCUMENTS, default=current_parse): BooleanSelector(),
            }
        )
        return self.async_show_form(step_id="init", data_schema=schema)
