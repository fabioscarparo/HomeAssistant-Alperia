"""Constants for the Alperia Home Assistant integration."""

from __future__ import annotations

from datetime import timedelta

DOMAIN = "alperia"
VERSION = "0.1.3"

API_BASE_URL = "https://alp-ml-portali-prod.skylabs.work"
PORTAL_URL = "https://customer.alperia.eu/casa"

# Frontend card serving
FRONTEND_URL_BASE = f"/{DOMAIN}_static"
FRONTEND_CARD_FILENAME = "alperia-card.js"
FRONTEND_ESTIMATE_CARD_FILENAME = "alperia-bill-estimate-card.js"
FRONTEND_CARD_URL = f"{FRONTEND_URL_BASE}/{FRONTEND_CARD_FILENAME}"

# Configuration keys
CONF_CUSTOMER_CODE = "customer_code"
CONF_SCAN_INTERVAL = "scan_interval"
CONF_INVOICE_LIMIT = "invoice_limit"
CONF_PARSE_DOCUMENTS = "parse_documents"

# Defaults
DEFAULT_SCAN_INTERVAL_HOURS = 6
MIN_SCAN_INTERVAL_HOURS = 1
MAX_SCAN_INTERVAL_HOURS = 24
DEFAULT_SCAN_INTERVAL = timedelta(hours=DEFAULT_SCAN_INTERVAL_HOURS)
RETRY_AFTER_ERROR_INTERVAL = timedelta(minutes=30)
DEFAULT_INVOICE_LIMIT = 24
DEFAULT_PARSE_DOCUMENTS = True

# Storage cache
STORAGE_VERSION = 1
STORAGE_KEY_PREFIX = f"{DOMAIN}_doc_cache"

# Supply types
SUPPLY_TYPE_POWER = "Power"
SUPPLY_TYPE_GAS = "Gas"

# Offer expiry warning threshold (days)
OFFER_EXPIRY_WARNING_DAYS = 60

# Known supply states (normalized lowercase)
SUPPLY_STATES = ["active", "under_processing", "ceased", "canceled"]

# Invoice status enum values
INVOICE_STATUSES = ["paid", "unpaid", "overdue"]

# Services
SERVICE_REFRESH = "refresh"
SERVICE_DOWNLOAD_INVOICE_PDF = "download_invoice_pdf"

# Platforms
PLATFORMS = ["sensor", "binary_sensor", "button", "calendar"]
