"""Calendar platform for Alperia: bill due dates and tariff expiry reminders."""

from __future__ import annotations

from datetime import date, datetime, timedelta

from homeassistant.components.calendar import CalendarEntity, CalendarEvent
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.util import dt as dt_util

from . import AlperiaConfigEntry
from .coordinator import AlperiaDataUpdateCoordinator
from .entity import AlperiaSupplyEntity, async_setup_supply_entities


def _parse_date(iso_str: str | None) -> date | None:
    if not iso_str:
        return None
    try:
        return date.fromisoformat(str(iso_str)[:10])
    except ValueError:
        return None


class AlperiaCalendarEntity(AlperiaSupplyEntity, CalendarEntity):
    """Calendar exposing bill due dates and tariff condition expiry for a supply."""

    def __init__(
        self,
        coordinator: AlperiaDataUpdateCoordinator,
        supply_code: str,
    ) -> None:
        """Initialize the calendar entity."""
        super().__init__(coordinator, supply_code, "calendar")

    def _build_events(self) -> list[CalendarEvent]:
        sup = self.supply
        if sup is None:
            return []

        lang = (self.hass.config.language or "en").lower()
        is_it = lang.startswith("it")
        is_de = lang.startswith("de")

        events: list[CalendarEvent] = []
        seen: set[tuple[str, date]] = set()

        # Upcoming / unpaid bill due dates (and latest upcoming SDD debit date)
        for inv in sup.invoices:
            due = _parse_date(inv.get("due_date"))
            if due is None:
                continue
            # Include all unpaid bills, plus any bill with a future due/SDD date
            today = dt_util.now().date()
            if inv.get("is_paid") and due < today:
                continue
            doc_num = str(inv.get("document_number") or inv.get("invoice_code") or "")
            key = (f"bill_{doc_num}", due)
            if key in seen:
                continue
            seen.add(key)

            amount = inv.get("amount")
            amount_txt = f"{float(amount):.2f} €" if amount is not None else ""
            is_sdd = bool(inv.get("sdd"))

            if is_it:
                summary = (
                    f"Addebito SDD Alperia {amount_txt}".strip()
                    if is_sdd
                    else f"Scadenza bolletta Alperia {amount_txt}".strip()
                )
                desc = f"Bolletta {doc_num} ({inv.get('period_start') or ''} - {inv.get('period_end') or ''})"
            elif is_de:
                summary = (
                    f"Alperia SEPA-Lastschrift {amount_txt}".strip()
                    if is_sdd
                    else f"Alperia Rechnung fällig {amount_txt}".strip()
                )
                desc = f"Rechnung {doc_num} ({inv.get('period_start') or ''} - {inv.get('period_end') or ''})"
            else:
                summary = (
                    f"Alperia SDD debit {amount_txt}".strip()
                    if is_sdd
                    else f"Alperia bill due {amount_txt}".strip()
                )
                desc = f"Bill {doc_num} ({inv.get('period_start') or ''} - {inv.get('period_end') or ''})"

            events.append(
                CalendarEvent(
                    start=due,
                    end=due + timedelta(days=1),
                    summary=summary,
                    description=desc.strip(),
                )
            )

        # Economic conditions expiry date
        if sup.offer_expiry_date is not None:
            exp = sup.offer_expiry_date
            offer = sup.offer_name or "Alperia"
            if is_it:
                summary = f"Scadenza condizioni economiche {offer}"
                desc = f"Scadenza delle condizioni economiche dell'offerta {offer} (POD {sup.pod})"
            elif is_de:
                summary = f"Ablauf Preiskonditionen {offer}"
                desc = f"Ablauf der Preiskonditionen für {offer} (POD {sup.pod})"
            else:
                summary = f"Tariff conditions expiry: {offer}"
                desc = f"Economic conditions expiry for {offer} (POD {sup.pod})"

            events.append(
                CalendarEvent(
                    start=exp,
                    end=exp + timedelta(days=1),
                    summary=summary,
                    description=desc,
                )
            )

        events.sort(key=lambda ev: (ev.start, ev.end, ev.summary))
        return events

    @property
    def event(self) -> CalendarEvent | None:
        """Return the next upcoming event."""
        today = dt_util.now().date()
        for ev in self._build_events():
            if isinstance(ev.end, date) and ev.end > today:
                return ev
        return None

    async def async_get_events(
        self,
        hass: HomeAssistant,
        start_date: datetime,
        end_date: datetime,
    ) -> list[CalendarEvent]:
        """Return calendar events within the requested date range."""
        req_start = dt_util.as_local(start_date).date()
        req_end = dt_util.as_local(end_date).date()
        return [
            ev
            for ev in self._build_events()
            if isinstance(ev.start, date)
            and isinstance(ev.end, date)
            and ev.start <= req_end
            and ev.end > req_start
        ]


async def async_setup_entry(
    hass: HomeAssistant,
    entry: AlperiaConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """Set up Alperia calendar entities from a config entry."""
    coordinator = entry.runtime_data
    async_setup_supply_entities(
        entry,
        async_add_entities,
        lambda supply: [AlperiaCalendarEntity(coordinator, supply.supply_code)],
    )
