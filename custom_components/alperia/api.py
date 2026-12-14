"""Async REST API client for the Alperia Customer Portal."""

from __future__ import annotations

import asyncio
import base64
import logging
import time
from dataclasses import dataclass
from typing import Any
from urllib.parse import quote

import aiohttp

from .const import API_BASE_URL

_LOGGER = logging.getLogger(__name__)

_DEFAULT_TIMEOUT = aiohttp.ClientTimeout(total=30)
_TOKEN_REFRESH_MARGIN_SECONDS = 120


class AlperiaApiError(Exception):
    """Base exception for Alperia API errors."""

    def __init__(self, message: str, status: int | None = None) -> None:
        super().__init__(message)
        self.status = status


class AlperiaAuthError(AlperiaApiError):
    """Authentication or credential error."""


class AlperiaConnectionError(AlperiaApiError):
    """Network or transport error."""


class AlperiaNotFoundError(AlperiaApiError):
    """Resource not found (HTTP 404)."""


@dataclass
class TokenState:
    """In-memory OAuth token state."""

    access_token: str
    refresh_token: str
    expires_at: float

    @property
    def is_expired(self) -> bool:
        """Return True if the access token is expired or about to expire."""
        return time.monotonic() >= (self.expires_at - _TOKEN_REFRESH_MARGIN_SECONDS)


def _extract_error_message(payload: Any, status: int) -> tuple[str, bool]:
    """Extract error message and whether it indicates an auth failure."""
    is_auth_error = status == 401
    if isinstance(payload, dict):
        err = payload.get("errorMessage")
        if isinstance(err, dict):
            errors = err.get("errors")
            if isinstance(errors, dict):
                active_keys = [k for k, v in errors.items() if v]
                if "userNotFound" in active_keys or "invalidCredentials" in active_keys:
                    is_auth_error = True
                if active_keys:
                    return ", ".join(active_keys), is_auth_error
            msg = err.get("message")
            if isinstance(msg, str) and msg:
                return msg, is_auth_error
        elif isinstance(err, str) and err:
            if "userNotFound" in err or "unauthorized" in err.lower() or "password" in err.lower():
                is_auth_error = True
            return err, is_auth_error
    return f"Request failed with status {status}", is_auth_error


class AlperiaApiClient:
    """Async client for Alperia's Private Area REST API."""

    def __init__(
        self,
        username: str,
        password: str,
        session: aiohttp.ClientSession,
        *,
        base_url: str = API_BASE_URL,
        language: str = "it-IT",
    ) -> None:
        """Initialize the API client."""
        self._username = username
        self._password = password
        self._session = session
        self._base_url = base_url.rstrip("/")
        self._language = language
        self._token: TokenState | None = None
        self._auth_lock = asyncio.Lock()

    def _base_headers(self, *, auth_token: str | None = None) -> dict[str, str]:
        """Build default HTTP headers matching the portal frontend."""
        headers = {
            "Accept": "application/json",
            "Accept-Language": f"{self._language},it;q=0.9,en;q=0.8",
            "Origin": "https://customer.alperia.eu",
        }
        if auth_token:
            headers["Authorization"] = f"Bearer {auth_token}"
        return headers

    def _store_token_payload(self, data: dict[str, Any]) -> TokenState:
        """Store tokens returned by login or refresh endpoints."""
        access_token = data.get("accessToken")
        if not access_token:
            raise AlperiaAuthError("Missing accessToken in authentication response")
        refresh_token = data.get("refreshToken") or (
            self._token.refresh_token if self._token else ""
        )
        expires_in = float(data.get("expiresIn") or 3600)
        self._token = TokenState(
            access_token=access_token,
            refresh_token=refresh_token,
            expires_at=time.monotonic() + expires_in,
        )
        return self._token

    async def async_login(self) -> TokenState:
        """Authenticate with username and password."""
        url = f"{self._base_url}/api/privatearea/oauth/login"
        payload = {"Username": self._username, "Password": self._password}
        try:
            async with self._session.post(
                url,
                json=payload,
                headers=self._base_headers(),
                timeout=_DEFAULT_TIMEOUT,
            ) as resp:
                data = await resp.json(content_type=None) if resp.content_length != 0 else None
                if not resp.ok:
                    msg, is_auth = _extract_error_message(data, resp.status)
                    if is_auth or resp.status in (400, 401, 403):
                        raise AlperiaAuthError(msg, status=resp.status)
                    raise AlperiaApiError(msg, status=resp.status)
                if not isinstance(data, dict):
                    raise AlperiaAuthError("Unexpected login response format", status=resp.status)
                return self._store_token_payload(data)
        except (aiohttp.ClientError, TimeoutError) as err:
            raise AlperiaConnectionError(f"Connection error during login: {err}") from err

    async def _async_refresh_token(self) -> TokenState:
        """Refresh the access token using the current refresh token."""
        if not self._token or not self._token.refresh_token:
            return await self.async_login()

        url = f"{self._base_url}/api/privatearea/oauth/refresh"
        payload = {"refreshToken": self._token.refresh_token}
        try:
            async with self._session.post(
                url,
                json=payload,
                headers=self._base_headers(),
                timeout=_DEFAULT_TIMEOUT,
            ) as resp:
                if resp.ok:
                    data = await resp.json(content_type=None)
                    if isinstance(data, dict) and data.get("accessToken"):
                        return self._store_token_payload(data)
                _LOGGER.debug(
                    "Alperia token refresh failed with status %s; falling back to credential login",
                    resp.status,
                )
        except (aiohttp.ClientError, TimeoutError) as err:
            _LOGGER.debug("Alperia token refresh transport error: %s", err)
            raise AlperiaConnectionError(f"Connection error during token refresh: {err}") from err

        return await self.async_login()

    async def _async_ensure_token(self, *, force_refresh: bool = False) -> str:
        """Ensure a valid access token is available."""
        async with self._auth_lock:
            if self._token is None:
                token = await self.async_login()
                return token.access_token
            if force_refresh or self._token.is_expired:
                token = await self._async_refresh_token()
                return token.access_token
            return self._token.access_token

    async def _async_request(
        self,
        method: str,
        path: str,
        *,
        json_body: dict[str, Any] | None = None,
        params: dict[str, Any] | None = None,
        retry_on_401: bool = True,
    ) -> Any:
        """Perform an authenticated JSON API request with automatic 401 token refresh."""
        token = await self._async_ensure_token()
        url = f"{self._base_url}{path}"

        try:
            async with self._session.request(
                method,
                url,
                json=json_body,
                params=params,
                headers=self._base_headers(auth_token=token),
                timeout=_DEFAULT_TIMEOUT,
            ) as resp:
                if resp.status == 401 and retry_on_401:
                    _LOGGER.debug("Received 401 on %s %s; refreshing token", method, path)
                    await self._async_ensure_token(force_refresh=True)
                    return await self._async_request(
                        method,
                        path,
                        json_body=json_body,
                        params=params,
                        retry_on_401=False,
                    )

                if resp.status == 204:
                    return None

                raw_text = await resp.text()
                data: Any = None
                if raw_text:
                    try:
                        data = await resp.json(content_type=None)
                    except Exception:
                        data = raw_text

                if resp.status == 404:
                    msg, _ = _extract_error_message(data, resp.status)
                    raise AlperiaNotFoundError(msg, status=404)

                if resp.status == 401:
                    msg, _ = _extract_error_message(data, resp.status)
                    raise AlperiaAuthError(msg, status=401)

                if not resp.ok:
                    msg, is_auth = _extract_error_message(data, resp.status)
                    if is_auth:
                        raise AlperiaAuthError(msg, status=resp.status)
                    raise AlperiaApiError(msg, status=resp.status)

                return data
        except (aiohttp.ClientError, TimeoutError) as err:
            raise AlperiaConnectionError(f"Connection error calling {path}: {err}") from err

    # --- Account & Supplies ---

    async def async_get_user_info(self) -> dict[str, Any]:
        """Fetch authenticated user profile and associated customers."""
        data = await self._async_request("GET", "/api/privatearea/user/info")
        if not isinstance(data, dict):
            raise AlperiaApiError("Unexpected user/info response format")
        return data

    async def async_get_supplies(self, customer_code: str) -> list[dict[str, Any]]:
        """Fetch all supplies associated with a customer code."""
        code = quote(str(customer_code), safe="")
        data = await self._async_request(
            "GET", f"/api/privatearea/servicemanagement/supplies/{code}/search"
        )
        if data is None:
            return []
        if not isinstance(data, list):
            raise AlperiaApiError("Unexpected supplies search response format")
        return data

    async def async_get_supply_detail(
        self, customer_code: str, supply_code: str
    ) -> dict[str, Any] | None:
        """Fetch full details for a single supply."""
        c_code = quote(str(customer_code), safe="")
        s_code = quote(str(supply_code), safe="")
        try:
            data = await self._async_request(
                "GET", f"/api/privatearea/servicemanagement/supplies/{c_code}/{s_code}"
            )
        except AlperiaNotFoundError:
            return None
        return data if isinstance(data, dict) else None

    # --- Invoices ---

    async def async_search_invoices(
        self,
        customer_code: str,
        *,
        page_index: int = 1,
        page_size: int = 24,
        service_type: str | None = None,
        sort_field: str = "endDate",
    ) -> list[dict[str, Any]]:
        """Search invoices for a customer."""
        filters: list[dict[str, Any]] = [
            {
                "name": "customer.customerCode",
                "operator": "Equal",
                "valueKind": "String",
                "value": str(customer_code),
                "values": [],
            }
        ]
        if service_type:
            filters.append(
                {
                    "name": "serviceType",
                    "operator": "Equal",
                    "valueKind": "String",
                    "value": service_type,
                    "values": [],
                }
            )
        body = {
            "pageIndex": page_index,
            "pageSize": page_size,
            "filters": filters,
            "sorts": [{"name": sort_field, "direction": "Descending"}],
        }
        data = await self._async_request("POST", "/api/privatearea/invoice/search", json_body=body)
        if data is None:
            return []
        if not isinstance(data, list):
            raise AlperiaApiError("Unexpected invoice/search response format")
        return data

    async def async_get_all_invoices(
        self,
        customer_code: str,
        *,
        limit: int = 24,
        service_type: str | None = None,
    ) -> list[dict[str, Any]]:
        """Fetch up to `limit` most recent invoices with automatic pagination."""
        results: list[dict[str, Any]] = []
        page_size = min(max(limit, 1), 50)
        page_index = 1

        while len(results) < limit:
            page = await self.async_search_invoices(
                customer_code,
                page_index=page_index,
                page_size=page_size,
                service_type=service_type,
            )
            if not page:
                break
            results.extend(page)
            total_count = page[0].get("totalCount")
            if total_count is not None and len(results) >= int(total_count):
                break
            if len(page) < page_size:
                break
            page_index += 1

        return results[:limit]

    async def async_download_invoice_detail_xlsx(
        self, customer_code: str, document_number: str, document_date: str
    ) -> tuple[str, bytes]:
        """Download the detailed XLSX breakdown for a single invoice."""
        c_code = quote(str(customer_code), safe="")
        data = await self._async_request(
            "POST",
            f"/api/privatearea/invoice/download/{c_code}/detail",
            json_body={
                "documentNumber": document_number,
                "documentDate": document_date,
            },
        )
        if not isinstance(data, dict) or not data.get("buffer"):
            raise AlperiaApiError("Invalid invoice detail download response")
        filename = str(data.get("name") or f"{document_number}.xlsx")
        return filename, base64.b64decode(data["buffer"])

    async def async_download_file(self, file_id: str) -> tuple[str, bytes]:
        """Download a file (e.g. invoice PDF) by its file UUID."""
        fid = quote(str(file_id), safe="")
        data = await self._async_request("GET", f"/api/privatearea/file/download/{fid}")
        if not isinstance(data, dict) or not data.get("buffer"):
            raise AlperiaApiError("Invalid file download response")
        filename = str(data.get("name") or f"{file_id}.pdf")
        return filename, base64.b64decode(data["buffer"])

    # --- Notifications ---

    async def async_get_notifications(
        self, *, page: int = 1, page_size: int = 20
    ) -> dict[str, Any]:
        """Fetch account notifications and unread counter."""
        data = await self._async_request(
            "GET",
            "/api/privatearea/notification/list",
            params={"page": page, "pageSize": page_size},
        )
        if not isinstance(data, dict):
            return {"notifications": [], "total_count": 0, "unread_count": 0}
        return data

    # --- Optional / Graceful Endpoints ---

    async def async_get_service_requests(self, customer_code: str) -> list[dict[str, Any]]:
        """Fetch open service requests / pratiche if available for this customer."""
        body = {
            "pageIndex": 1,
            "pageSize": 20,
            "filters": [
                {
                    "name": "customer.customerCode",
                    "operator": "Equal",
                    "valueKind": "String",
                    "value": str(customer_code),
                    "values": [],
                }
            ],
            "sorts": [],
        }
        try:
            data = await self._async_request(
                "POST",
                "/api/privatearea/servicemanagement/requests/search",
                json_body=body,
            )
        except (AlperiaNotFoundError, AlperiaApiError) as err:
            _LOGGER.debug("Service requests endpoint unavailable: %s", err)
            return []
        if isinstance(data, dict):
            reqs = data.get("requests")
            return reqs if isinstance(reqs, list) else []
        if isinstance(data, list):
            return data
        return []
