/**
 * Alperia Bill Estimate Card for Home Assistant (custom:alperia-bill-estimate-card)
 *
 * Estimates the current monthly electricity bill (accrued to date and projected
 * end-of-month) using real ARERA tariff parameters automatically extracted from
 * the latest parsed Alperia invoice Excel/PDF and a live monthly kWh sensor.
 *
 * Built strictly on Home Assistant's design system tokens (light & dark themes,
 * Energy Dashboard CIE LAB shades, native <ha-form> editor, native <dialog>).
 */
(() => {
const VERSION = "0.1.3";
const CARD_TAG = "alperia-bill-estimate-card";
const EDITOR_TAG = "alperia-bill-estimate-card-editor";
const INTEGRATION_DOMAIN = "alperia";
const URL_SETUP = "/config/integrations/dashboard/add?domain=alperia";
const URL_INTEGRATION = "/config/integrations/integration/alperia";

const SHEETS = [
  { id: "scontrino", icon: "mdi:receipt-text-outline", key: "sheet_receipt" },
  { id: "simulatore", icon: "mdi:tune-variant", key: "sheet_simulator" },
  { id: "tariffe", icon: "mdi:tag-multiple-outline", key: "sheet_tariffs" },
];

const KNOWN_KEYS = [
  "last_invoice_amount",
  "average_monthly_bill",
  "energy_unit_price",
  "variable_kwh_cost",
  "effective_kwh_cost",
  "fixed_monthly_cost",
  "canone_tv",
  "last_billed_consumption",
  "committed_power",
  "offer_name",
  "supply_status",
];

// ---------------------------------------------------------------------------
// Localized UI strings (IT / EN / DE)
// ---------------------------------------------------------------------------
const STRINGS = {
  it: {
    card_name: "Alperia · Stima bolletta",
    card_description: "Stima live della prossima bolletta elettrica Alperia (maturata e proiezione fine mese) con scomposizione ARERA e simulatore kWh.",
    default_title: "Stima bolletta",
    setup_title: "Configura Stima bolletta Alperia",
    setup_hint: "Configura l'integrazione Alperia o seleziona una fornitura nell'editor.",
    setup_action: "Configura",
    ask_admin: "Chiedi a un amministratore di configurare l'integrazione.",
    no_tariffs_title: "Tariffe non ancora disponibili",
    no_tariffs_text: "Attiva l'analisi PDF/Excel nelle opzioni di Alperia per leggere automaticamente i costi unitari dalla tua bolletta.",
    no_sensor_banner: "Collega un sensore kWh mensile nell'editor per il calcolo live: stima attuale basata sul tuo storico.",
    sensor_unavailable_banner: "Il sensore kWh selezionato non è disponibile: stima temporanea basata sullo storico.",
    early_month_hint: "Inizio mese: proiezione stimata sullo storico finché non trascorrono almeno 12 ore di consumi.",
    view_projected: "Proiezione",
    view_accrued: "Maturata",
    day_of_month: "Giorno {day}/{total}",
    ring_of_days: "di {total}",
    month_progress_label: "Giorno {day} di {total} ({pct}%), {rate}",
    estimated_kwh_sub: "~{kwh} kWh stimati",
    accrued_kwh_sub: "{kwh} kWh finora",
    history_kwh_sub: "{kwh} kWh da storico",
    daily_pace: "{rate} kWh/g",
    month_progress: "Avanzamento mese",
    per_kwh_short: "€/kWh",
    vs_avg: "vs media",
    vs_last: "vs ultima",
    vs_last_month: "vs ultima, al mese",
    seg_usage: "Consumi",
    seg_fixed: "Fissa",
    seg_power: "Potenza",
    seg_taxes: "Imposte",
    seg_tv: "Canone TV",
    tile_usage: "Quota consumi",
    tile_fixed_power: "Fissa + Potenza",
    tile_taxes: "Accise e IVA",
    tile_tv: "Canone TV",
    tile_avg_compare: "Media 12 mesi",
    tile_last_bill: "Ultima bolletta",
    tile_fixed_sub: "fissi mese",
    tile_vat_sub: "IVA {vat}%",
    tile_tv_months: "Gen-Ott",
    tile_tv_exempt: "Non previsto",
    sheet_receipt: "Scontrino",
    sheet_simulator: "Simulatore",
    sheet_tariffs: "Tariffe",
    group_receipt_compare: "Scontrino stimato ARERA",
    group_receipt_metrics: "Indicatori sintetici",
    col_item: "Voce",
    col_accrued: "Maturata",
    col_projected: "Proiezione",
    row_energy_raw: "Materia energia",
    row_losses: "Perdite di rete ({pct}%)",
    row_dispatch: "Dispacciamento e altri",
    row_grid_var: "Rete e oneri variabili",
    row_quota_consumi: "Quota consumi",
    row_quota_fissa: "Quota fissa",
    row_quota_potenza: "Quota potenza ({kw} kW)",
    row_excise: "Accise",
    row_vat: "IVA ({vat}%)",
    row_totale_bolletta: "Totale bolletta",
    row_canone_tv: "Canone TV",
    row_totale_pagare: "Totale da pagare",
    row_avg_kwh_cost: "Costo medio finito (escl. TV)",
    row_kwh_used: "Consumo considerato",
    row_delta_avg: "Scostamento vs media 12 mesi",
    row_delta_last: "Scostamento vs ultima bolletta",
    row_delta_last_month: "Scostamento vs ultima bolletta, al mese",
    sim_title: "Simula consumo mensile",
    sim_kwh_label: "Consumo mensile simulato",
    sim_month_label: "Mese di riferimento",
    sim_include_tv: "Include canone TV (Gen-Ott)",
    sim_no_tv_month: "Nov-Dic: nessun canone TV",
    sim_reset: "Usa consumo reale",
    sim_summary_sub: "{kwh} kWh · {cost} €/kWh (escl. TV)",
    tariff_source_ok: "Tariffe lette dall'ultima bolletta",
    tariff_source_partial: "Tariffe parziali (solo Scontrino PDF)",
    tariff_source_fallback: "Tariffe stimate (attiva analisi PDF/Excel)",
    tariff_verified: "Verifica su ultima bolletta ({kwh} kWh): stima {est} vs reale {real} (scarto {delta})",
    tariff_ref_bill: "Bolletta di riferimento: {doc}",
    group_tariff_var: "Voci variabili (€/kWh)",
    group_tariff_fixed: "Voci fisse mensili",
    group_tariff_tax: "Imposte e canone",
    tariff_energy: "Prezzo energia",
    tariff_losses: "Perdite di rete",
    tariff_dispatch: "Dispacciamento / capacità",
    tariff_grid_var: "Rete e oneri di sistema",
    tariff_var_total: "Totale variabile (pre-imposte)",
    tariff_fixed_sale: "Quota fissa vendita",
    tariff_fixed_grid: "Quota fissa rete e oneri",
    tariff_power: "Quota potenza ({kw} kW)",
    tariff_excise: "Accisa energia",
    tariff_excise_exempt: "Esenzione residente <= 3 kW attiva (150 kWh)",
    tariff_excise_full: "Applicata su tutti i kWh",
    tariff_vat: "Aliquota IVA",
    tariff_tv: "Canone TV (Gen-Ott)",
    tariff_tv_off: "Non addebitato su questa fornitura",
    close: "Chiudi",
    unavailable: "Non disponibile",
    offline_title: "Dati Alperia non disponibili",
    offline_text: "L'integrazione non risponde: la stima in euro torna appena arrivano i dati.",
    waiting_title: "In attesa dei dati Alperia",
    waiting_text: "La stima in euro compare dopo il primo aggiornamento dell'integrazione.",
    waiting_short: "In attesa di dati",
    open_integration: "Apri integrazione",
    offline_kwh_sub: "Consumo del mese finora",
    editor_device: "Fornitura Alperia",
    editor_energy_entity: "Sensore kWh del mese corrente (es. Misuratore di consumo mensile)",
    editor_title: "Nome personalizzato (opzionale)",
    editor_subtitle: "Sottotitolo personalizzato (opzionale)",
    editor_icon: "Icona",
    editor_color: "Colore accento",
    editor_default_view: "Vista predefinita",
    editor_canone_tv: "Canone TV",
    editor_tv_auto: "Automatico (dalla bolletta)",
    editor_tv_always: "Includi (Gen-Ott)",
    editor_tv_never: "Escludi sempre",
    editor_compact: "Modalità compatta",
  },
  en: {
    card_name: "Alperia · Bill Estimate",
    card_description: "Live Alperia electricity bill estimator (accrued and end-of-month projection) with ARERA breakdown and kWh simulator.",
    default_title: "Bill estimate",
    setup_title: "Configure Alperia Bill Estimate",
    setup_hint: "Set up the Alperia integration or select a supply device in the card editor.",
    setup_action: "Set up",
    ask_admin: "Ask an administrator to configure the integration.",
    no_tariffs_title: "Tariff data not available yet",
    no_tariffs_text: "Enable invoice PDF/Excel parsing in Alperia integration options to read your exact unit rates automatically.",
    no_sensor_banner: "Link a monthly kWh sensor in the card editor for live tracking: currently estimating from your bill history.",
    sensor_unavailable_banner: "Selected kWh sensor is unavailable: showing temporary estimate from your bill history.",
    early_month_hint: "Start of month: projection uses your historical average until at least 12 hours of usage are recorded.",
    view_projected: "Projected",
    view_accrued: "Accrued",
    day_of_month: "Day {day}/{total}",
    ring_of_days: "of {total}",
    month_progress_label: "Day {day} of {total} ({pct}%), {rate}",
    estimated_kwh_sub: "~{kwh} kWh projected",
    accrued_kwh_sub: "{kwh} kWh so far",
    history_kwh_sub: "{kwh} kWh from history",
    daily_pace: "{rate} kWh/d",
    month_progress: "Month progress",
    per_kwh_short: "€/kWh",
    vs_avg: "vs avg",
    vs_last: "vs last",
    vs_last_month: "vs last, per month",
    seg_usage: "Usage",
    seg_fixed: "Fixed",
    seg_power: "Power",
    seg_taxes: "Taxes",
    seg_tv: "TV fee",
    tile_usage: "Usage charge",
    tile_fixed_power: "Fixed + Power",
    tile_taxes: "Excise & VAT",
    tile_tv: "TV license fee",
    tile_avg_compare: "12-month average",
    tile_last_bill: "Last bill",
    tile_fixed_sub: "monthly fixed",
    tile_vat_sub: "VAT {vat}%",
    tile_tv_months: "Jan-Oct",
    tile_tv_exempt: "Not billed",
    sheet_receipt: "Breakdown",
    sheet_simulator: "Simulator",
    sheet_tariffs: "Tariffs",
    group_receipt_compare: "Estimated ARERA breakdown",
    group_receipt_metrics: "Key metrics",
    col_item: "Item",
    col_accrued: "Accrued",
    col_projected: "Projected",
    row_energy_raw: "Raw energy",
    row_losses: "Grid losses ({pct}%)",
    row_dispatch: "Dispatch & capacity",
    row_grid_var: "Grid & system variable",
    row_quota_consumi: "Usage charge",
    row_quota_fissa: "Fixed charge",
    row_quota_potenza: "Power charge ({kw} kW)",
    row_excise: "Excise tax",
    row_vat: "VAT ({vat}%)",
    row_totale_bolletta: "Bill subtotal",
    row_canone_tv: "TV license fee",
    row_totale_pagare: "Total due",
    row_avg_kwh_cost: "Effective cost (excl. TV)",
    row_kwh_used: "Energy used",
    row_delta_avg: "Delta vs 12-month avg",
    row_delta_last: "Delta vs last bill",
    row_delta_last_month: "Delta vs last bill, per month",
    sim_title: "Simulate monthly usage",
    sim_kwh_label: "Simulated monthly usage",
    sim_month_label: "Reference month",
    sim_include_tv: "Includes TV fee (Jan-Oct)",
    sim_no_tv_month: "Nov-Dec: no TV fee",
    sim_reset: "Use actual usage",
    sim_summary_sub: "{kwh} kWh · {cost} €/kWh (excl. TV)",
    tariff_source_ok: "Rates read from latest invoice",
    tariff_source_partial: "Partial rates (PDF summary only)",
    tariff_source_fallback: "Fallback rates (enable PDF/Excel parsing)",
    tariff_verified: "Checked on last bill ({kwh} kWh): est. {est} vs actual {real} (diff {delta})",
    tariff_ref_bill: "Reference invoice: {doc}",
    group_tariff_var: "Variable rates (€/kWh)",
    group_tariff_fixed: "Monthly fixed rates",
    group_tariff_tax: "Taxes & TV fee",
    tariff_energy: "Energy unit price",
    tariff_losses: "Grid losses",
    tariff_dispatch: "Dispatch / capacity",
    tariff_grid_var: "Grid & system charges",
    tariff_var_total: "Total variable (pre-tax)",
    tariff_fixed_sale: "Energy sales fixed fee",
    tariff_fixed_grid: "Grid & system fixed fee",
    tariff_power: "Power fee ({kw} kW)",
    tariff_excise: "Electricity excise",
    tariff_excise_exempt: "Resident <= 3 kW exemption active (150 kWh)",
    tariff_excise_full: "Applied to all kWh",
    tariff_vat: "VAT rate",
    tariff_tv: "TV license fee (Jan-Oct)",
    tariff_tv_off: "Not charged on this supply",
    close: "Close",
    unavailable: "Unavailable",
    offline_title: "Alperia data unavailable",
    offline_text: "The integration is not responding: the euro estimate returns as soon as data arrives.",
    waiting_title: "Waiting for Alperia data",
    waiting_text: "The euro estimate appears after the integration's first update.",
    waiting_short: "Waiting for data",
    open_integration: "Open integration",
    offline_kwh_sub: "Usage this month so far",
    editor_device: "Alperia Supply",
    editor_energy_entity: "Current-month kWh sensor (e.g. Monthly Utility Meter)",
    editor_title: "Custom name (optional)",
    editor_subtitle: "Custom subtitle (optional)",
    editor_icon: "Icon",
    editor_color: "Accent color",
    editor_default_view: "Default view",
    editor_canone_tv: "TV license fee",
    editor_tv_auto: "Automatic (from bill)",
    editor_tv_always: "Include (Jan-Oct)",
    editor_tv_never: "Always exclude",
    editor_compact: "Compact mode",
  },
  de: {
    card_name: "Alperia · Rechnungsschätzung",
    card_description: "Live-Schätzung der nächsten Alperia-Stromrechnung (bisherig und Monatsprognose) mit ARERA-Aufschlüsselung und kWh-Simulator.",
    default_title: "Rechnungsschätzung",
    setup_title: "Alperia-Schätzung konfigurieren",
    setup_hint: "Richten Sie die Alperia-Integration ein oder wählen Sie eine Lieferstelle im Editor.",
    setup_action: "Einrichten",
    ask_admin: "Bitten Sie einen Administrator, die Integration einzurichten.",
    no_tariffs_title: "Tarifdaten noch nicht verfügbar",
    no_tariffs_text: "Aktivieren Sie die PDF/Excel-Analyse in den Alperia-Optionen, um die Einheitspreise automatisch zu laden.",
    no_sensor_banner: "Verknüpfen Sie einen monatlichen kWh-Sensor im Editor für Live-Werte: aktuelle Schätzung basiert auf dem Verlauf.",
    sensor_unavailable_banner: "Gewählter kWh-Sensor nicht verfügbar: vorübergehende Schätzung aus dem Verlauf.",
    early_month_hint: "Monatsanfang: Prognose nutzt den historischen Durchschnitt bis mindestens 12 Stunden Verbrauch vorliegen.",
    view_projected: "Prognose",
    view_accrued: "Bisher",
    day_of_month: "Tag {day}/{total}",
    ring_of_days: "von {total}",
    month_progress_label: "Tag {day} von {total} ({pct} %), {rate}",
    estimated_kwh_sub: "~{kwh} kWh prognostiziert",
    accrued_kwh_sub: "{kwh} kWh bisher",
    history_kwh_sub: "{kwh} kWh aus Verlauf",
    daily_pace: "{rate} kWh/T",
    month_progress: "Monatsfortschritt",
    per_kwh_short: "€/kWh",
    vs_avg: "vs. Ø",
    vs_last: "vs. letzte",
    vs_last_month: "vs. letzte, pro Monat",
    seg_usage: "Verbrauch",
    seg_fixed: "Fix",
    seg_power: "Leistung",
    seg_taxes: "Steuern",
    seg_tv: "TV-Gebühr",
    tile_usage: "Verbrauchsanteil",
    tile_fixed_power: "Fix + Leistung",
    tile_taxes: "Steuern & MwSt.",
    tile_tv: "TV-Gebühr",
    tile_avg_compare: "12-Monats-Ø",
    tile_last_bill: "Letzte Rechnung",
    tile_fixed_sub: "monatl. fix",
    tile_vat_sub: "MwSt. {vat}%",
    tile_tv_months: "Jan-Okt",
    tile_tv_exempt: "Nicht berechnet",
    sheet_receipt: "Aufschlüsselung",
    sheet_simulator: "Simulator",
    sheet_tariffs: "Tarife",
    group_receipt_compare: "Geschätzte ARERA-Aufschlüsselung",
    group_receipt_metrics: "Kennzahlen",
    col_item: "Position",
    col_accrued: "Bisher",
    col_projected: "Prognose",
    row_energy_raw: "Reine Energie",
    row_losses: "Netzverluste ({pct}%)",
    row_dispatch: "Dispatching & Kapazität",
    row_grid_var: "Netz & Systemgebühren",
    row_quota_consumi: "Verbrauchsanteil",
    row_quota_fissa: "Fixanteil",
    row_quota_potenza: "Leistungsanteil ({kw} kW)",
    row_excise: "Verbrauchssteuer",
    row_vat: "MwSt. ({vat}%)",
    row_totale_bolletta: "Rechnungssumme",
    row_canone_tv: "TV-Gebühr",
    row_totale_pagare: "Gesamtbetrag",
    row_avg_kwh_cost: "Effektiver Preis (ohne TV)",
    row_kwh_used: "Berechneter Verbrauch",
    row_delta_avg: "Abweichung vs. 12-Monats-Ø",
    row_delta_last: "Abweichung vs. letzte Rechnung",
    row_delta_last_month: "Abweichung vs. letzte Rechnung, pro Monat",
    sim_title: "Monatsverbrauch simulieren",
    sim_kwh_label: "Simulierter Monatsverbrauch",
    sim_month_label: "Bezugsmonat",
    sim_include_tv: "Inkl. TV-Gebühr (Jan-Okt)",
    sim_no_tv_month: "Nov-Dez: keine TV-Gebühr",
    sim_reset: "Aktuellen Wert nutzen",
    sim_summary_sub: "{kwh} kWh · {cost} €/kWh (ohne TV)",
    tariff_source_ok: "Tarife aus letzter Rechnung gelesen",
    tariff_source_partial: "Teiltarife (nur PDF-Übersicht)",
    tariff_source_fallback: "Standardtarife (PDF/Excel-Analyse aktivieren)",
    tariff_verified: "Prüfung auf letzte Rechnung ({kwh} kWh): geschätzt {est} vs. real {real} (Diff. {delta})",
    tariff_ref_bill: "Referenzrechnung: {doc}",
    group_tariff_var: "Variable Preise (€/kWh)",
    group_tariff_fixed: "Monatliche Fixkosten",
    group_tariff_tax: "Steuern & TV-Gebühr",
    tariff_energy: "Energiepreis",
    tariff_losses: "Netzverluste",
    tariff_dispatch: "Dispatching / Kapazität",
    tariff_grid_var: "Netz & Systemgebühren",
    tariff_var_total: "Summe variabel (vor Steuern)",
    tariff_fixed_sale: "Fixanteil Verkauf",
    tariff_fixed_grid: "Fixanteil Netz & System",
    tariff_power: "Leistungsanteil ({kw} kW)",
    tariff_excise: "Stromsteuer",
    tariff_excise_exempt: "Befreiung Erstwohnsitz <= 3 kW (150 kWh)",
    tariff_excise_full: "Auf alle kWh angewendet",
    tariff_vat: "MwSt.-Satz",
    tariff_tv: "TV-Gebühr (Jan-Okt)",
    tariff_tv_off: "Für diese Lieferstelle nicht berechnet",
    close: "Schließen",
    unavailable: "Nicht verfügbar",
    offline_title: "Alperia-Daten nicht verfügbar",
    offline_text: "Die Integration antwortet nicht: die Schätzung in Euro erscheint wieder, sobald Daten eintreffen.",
    waiting_title: "Warten auf Alperia-Daten",
    waiting_text: "Die Schätzung in Euro erscheint nach der ersten Aktualisierung der Integration.",
    waiting_short: "Warten auf Daten",
    open_integration: "Integration öffnen",
    offline_kwh_sub: "Verbrauch diesen Monat bisher",
    editor_device: "Alperia-Lieferstelle",
    editor_energy_entity: "Monatlicher kWh-Sensor (z. B. Verbrauchszähler)",
    editor_title: "Eigener Name (optional)",
    editor_subtitle: "Eigener Untertitel (optional)",
    editor_icon: "Symbol",
    editor_color: "Akzentfarbe",
    editor_default_view: "Standardansicht",
    editor_canone_tv: "TV-Gebühr",
    editor_tv_auto: "Automatisch (aus Rechnung)",
    editor_tv_always: "Einbeziehen (Jan-Okt)",
    editor_tv_never: "Immer ausschließen",
    editor_compact: "Kompaktmodus",
  },
};

// ---------------------------------------------------------------------------
// Bounded Intl caches, escaping, math & date helpers
// ---------------------------------------------------------------------------
const _nfCache = new Map();
const _dfCache = new Map();

function escapeHtml(val) {
  return String(val ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function getLang(hass) {
  const raw = (hass?.locale?.language || hass?.language || "en").toLowerCase();
  if (raw.startsWith("it")) return "it";
  if (raw.startsWith("de")) return "de";
  return "en";
}

function getStrings(hass) {
  return STRINGS[getLang(hass)] || STRINGS.en;
}

function resolveNumberLocale(hass) {
  // Same mapping as Home Assistant's formatNumber and alperia-card.js: "none" is
  // en-US without grouping (see fmtNum)
  const nf = hass?.locale?.number_format;
  if (nf === "comma_decimal" || nf === "none") return "en-US";
  if (nf === "decimal_comma") return "de-DE";
  if (nf === "space_comma") return "fr-FR";
  return hass?.locale?.language || hass?.language || "it-IT";
}

function fmtNum(hass, value, maxFrac = 2, minFrac = 0) {
  if (value === null || value === undefined || value === "" || Number.isNaN(Number(value))) {
    return "-";
  }
  const locale = resolveNumberLocale(hass);
  const grouping = hass?.locale?.number_format !== "none";
  const key = `${locale}|${minFrac}|${maxFrac}|${grouping ? 1 : 0}`;
  try {
    let nf = _nfCache.get(key);
    if (!nf) {
      if (_nfCache.size >= 64) _nfCache.clear();
      nf = new Intl.NumberFormat(locale, {
        minimumFractionDigits: minFrac,
        maximumFractionDigits: maxFrac,
        useGrouping: grouping,
      });
      _nfCache.set(key, nf);
    }
    return nf.format(Number(value));
  } catch {
    return Number(value).toFixed(maxFrac);
  }
}

function fmtMoney(hass, value) {
  if (value === null || value === undefined || value === "" || Number.isNaN(Number(value))) {
    return "-";
  }
  return `${fmtNum(hass, value, 2, 2)} €`;
}

function fmtSignedMoney(hass, value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "-";
  const n = Number(value);
  const sign = n > 0 ? "+" : n < 0 ? "-" : "";
  return `${sign}${fmtNum(hass, Math.abs(n), 2, 2)} €`;
}

function capitalize(str) {
  if (!str) return "";
  return str.charAt(0).toUpperCase() + str.slice(1);
}

function fmtMonthName(hass, monthNum, style = "long") {
  const d = new Date(Date.UTC(2026, Math.max(0, Math.min(11, monthNum - 1)), 15, 12, 0, 0));
  const lang = hass?.locale?.language || hass?.language || "it-IT";
  const key = `${lang}|month|${style}`;
  try {
    let df = _dfCache.get(key);
    if (!df) {
      if (_dfCache.size >= 64) _dfCache.clear();
      df = new Intl.DateTimeFormat(lang, { month: style, timeZone: "UTC" });
      _dfCache.set(key, df);
    }
    return capitalize(df.format(d));
  } catch {
    return String(monthNum);
  }
}

function getZonedNow(hass) {
  const now = new Date();
  const tz = hass?.locale?.time_zone === "server" ? hass?.config?.time_zone : undefined;
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      ...(tz ? { timeZone: tz } : {}),
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(now);
    const get = (t) => Number(parts.find((p) => p.type === t)?.value || 0);
    const year = get("year") || now.getFullYear();
    const month = get("month") || now.getMonth() + 1;
    const day = get("day") || now.getDate();
    const hour = get("hour") % 24;
    const minute = get("minute");
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return { year, month, day, hour, minute, daysInMonth };
  } catch {
    const year = now.getFullYear();
    const month = now.getMonth() + 1;
    const day = now.getDate();
    const daysInMonth = new Date(year, month, 0).getDate();
    return { year, month, day, hour: now.getHours(), minute: now.getMinutes(), daysInMonth };
  }
}

function isUsableState(stateObj) {
  if (!stateObj) return false;
  if (stateObj.attributes?.restored === true) return false;
  return stateObj.state !== "unavailable" && stateObj.state !== "unknown";
}

function numState(stateObj) {
  if (!isUsableState(stateObj)) return null;
  const n = Number(stateObj.state);
  return Number.isNaN(n) ? null : n;
}

function readEnergyKwh(stateObj) {
  const n = numState(stateObj);
  if (n === null) return null;
  const unit = String(stateObj?.attributes?.unit_of_measurement || "kWh").trim().toLowerCase();
  if (unit === "wh") return n / 1000;
  if (unit === "mwh") return n * 1000;
  return n;
}

function fireEvent(node, type, detail = {}) {
  node.dispatchEvent(
    new CustomEvent(type, {
      bubbles: true,
      composed: true,
      detail,
    })
  );
}

// Round half up (matches Italian fiscal / ARERA invoice rounding)
function r2(value) {
  const n = Number(value) || 0;
  const sign = n < 0 ? -1 : 1;
  return (sign * Math.floor(Math.abs(n) * 100 + 0.5 + 1e-9)) / 100;
}

function r0(value) {
  const n = Number(value) || 0;
  return Math.floor(Math.max(0, n) + 0.5 + 1e-9);
}

// ---------------------------------------------------------------------------
// Colors: Home Assistant Energy Dashboard CIE LAB shading (Kn = 18)
// ---------------------------------------------------------------------------
function parseColor(str, fallback = [72, 143, 194]) {
  const s = (str || "").trim();
  let m = s.match(/^#([0-9a-f]{3,8})$/i);
  if (m) {
    let h = m[1];
    if (h.length <= 4) h = [...h].map((c) => c + c).join("");
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  }
  m = s.match(/^rgba?\(([^)]+)\)$/i);
  if (m) return m[1].split(/[\s,/]+/).slice(0, 3).map(Number);
  return fallback;
}

const _lin = (c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const _gam = (c) => 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const _f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
const _fi = (t) => (t > 0.206893 ? t ** 3 : (t - 16 / 116) / 7.787);

function rgbToLab([r, g, b]) {
  [r, g, b] = [_lin(r), _lin(g), _lin(b)];
  const x = _f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
  const y = _f(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const z = _f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

function labToRgb([l, a, bb]) {
  const y = (l + 16) / 116;
  const X = 0.95047 * _fi(a / 500 + y);
  const Y = _fi(y);
  const Z = 1.08883 * _fi(y - bb / 200);
  const r = _gam(3.2406 * X - 1.5372 * Y - 0.4986 * Z);
  const g = _gam(-0.9689 * X + 1.8758 * Y + 0.0415 * Z);
  const b = _gam(0.0557 * X - 0.204 * Y + 1.057 * Z);
  return [r, g, b].map((v) => Math.round(Math.min(255, Math.max(0, v))));
}

function labShade(rgb, index, darkMode) {
  if (!index) return rgb;
  const lab = rgbToLab(rgb);
  lab[0] += (darkMode ? 18 : -18) * index;
  return labToRgb(lab);
}

function rgbCss(rgb, alpha) {
  return alpha === undefined ? `rgb(${rgb.join(",")})` : `rgba(${rgb.join(",")},${alpha})`;
}

// Multi-segment SVG Donut gauge (pure SVG, HA Energy tokens)
function donutChartHtml(segments, size, stroke, centerHtml, ariaLabel) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const positive = segments.filter((s) => Number(s.value) > 0);
  const total = positive.reduce((acc, s) => acc + Number(s.value), 0);
  const gap = positive.length > 1 ? 2.5 : 0;

  let offset = 0;
  const arcs = positive.map((seg) => {
    const frac = total > 0 ? Number(seg.value) / total : 0;
    const rawLen = c * frac;
    const segLen = Math.max(1.5, rawLen - gap);
    const dashOffset = -offset;
    offset += rawLen;
    return `<circle cx="${size / 2}" cy="${size / 2}" r="${r.toFixed(2)}" fill="none" stroke="${escapeHtml(seg.color)}" stroke-width="${stroke}" stroke-dasharray="${segLen.toFixed(2)} ${c.toFixed(2)}" stroke-dashoffset="${dashOffset.toFixed(2)}" transform="rotate(-90 ${size / 2} ${size / 2})"></circle>`;
  });

  return `
    <div class="donut" style="width:${size}px;height:${size}px" role="img" aria-label="${escapeHtml(ariaLabel)}">
      <svg viewBox="0 0 ${size} ${size}" aria-hidden="true">
        <circle class="donut-track" cx="${size / 2}" cy="${size / 2}" r="${r.toFixed(2)}" stroke-width="${stroke}"></circle>
        ${arcs.join("")}
      </svg>
      <div class="donut-inner">${centerHtml}</div>
    </div>
  `;
}

// Single-value SVG ring (month elapsed), same look as ringGaugeHtml in alperia-card.js
function ringHtml(pct, size, stroke, centerHtml) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const val = Math.max(0, Math.min(100, Number(pct) || 0));
  const dash = (c * val) / 100;
  const mid = size / 2;
  return `
    <div class="ring" style="width:${size}px;height:${size}px" aria-hidden="true">
      <svg viewBox="0 0 ${size} ${size}">
        <circle class="ring-track" cx="${mid}" cy="${mid}" r="${r.toFixed(2)}" stroke-width="${stroke}"></circle>
        ${val > 0 ? `<circle class="ring-value" cx="${mid}" cy="${mid}" r="${r.toFixed(2)}" stroke-width="${stroke}" stroke-dasharray="${dash.toFixed(2)} ${c.toFixed(2)}" transform="rotate(-90 ${mid} ${mid})"></circle>` : ""}
      </svg>
      <div class="ring-inner">${centerHtml}</div>
    </div>
  `;
}

// ---------------------------------------------------------------------------
// Automatic ARERA Tariff Extraction & Bill Estimation Engine
// ---------------------------------------------------------------------------
function estimatePeriodMonths(startIso, endIso, billingFrequency) {
  if (startIso && endIso) {
    const a = Date.parse(String(startIso).slice(0, 10));
    const b = Date.parse(String(endIso).slice(0, 10));
    if (!Number.isNaN(a) && !Number.isNaN(b) && b >= a) {
      const days = (b - a) / 86400000 + 1;
      if (days >= 45 && days <= 75) return 2;
      if (days > 75) return Math.max(1, Math.round(days / 30.4));
      return 1;
    }
  }
  return String(billingFrequency || "").toLowerCase() === "bimonthly" ? 2 : 1;
}

// kWh billed by a set of lines, same rules as _billed_kwh in parsers.py: price
// components that repeat the same kWh (e.g. indexed PUN + spread) count once,
// credits (negative quantity) are subtracted.
// No lookbehind here: older Safari versions fail to load the whole file with it.
const BAND_RE = /(^|[^A-Z0-9])(?:F2\s*[-/+]\s*F3|F23|F[0-3]|OFF[\s-]?PEAK|PEAK)(?=[^A-Z0-9]|$)/g;

function sameKwh(a, b) {
  return Math.abs(a - b) <= Math.max(0.5, 0.01 * Math.max(Math.abs(a), Math.abs(b)));
}

function distinctKwh(quantities) {
  const distinct = [];
  for (const q of [...quantities].sort((a, b) => a - b)) {
    if (q > 0 && !distinct.some((d) => sameKwh(q, d))) distinct.push(q);
  }
  const sum = distinct.reduce((a, b) => a + b, 0);
  const largest = distinct[distinct.length - 1] || 0;
  // The largest one can also repeat the kWh that the others split between them
  return distinct.length > 2 && sameKwh(largest, sum - largest) ? largest : sum;
}

function sumPeriodKwh(periods) {
  const span = (p) => (p.start && p.end ? Date.parse(p.end) - Date.parse(p.start) : 0);
  const kept = [];
  for (const p of [...periods].sort((a, b) => span(a) - span(b))) {
    const inner = kept.filter(
      (k) => p.start && p.end && k.start && k.end && p.start <= k.start && k.end <= p.end
    );
    // A line for the whole bill can repeat the kWh already listed month by month
    if (inner.length && sameKwh(p.kwh, inner.reduce((a, k) => a + k.kwh, 0))) continue;
    kept.push(p);
  }
  return kept.reduce((a, p) => a + p.kwh, 0);
}

function billedKwh(items) {
  const periods = new Map();
  for (const item of items) {
    const qty = Number(item.quantity) || 0;
    if (qty === 0) continue;
    const start = item.start_date || "";
    const end = item.end_date || "";
    const key = `${start}|${end}`;
    if (!periods.has(key)) periods.set(key, { start, end, charged: {}, credited: {} });
    const component = `${item.code || ""} ${item.description || ""}`
      .toUpperCase()
      .replace(BAND_RE, "$1 ")
      .replace(/[^A-Z0-9]+/g, " ")
      .trim();
    const side = qty > 0 ? periods.get(key).charged : periods.get(key).credited;
    side[component] = (side[component] || 0) + Math.abs(qty);
  }
  return sumPeriodKwh(
    [...periods.values()].map(({ start, end, charged, credited }) => ({
      start,
      end,
      kwh: distinctKwh(Object.values(charged)) - distinctKwh(Object.values(credited)),
    }))
  );
}

// Lines of the billed period. A bill can also list one-off adjustments for older
// months: they say nothing about the price of the next kWh or month.
function currentBillLines(lineItems, periodStart, periodEnd) {
  const from = Date.parse(String(periodStart || "").slice(0, 10));
  const to = Date.parse(String(periodEnd || "").slice(0, 10));
  if (Number.isNaN(from) || Number.isNaN(to)) return lineItems;
  const tolerance = 3 * 86400000;
  const current = lineItems.filter((item) => {
    const start = Date.parse(item.start_date || "");
    const end = Date.parse(item.end_date || "");
    if (Number.isNaN(start) || Number.isNaN(end)) return true;
    return start >= from - tolerance && end <= to + tolerance;
  });
  const hasEnergy = (items) =>
    items.some(
      (item) =>
        String(item.code || "").toUpperCase().startsWith("ENERGIA") && Number(item.quantity) > 0
    );
  // Dates that do not match the invoice: better every line than no price at all
  return current.length === 0 || (hasEnergy(lineItems) && !hasEnergy(current)) ? lineItems : current;
}

// Months from January to October (the ones with Canone TV) in a billing period
function countTvMonths(startIso, endIso) {
  const start = String(startIso || "").match(/^(\d{4})-(\d{2})/);
  const end = String(endIso || "").match(/^(\d{4})-(\d{2})/);
  if (!start || !end) return null;
  const last = Number(end[1]) * 12 + Number(end[2]) - 1;
  let count = 0;
  for (let i = Number(start[1]) * 12 + Number(start[2]) - 1; i <= last; i += 1) {
    if (i % 12 < 10) count += 1;
  }
  return count;
}

function extractTariffModel(entityMap) {
  const getSt = (k) => entityMap[k]?.stateObj || null;
  const effState = getSt("effective_kwh_cost");
  const effAttrs = effState?.attributes || {};
  const priceState = getSt("energy_unit_price");
  const consState = getSt("last_billed_consumption");
  const consAttrs = consState?.attributes || {};
  const commPowerState = getSt("committed_power");
  const offerState = getSt("offer_name");
  const offerAttrs = offerState?.attributes || {};
  const invState = getSt("last_invoice_amount");
  const invAttrs = invState?.attributes || {};
  const fixedState = getSt("fixed_monthly_cost");
  const varState = getSt("variable_kwh_cost");
  const tvState = getSt("canone_tv");

  const breakdown = effAttrs.breakdown || {};
  const scontrino = effAttrs.scontrino || {};

  const periodStart = consAttrs.period_start || invAttrs.period_start || null;
  const periodEnd = consAttrs.period_end || invAttrs.period_end || null;
  const lineItems = currentBillLines(
    Array.isArray(effAttrs.line_items) ? effAttrs.line_items : [],
    periodStart,
    periodEnd
  );
  const sourceMonths =
    effAttrs.months_billed != null && Number(effAttrs.months_billed) >= 1
      ? Number(effAttrs.months_billed)
      : estimatePeriodMonths(periodStart, periodEnd, offerAttrs.billing_frequency);
  const refMonth = periodEnd ? Number(String(periodEnd).slice(5, 7)) || null : null;

  const powerKw =
    numState(commPowerState) ??
    (scontrino.quota_potenza_kw != null ? Number(scontrino.quota_potenza_kw) : null) ??
    (offerAttrs.committed_power_kw != null ? Number(offerAttrs.committed_power_kw) : 3.0);

  let source = "fallback";
  let energyPrice = numState(priceState);
  let lossPct = 0.1;
  let dispatchPrice = 0.0;
  let gridVariablePrice = 0.0;
  let fixedSaleMonth = 0.0;
  let fixedGridMonth = 0.0;
  let powerPriceMonth = 0.0;
  let excisePrice = 0.0227;
  let hasExciseExemption = false;
  let vatRate = 0.1;
  let billedKwhRef = numState(consState);

  if (lineItems.length > 0) {
    source = "xlsx";
    const energiaLines = [];
    const perditeLines = [];
    let energiaSum = 0;
    let dispatchWeighted = 0;
    let gridVarWeighted = 0;
    let exciseTaxedQty = 0;
    let exciseTaxedSum = 0;
    let exciseExemptFound = false;
    let exciseTotal = 0;
    // kWh of the network lines, used when no energy line is found
    const fallbackByPeriod = {};
    const bumpFallback = (item, q) => {
      if (!q) return;
      const start = item.start_date || "";
      const end = item.end_date || "";
      const key = `${start}|${end}`;
      const p = (fallbackByPeriod[key] = fallbackByPeriod[key] || { start, end, charged: 0, credited: 0 });
      if (q > 0) p.charged = Math.max(p.charged, q);
      else p.credited = Math.max(p.credited, -q);
    };
    let fixedSaleTot = 0;
    let fixedGridTot = 0;
    let powerWeighted = 0;
    let powerTotal = 0;

    for (const item of lineItems) {
      const code = String(item.code || "").toUpperCase();
      const desc = String(item.description || "").toLowerCase();
      let cat = String(item.category || "");
      if (!cat) {
        if (code.startsWith("ERAR") || desc.includes("accisa") || desc.includes("impost")) {
          cat = "excise";
        } else if (code.startsWith("ASOS") || code.startsWith("ARIM") || desc.includes("asos") || desc.includes("arim")) {
          cat = "system_charges";
        } else if (
          code.startsWith("OPZTAR") ||
          code.startsWith("UC3") ||
          code.startsWith("UC6") ||
          code.startsWith("TRASP") ||
          code.startsWith("MIS") ||
          desc.includes("t1 dis") ||
          desc.includes("t2 dis") ||
          desc.includes("t3 dis")
        ) {
          cat = "network";
        } else if (
          code.startsWith("ENERGIA") ||
          code.startsWith("PERDITE") ||
          code.startsWith("CVS") ||
          code.startsWith("DISP") ||
          code.startsWith("MLCCAP") ||
          desc.includes("energia") ||
          desc.includes("dispacciamento") ||
          desc.includes("perdite di rete") ||
          desc.includes("oneri cvs")
        ) {
          cat = "energy_sales";
        } else {
          cat = "other";
        }
      }
      const unit = String(item.unit || "").trim().toLowerCase();
      const qty = item.quantity != null ? Number(item.quantity) : null;
      const up = item.unit_price != null ? Number(item.unit_price) : null;
      const tot = item.total != null ? Number(item.total) : null;

      if (unit === "pdp") {
        const amt = tot !== null ? tot : qty !== null && up !== null ? qty * up : 0;
        if (cat === "energy_sales") fixedSaleTot += amt;
        else fixedGridTot += amt;
      } else if (unit === "kw") {
        if (qty !== null && up !== null) powerWeighted += qty * up;
        if (tot !== null) powerTotal += tot;
      } else if (unit === "kwh") {
        const isLoss = code.startsWith("PERDITE") || desc.includes("perdite di rete");
        const isEnergia = code.startsWith("ENERGIA") && !isLoss;

        if (isLoss) {
          perditeLines.push(item);
        } else if (isEnergia) {
          if (qty) {
            energiaLines.push(item);
            if (tot !== null) energiaSum += tot;
            else if (up !== null) energiaSum += qty * up;
          }
        } else if (cat === "excise") {
          if (tot !== null) exciseTotal += tot;
          if (up !== null && up > 0 && qty !== null && qty > 0) {
            exciseTaxedQty += qty;
            exciseTaxedSum += qty * up;
          } else if (
            desc.includes("esent") ||
            code.includes("ESENT") ||
            (up !== null && up === 0 && qty !== null && qty > 0)
          ) {
            exciseExemptFound = true;
          }
        } else if (qty === 0) {
          // One-off adjustment without kWh: not part of the price per kWh
        } else if (cat === "energy_sales") {
          if (tot !== null) dispatchWeighted += tot;
          else if (qty !== null && up !== null) dispatchWeighted += qty * up;
        } else if (cat === "network" || cat === "system_charges") {
          if (tot !== null) gridVarWeighted += tot;
          else if (qty !== null && up !== null) gridVarWeighted += qty * up;
          bumpFallback(item, qty);
        }
      }
    }
    const energiaQty = billedKwh(energiaLines);
    const perditeQty = billedKwh(perditeLines);
    const fallbackKwh = sumPeriodKwh(
      Object.values(fallbackByPeriod).map((p) => ({ ...p, kwh: p.charged - p.credited }))
    );

    const baseKwh = energiaQty > 0 ? energiaQty : fallbackKwh > 0 ? fallbackKwh : billedKwhRef || 0;
    if (baseKwh > 0) {
      billedKwhRef = baseKwh;
      if (energiaQty > 0) energyPrice = energiaSum / energiaQty;
      if (perditeQty > 0) {
        const rawLoss = perditeQty / baseKwh;
        lossPct = Math.abs(rawLoss - 0.1) <= 0.015 ? 0.1 : Math.max(0, Math.min(0.2, rawLoss));
      } else {
        lossPct = 0.0;
      }
      dispatchPrice = dispatchWeighted / baseKwh;
      gridVariablePrice = gridVarWeighted / baseKwh;
    }

    fixedSaleMonth = fixedSaleTot / sourceMonths;
    fixedGridMonth = fixedGridTot / sourceMonths;
    if (powerKw > 0) {
      powerPriceMonth =
        powerWeighted > 0
          ? powerWeighted / (powerKw * sourceMonths)
          : powerTotal / (powerKw * sourceMonths);
    }

    if (exciseTaxedQty > 0) {
      excisePrice = exciseTaxedSum / exciseTaxedQty;
    }
    hasExciseExemption =
      powerKw <= 3.05 &&
      (exciseExemptFound || (baseKwh > 0 && exciseTotal <= 0.01) || (baseKwh > 0 && exciseTaxedQty < baseKwh - 1));
  } else if (
    scontrino.quota_consumi_unit_price != null ||
    breakdown.quota_fissa != null ||
    numState(fixedState) !== null
  ) {
    source = "scontrino";
    energyPrice = energyPrice ?? 0.1;
    lossPct = 0.1;
    const qConsUnit =
      scontrino.quota_consumi_unit_price != null
        ? Number(scontrino.quota_consumi_unit_price)
        : numState(varState);
    if (qConsUnit !== null) {
      gridVariablePrice = Math.max(0, qConsUnit - energyPrice * (1 + lossPct));
    } else {
      gridVariablePrice = 0.048;
    }
    const qFissa =
      scontrino.quota_fissa_unit_price != null
        ? Number(scontrino.quota_fissa_unit_price)
        : breakdown.quota_fissa != null
          ? Number(breakdown.quota_fissa) / sourceMonths
          : 0;
    const qPotUnit =
      scontrino.quota_potenza_unit_price != null
        ? Number(scontrino.quota_potenza_unit_price)
        : breakdown.quota_potenza != null && powerKw > 0
          ? Number(breakdown.quota_potenza) / (powerKw * sourceMonths)
          : 1.97;
    if (qFissa > 0) {
      fixedSaleMonth = qFissa;
      fixedGridMonth = 0;
    } else if (numState(fixedState) !== null) {
      // sensor.fixed_monthly_cost is already normalized per month.
      const totalFixed = numState(fixedState);
      const pot = powerKw * qPotUnit;
      fixedSaleMonth = Math.max(0, totalFixed - pot);
    } else {
      fixedSaleMonth = 10.0;
      fixedGridMonth = 1.92;
    }
    powerPriceMonth = qPotUnit;
    hasExciseExemption = powerKw <= 3.05;
  } else {
    // Graceful defaults when document parsing has not run yet
    energyPrice = energyPrice ?? 0.1;
    lossPct = 0.1;
    dispatchPrice = 0.015;
    gridVariablePrice = 0.048;
    fixedSaleMonth = 9.0;
    fixedGridMonth = 1.92;
    powerPriceMonth = 1.97;
    hasExciseExemption = powerKw <= 3.05;
  }

  // VAT rate detection from latest invoice header
  const taxable = effAttrs.taxable_amount ?? invAttrs.taxable_amount;
  const vatAmt = effAttrs.vat_amount ?? invAttrs.vat_amount;
  if (taxable != null && vatAmt != null && Number(taxable) > 0) {
    const rawVat = Number(vatAmt) / Number(taxable);
    if (rawVat >= 0.07 && rawVat <= 0.14) vatRate = 0.1;
    else if (rawVat >= 0.18 && rawVat <= 0.26) vatRate = 0.22;
    else if (rawVat >= 0 && rawVat < 0.07) vatRate = 0.0;
  }

  // Canone TV auto-detection (9.00 EUR/month in Jan-Oct for Italian domestic resident supplies)
  const rawTv =
    scontrino.canone_tv != null
      ? Number(scontrino.canone_tv)
      : effAttrs.canone_tv != null
        ? Number(effAttrs.canone_tv)
        : numState(tvState);
  let tvAutoEnabled = true;
  let tvFeeMonth = 9.0;
  if (rawTv !== null && !Number.isNaN(rawTv)) {
    if (rawTv > 0) {
      tvAutoEnabled = true;
      // Only January-October bills include the fee: divide by those months. A
      // November-December bill with a late fee keeps the standard amount.
      const tvMonths = Math.min(sourceMonths, countTvMonths(periodStart, periodEnd) ?? sourceMonths);
      if (tvMonths > 0) {
        const perMonth = rawTv / tvMonths;
        tvFeeMonth = Math.abs(perMonth - 9.0) <= 0.5 ? 9.0 : r2(perMonth);
      }
    } else if (refMonth !== null && refMonth <= 10) {
      // Invoice inside Jan-Oct had 0 EUR Canone TV -> non-resident or exempt
      tvAutoEnabled = false;
    }
  }

  const model = {
    source,
    sourceMonths,
    refMonth,
    refDocument: invAttrs.document_number || null,
    billedKwhRef: billedKwhRef !== null ? Number(billedKwhRef) : null,
    refTotaleBolletta:
      scontrino.totale_bolletta != null
        ? Number(scontrino.totale_bolletta)
        : effAttrs.totale_bolletta != null
          ? Number(effAttrs.totale_bolletta)
          : null,
    powerKw: Number(powerKw) || 3.0,
    energyPrice: Number(energyPrice) || 0,
    lossPct: Number(lossPct) || 0,
    dispatchPrice: Number(dispatchPrice) || 0,
    gridVariablePrice: Number(gridVariablePrice) || 0,
    fixedSaleMonth: Number(fixedSaleMonth) || 0,
    fixedGridMonth: Number(fixedGridMonth) || 0,
    powerPriceMonth: Number(powerPriceMonth) || 0,
    excisePrice: Number(excisePrice) || 0,
    hasExciseExemption,
    vatRate,
    tvAutoEnabled,
    tvFeeMonth,
  };

  // Self-check calibration against the actual latest bill subtotal
  if (
    model.source !== "fallback" &&
    model.billedKwhRef !== null &&
    model.billedKwhRef > 0 &&
    model.refTotaleBolletta !== null
  ) {
    const check = computeBillEstimate(model.billedKwhRef, model.refMonth || 6, model, {
      months: model.sourceMonths,
      tvMode: "never",
    });
    model.calibrationEst = check.totale_bolletta;
    model.calibrationDelta = r2(check.totale_bolletta - model.refTotaleBolletta);
  } else {
    model.calibrationEst = null;
    model.calibrationDelta = null;
  }

  return model;
}

function computeBillEstimate(rawKwh, monthNum, model, opts = {}) {
  const months = Math.max(1, Number(opts.months) || 1);
  const tvMode = opts.tvMode || "auto";
  const kwh = r0(Math.max(0, Number(rawKwh) || 0));

  const energia = r2(kwh * model.energyPrice);
  const perditeKwh = r0(kwh * model.lossPct);
  const perdite = r2(perditeKwh * model.energyPrice);
  const dispacc = r2(kwh * model.dispatchPrice);
  const reteVar = r2(kwh * model.gridVariablePrice);
  const quotaConsumi = r2(energia + perdite + dispacc + reteVar);

  const fissaSale = r2(model.fixedSaleMonth * months);
  const fissaGrid = r2(model.fixedGridMonth * months);
  const quotaFissa = r2(fissaSale + fissaGrid);
  const quotaPotenza = r2(model.powerKw * model.powerPriceMonth * months);

  let taxedKwh = kwh;
  if (model.hasExciseExemption) {
    const kwhPerMonth = kwh / months;
    const exemptPerMonth = Math.max(
      0,
      Math.min(kwhPerMonth, 150) - Math.max(0, kwhPerMonth - 220)
    );
    taxedKwh = Math.max(0, kwh - exemptPerMonth * months);
  }
  const accise = r2(taxedKwh * model.excisePrice);

  const imponibile = r2(quotaConsumi + quotaFissa + quotaPotenza);
  const iva = r2((imponibile + accise) * model.vatRate);
  const imposteTot = r2(accise + iva);
  const totaleBolletta = r2(imponibile + accise + iva);

  const tvActive =
    tvMode === "never" ? false : tvMode === "always" ? true : Boolean(model.tvAutoEnabled);
  const isTvMonth = Number(monthNum) >= 1 && Number(monthNum) <= 10;
  const canoneTv = tvActive && isTvMonth ? r2(model.tvFeeMonth * months) : 0.0;
  const totaleDaPagare = r2(totaleBolletta + canoneTv);

  return {
    kwh,
    energia,
    perdite,
    perdite_kwh: perditeKwh,
    dispacc,
    rete_var: reteVar,
    quota_consumi: quotaConsumi,
    quota_fissa_sale: fissaSale,
    quota_fissa_grid: fissaGrid,
    quota_fissa: quotaFissa,
    quota_potenza: quotaPotenza,
    fissi_totali: r2(quotaFissa + quotaPotenza),
    imponibile,
    accise,
    iva,
    imposte: imposteTot,
    totale_bolletta: totaleBolletta,
    canone_tv: canoneTv,
    totale_da_pagare: totaleDaPagare,
    costo_medio_kwh: kwh > 0 ? Math.round((totaleBolletta / kwh) * 10000) / 10000 : null,
  };
}

// ---------------------------------------------------------------------------
// Card & Dialog Styles (Home Assistant Design System, sibling of alperia-supply-card)
// ---------------------------------------------------------------------------
const CARD_STYLES = `
  :host {
    display: block;
    --card-accent: var(--energy-grid-consumption-color, #488fc2);
    --tile-color: var(--card-accent);
    --radius: var(--ha-card-features-border-radius, var(--ha-border-radius-lg, 12px));
  }

  *, *::before, *::after {
    box-sizing: border-box;
  }

  ha-card {
    height: 100%;
    overflow: hidden;
  }

  .card {
    display: flex;
    flex-direction: column;
    gap: var(--ha-space-3, 12px);
    padding: 0 var(--ha-space-3, 12px) var(--ha-space-3, 12px);
    container-type: inline-size;
    font-family: var(--ha-font-family-body, Roboto, Noto, sans-serif);
    color: var(--primary-text-color, #212121);
    -webkit-font-smoothing: antialiased;
  }

  button {
    font: inherit;
    color: inherit;
    background: none;
    border: none;
    margin: 0;
    padding: 0;
    cursor: pointer;
  }

  button:focus-visible,
  input:focus-visible,
  select:focus-visible {
    outline: 2px solid var(--card-accent);
    outline-offset: 2px;
    border-radius: var(--ha-border-radius-md, 8px);
  }

  .muted {
    color: var(--secondary-text-color, #727272);
  }

  /* ---------------------------------------------------------- header (tile) */
  .tile {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 64px;
    padding: var(--ha-space-3, 12px) var(--ha-space-1, 4px) 0;
  }

  .tile-main {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 10px;
    text-align: start;
    border-radius: var(--ha-border-radius-md, 8px);
  }

  .tile-icon {
    position: relative;
    flex: none;
    width: 36px;
    height: 36px;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: var(--ha-tile-icon-border-radius, var(--ha-border-radius-pill, 9999px));
    color: var(--tile-color);
    --mdc-icon-size: 24px;
  }

  .tile-icon::before {
    content: "";
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background: var(--tile-color);
    opacity: 0.2;
    transition: opacity 180ms ease-in-out;
  }

  .tile-main:hover .tile-icon::before {
    opacity: 0.35;
  }

  .tile-icon > * {
    position: relative;
  }

  .tile-info {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }

  .primary,
  .secondary {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .primary {
    font-size: var(--ha-font-size-m, 14px);
    font-weight: var(--ha-font-weight-medium, 500);
    line-height: 20px;
    letter-spacing: 0.1px;
  }

  .secondary {
    font-size: var(--ha-font-size-s, 12px);
    line-height: 16px;
    letter-spacing: 0.4px;
    color: var(--secondary-text-color, #727272);
  }

  /* ---------------------------------------------------------- notice banner */
  .alert {
    position: relative;
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: var(--ha-space-2, 8px);
    padding: var(--ha-space-3, 12px);
    border-radius: var(--ha-border-radius-lg, 12px);
    overflow: hidden;
    --alert-color: var(--info-color, #039be5);
  }

  .alert.warning {
    --alert-color: var(--warning-color, #ffa600);
  }

  .alert::before {
    content: "";
    position: absolute;
    inset: 0;
    background: var(--alert-color);
    opacity: 0.12;
    pointer-events: none;
  }

  .alert > * {
    position: relative;
  }

  .alert > ha-icon {
    flex: none;
    margin-block: 0;
    color: var(--alert-color);
    --mdc-icon-size: 20px;
  }

  .alert-text {
    flex: 1 1 180px;
    min-width: 0;
    font-size: var(--ha-font-size-m, 14px);
    line-height: 20px;
    color: var(--primary-text-color, #212121);
  }

  .alert-title {
    font-size: var(--ha-font-size-m, 14px);
    font-weight: var(--ha-font-weight-medium, 500);
    line-height: 20px;
    color: var(--primary-text-color, #212121);
  }

  .text-button {
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    min-height: 36px;
    padding: 0 12px;
    border-radius: var(--ha-border-radius-pill, 9999px);
    font-size: var(--ha-font-size-m, 14px);
    font-weight: var(--ha-font-weight-medium, 500);
    color: var(--card-accent);
  }

  .alert > .text-button {
    align-self: center;
    margin-inline-start: auto;
  }

  .text-button:hover {
    background: color-mix(in srgb, var(--card-accent) 12%, transparent);
  }

  /* ---------------------------------------------------------- segmented view bar (42px) */
  .segmented {
    position: relative;
    display: flex;
    gap: 4px;
    padding: 4px;
    height: 42px;
    border-radius: var(--radius);
  }

  .segmented::before {
    content: "";
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background: var(--disabled-color, #bdbdbd);
    opacity: 0.2;
    pointer-events: none;
  }

  .option {
    position: relative;
    flex: 1 1 auto;
    min-width: 0;
    padding: 0 8px;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    border-radius: calc(var(--radius) - 4px);
    font-size: var(--ha-font-size-m, 14px);
    font-weight: var(--ha-font-weight-medium, 500);
    color: var(--primary-text-color, #212121);
    --mdc-icon-size: 18px;
  }

  .option::before {
    content: "";
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background: var(--card-accent);
    opacity: 0;
    transition: opacity 80ms ease-in-out;
  }

  .option:hover::before {
    opacity: 0.2;
  }

  .option[aria-checked="true"] {
    color: var(--text-primary-color, #ffffff);
  }

  .option[aria-checked="true"]::before {
    opacity: 1;
  }

  .option > * {
    position: relative;
  }

  .option span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* ---------------------------------------------------------- hero estimate stage */
  .stage-wrap {
    position: relative;
    border-radius: var(--ha-border-radius-lg, 12px);
    overflow: hidden;
    padding: var(--ha-space-4, 16px);
    display: flex;
    flex-direction: column;
    gap: var(--ha-space-4, 16px);
  }

  .stage-wrap::before {
    content: "";
    position: absolute;
    inset: 0;
    background: var(--disabled-color, #bdbdbd);
    opacity: 0.12;
    pointer-events: none;
  }

  .stage-wrap > * {
    position: relative;
  }

  .hero-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ha-space-4, 16px);
  }

  .hero-main {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: var(--ha-space-1, 4px);
  }

  .hero-amount {
    display: flex;
    align-items: baseline;
    gap: var(--ha-space-1, 4px);
    line-height: var(--ha-line-height-condensed, 1.2);
    font-variant-numeric: tabular-nums;
    color: var(--primary-text-color, #212121);
  }

  .hero-amount .number {
    font-size: var(--ha-font-size-4xl, 32px);
    font-weight: var(--ha-font-weight-medium, 500);
    letter-spacing: -0.3px;
  }

  .hero-amount .unit {
    font-size: var(--ha-font-size-xl, 20px);
    color: var(--secondary-text-color, #727272);
  }

  .hero-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px 6px;
    font-size: var(--ha-font-size-m, 14px);
    line-height: 20px;
    font-variant-numeric: tabular-nums;
    color: var(--secondary-text-color, #727272);
  }

  .hero-meta strong {
    font-weight: var(--ha-font-weight-medium, 500);
    color: var(--primary-text-color, #212121);
  }

  /* Phone width: kWh and cost per kWh on two lines, without the dot */
  @container (max-width: 360px) {
    .hero-meta {
      flex-direction: column;
      align-items: flex-start;
      gap: 0;
    }
    .hero-meta .sep {
      display: none;
    }
  }

  .hero-subline {
    font-size: var(--ha-font-size-s, 12px);
    line-height: 16px;
    letter-spacing: 0.2px;
    color: var(--secondary-text-color, #727272);
    font-variant-numeric: tabular-nums;
  }

  .hero-delta {
    font-weight: var(--ha-font-weight-medium, 500);
    color: var(--primary-text-color, #212121);
  }

  .hero-delta.ok {
    color: var(--success-color, #43a047);
  }

  .hero-delta.warn {
    color: var(--warning-color, #ffa600);
  }

  .hero-delta.err {
    color: var(--error-color, #db4437);
  }

  .donut {
    position: relative;
    flex: none;
  }

  .donut svg {
    display: block;
    width: 100%;
    height: 100%;
  }

  .donut-track {
    fill: none;
    stroke: var(--divider-color, rgba(127, 127, 127, 0.22));
  }

  .donut-inner {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    line-height: 1.15;
    font-variant-numeric: tabular-nums;
  }

  .donut-big {
    font-size: var(--ha-font-size-l, 16px);
    font-weight: var(--ha-font-weight-medium, 500);
    color: var(--primary-text-color, #212121);
  }

  .donut-small {
    font-size: var(--ha-font-size-s, 12px);
    color: var(--secondary-text-color, #727272);
  }

  /* Month ring: days elapsed, like the ring gauges of alperia-supply-card */
  .month {
    flex: none;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--ha-space-1, 4px);
    border-radius: var(--ha-border-radius-lg, 12px);
  }

  button.month:hover .ring-track {
    stroke-opacity: 0.3;
  }

  .ring {
    position: relative;
  }

  .ring svg {
    display: block;
    width: 100%;
    height: 100%;
  }

  .ring-track {
    fill: none;
    stroke: var(--card-accent);
    stroke-opacity: 0.2;
    transition: stroke-opacity 180ms ease-in-out;
  }

  .ring-value {
    fill: none;
    stroke: var(--card-accent);
    stroke-linecap: round;
    transition: stroke-dasharray 220ms ease;
  }

  .ring-inner {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    line-height: var(--ha-line-height-condensed, 1.2);
    font-variant-numeric: tabular-nums;
  }

  .ring-day {
    font-size: var(--ha-font-size-xl, 20px);
    font-weight: var(--ha-font-weight-medium, 500);
    color: var(--primary-text-color, #212121);
  }

  .ring-total {
    font-size: var(--ha-font-size-s, 12px);
    color: var(--secondary-text-color, #727272);
  }

  .month-pace {
    font-size: var(--ha-font-size-s, 12px);
    line-height: 16px;
    font-weight: var(--ha-font-weight-medium, 500);
    font-variant-numeric: tabular-nums;
    color: var(--secondary-text-color, #727272);
    white-space: nowrap;
  }

  /* ARERA split bar + legend */
  .split-block {
    display: flex;
    flex-direction: column;
    gap: var(--ha-space-2, 8px);
  }

  .split-bar {
    display: flex;
    gap: 2px;
    height: 8px;
    border-radius: var(--ha-border-radius-pill, 9999px);
    overflow: hidden;
  }

  .split-bar span {
    min-width: 3px;
    border-radius: 2px;
  }

  .legend-strip {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 10px;
  }

  .legend-item {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: var(--ha-font-size-s, 12px);
    line-height: 18px;
    font-variant-numeric: tabular-nums;
    color: var(--primary-text-color, #212121);
    white-space: nowrap;
  }

  .legend-item .pct {
    color: var(--secondary-text-color, #727272);
  }

  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    flex: none;
  }

  /* ---------------------------------------------------------- quick metric tiles (2x2) */
  .quick {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--ha-space-2, 8px);
  }

  @container (max-width: 280px) {
    .quick {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  .quick-item {
    position: relative;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 2px;
    min-width: 0;
    min-height: 58px;
    padding: var(--ha-space-2, 8px) var(--ha-space-3, 12px);
    border-radius: var(--radius);
    text-align: start;
    overflow: hidden;
  }

  .quick-item::before {
    content: "";
    position: absolute;
    inset: 0;
    background: var(--disabled-color, #bdbdbd);
    opacity: 0.2;
    pointer-events: none;
    transition: opacity 180ms ease-in-out;
  }

  .quick-item:hover::before {
    opacity: 0.3;
  }

  .quick-item > * {
    position: relative;
  }

  .quick-label {
    font-size: var(--ha-font-size-s, 12px);
    line-height: 16px;
    letter-spacing: 0.4px;
    color: var(--secondary-text-color, #727272);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  /* When the value and its note do not fit side by side, the note wraps
     under it instead of cutting the value */
  .quick-row {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    column-gap: 6px;
    min-width: 0;
  }

  .quick-value {
    font-size: var(--ha-font-size-l, 16px);
    font-weight: var(--ha-font-weight-medium, 500);
    line-height: 22px;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .quick-sub {
    flex: none;
    margin-inline-start: auto;
    font-size: var(--ha-font-size-s, 12px);
    font-weight: var(--ha-font-weight-medium, 500);
    color: var(--secondary-text-color, #727272);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .quick-sub.ok {
    color: var(--success-color, #43a047);
  }

  .quick-sub.warn {
    color: var(--warning-color, #ffa600);
  }

  .quick-sub.err {
    color: var(--error-color, #db4437);
  }

  /* ---------------------------------------------------------- bottom sheet menu */
  .menu {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--ha-space-1, 4px);
  }

  .menu-item {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--ha-space-1, 4px);
    padding: var(--ha-space-2, 8px) var(--ha-space-1, 4px);
    border-radius: var(--radius);
    font-size: var(--ha-font-size-s, 12px);
    font-weight: var(--ha-font-weight-medium, 500);
    letter-spacing: 0.2px;
    color: var(--secondary-text-color, #727272);
    --mdc-icon-size: 22px;
    overflow: hidden;
  }

  .menu-item span {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .menu-item ha-icon {
    color: var(--primary-text-color, #212121);
  }

  .menu-item:hover {
    background: color-mix(in srgb, var(--primary-text-color, #212121) 5%, transparent);
  }

  /* ---------------------------------------------------------- tabbed sheet dialog */
  dialog {
    width: min(580px, 95vw);
    max-height: min(85vh, 760px);
    height: min(80vh, 720px);
    padding: 0;
    border: none;
    overflow: hidden;
    border-radius: var(--ha-dialog-border-radius, var(--ha-border-radius-3xl, 24px));
    background: var(--ha-dialog-surface-background, var(--card-background-color, #ffffff));
    color: var(--primary-text-color, #212121);
    box-shadow: var(--ha-box-shadow-l, 0 16px 32px -6px rgba(0, 0, 0, 0.2));
    font-family: var(--ha-font-family-body, Roboto, Noto, sans-serif);
    -webkit-font-smoothing: antialiased;
    margin: auto;
  }

  dialog[open] {
    display: flex;
    flex-direction: column;
    animation: dialog-in var(--ha-animation-duration-normal, 250ms) ease-out;
  }

  dialog:modal {
    overscroll-behavior: contain;
  }

  dialog::backdrop {
    background: rgba(0, 0, 0, 0.36);
    overscroll-behavior: contain;
  }

  @keyframes dialog-in {
    from {
      opacity: 0;
      transform: scale(0.96);
    }
  }

  .dialog-header,
  .dialog-tabs {
    flex: none;
  }

  .dialog-header {
    display: flex;
    align-items: center;
    gap: var(--ha-space-2, 8px);
    padding: var(--ha-space-4, 16px) var(--ha-space-4, 16px) var(--ha-space-2, 8px) var(--ha-space-6, 24px);
  }

  .dialog-title {
    flex: 1;
    margin: 0;
    font-size: var(--ha-font-size-2xl, 24px);
    line-height: 1.2;
    font-weight: var(--ha-font-weight-normal, 400);
  }

  .icon-button {
    width: 40px;
    height: 40px;
    margin-block: -6px;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--secondary-text-color, #727272);
    --mdc-icon-size: 24px;
  }

  .icon-button:hover {
    background: color-mix(in srgb, var(--primary-text-color, #212121) 8%, transparent);
  }

  .dialog-tabs {
    display: flex;
    gap: var(--ha-space-1, 4px);
    padding: var(--ha-space-1, 4px) var(--ha-space-6, 24px) var(--ha-space-3, 12px);
    overflow-x: auto;
    scrollbar-width: none;
    border-bottom: 1px solid var(--divider-color, rgba(0, 0, 0, 0.12));
  }

  .chip {
    position: relative;
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 32px;
    padding: 0 12px 0 8px;
    border-radius: var(--ha-badge-border-radius, 16px);
    border: var(--ha-card-border-width, 1px) solid var(--ha-card-border-color, var(--divider-color, #e0e0e0));
    font-size: var(--ha-font-size-s, 12px);
    font-weight: var(--ha-font-weight-medium, 500);
    line-height: 1.2;
    white-space: nowrap;
    color: var(--primary-text-color, #212121);
    --mdc-icon-size: 18px;
    overflow: hidden;
  }

  .chip ha-icon {
    color: var(--chip-color, var(--secondary-text-color, #727272));
  }

  .chip[aria-selected="true"],
  .chip[aria-pressed="true"] {
    border-color: var(--card-accent);
    --chip-color: var(--card-accent);
  }

  .chip[aria-selected="true"]::before,
  .chip[aria-pressed="true"]::before {
    content: "";
    position: absolute;
    inset: 0;
    background: var(--card-accent);
    opacity: 0.14;
  }

  .chip > * {
    position: relative;
  }

  .chip:hover {
    background: color-mix(in srgb, var(--primary-text-color, #212121) 5%, transparent);
  }

  .dialog-content {
    flex: 1;
    overflow-y: auto;
    padding: var(--ha-space-6, 24px);
    overscroll-behavior: contain;
  }

  .dialog-content > :first-child {
    margin-top: 0;
  }

  @media (max-width: 870px), (max-height: 500px) {
    dialog {
      width: 100vw;
      max-width: 100vw;
      margin: auto 0 0;
      height: 85dvh;
      max-height: 90dvh;
      border-radius: var(--ha-border-radius-2xl, 20px) var(--ha-border-radius-2xl, 20px) 0 0;
      padding-bottom: env(safe-area-inset-bottom, 0px);
    }
    .dialog-content {
      padding: var(--ha-space-4, 16px);
    }
    .dialog-header {
      padding: var(--ha-space-4, 16px) var(--ha-space-4, 16px) var(--ha-space-2, 8px);
    }
    .dialog-tabs {
      padding: var(--ha-space-1, 4px) var(--ha-space-4, 16px) var(--ha-space-3, 12px);
    }
    @keyframes dialog-in {
      from {
        transform: translateY(40px);
        opacity: 0;
      }
    }
  }

  /* ---------------------------------------------------------- sheet interior */
  .mt-summary {
    position: relative;
    display: flex;
    align-items: center;
    gap: var(--ha-space-4, 16px);
    padding: var(--ha-space-4, 16px);
    border-radius: var(--ha-border-radius-lg, 12px);
    overflow: hidden;
    --tone: var(--card-accent);
  }

  .mt-summary.ok {
    --tone: var(--success-color, #43a047);
  }

  .mt-summary.warning {
    --tone: var(--warning-color, #ffa600);
  }

  .mt-summary::before {
    content: "";
    position: absolute;
    inset: 0;
    background: var(--tone);
    opacity: 0.1;
    pointer-events: none;
  }

  .mt-summary > * {
    position: relative;
  }

  .mt-summary-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    font-size: var(--ha-font-size-s, 12px);
    line-height: 16px;
  }

  .mt-summary-title {
    font-size: var(--ha-font-size-l, 16px);
    font-weight: var(--ha-font-weight-medium, 500);
    line-height: 22px;
    font-variant-numeric: tabular-nums;
  }

  .group {
    margin-top: var(--ha-space-4, 16px);
  }

  .group-title {
    margin: 0 0 var(--ha-space-1, 4px);
    font-size: var(--ha-font-size-s, 12px);
    font-weight: var(--ha-font-weight-medium, 500);
    letter-spacing: 0.4px;
    text-transform: uppercase;
    color: var(--secondary-text-color, #727272);
  }

  .group-rows {
    display: flex;
    flex-direction: column;
  }

  .row {
    display: flex;
    align-items: center;
    gap: var(--ha-space-3, 12px);
    min-height: 44px;
    border-bottom: 1px solid var(--divider-color, rgba(0, 0, 0, 0.12));
  }

  .group-rows > .row:last-child {
    border-bottom: none;
  }

  .row.total-row .row-name,
  .row.total-row .row-value {
    font-weight: var(--ha-font-weight-medium, 500);
    color: var(--primary-text-color, #212121);
  }

  .row-head {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: var(--ha-space-3, 12px);
  }

  .row-icon {
    flex: none;
    color: var(--state-icon-color, #44739e);
    --mdc-icon-size: 20px;
  }

  .row-stack {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .row-name {
    font-size: var(--ha-font-size-m, 14px);
    line-height: 20px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .row-sub {
    font-size: var(--ha-font-size-s, 12px);
    line-height: 16px;
    color: var(--secondary-text-color, #727272);
    font-variant-numeric: tabular-nums;
  }

  .row-value {
    flex: none;
    text-align: end;
    font-size: var(--ha-font-size-m, 14px);
    font-variant-numeric: tabular-nums;
    color: var(--secondary-text-color, #727272);
    white-space: nowrap;
  }

  .row-value.strong {
    color: var(--primary-text-color, #212121);
    font-weight: var(--ha-font-weight-medium, 500);
  }

  .compare-table {
    width: 100%;
    border-collapse: collapse;
    font-size: var(--ha-font-size-m, 14px);
    font-variant-numeric: tabular-nums;
    margin-top: var(--ha-space-1, 4px);
  }

  .compare-table th {
    text-align: start;
    font-size: var(--ha-font-size-s, 12px);
    font-weight: var(--ha-font-weight-medium, 500);
    color: var(--secondary-text-color, #727272);
    padding: 8px 4px;
    border-bottom: 1px solid var(--divider-color, rgba(0, 0, 0, 0.12));
  }

  .compare-table th.num,
  .compare-table td.num {
    text-align: end;
    white-space: nowrap;
  }

  .compare-table td {
    padding: 10px 4px;
    border-bottom: 1px solid var(--divider-color, rgba(0, 0, 0, 0.1));
  }

  .compare-table tr.sub td {
    padding-top: 6px;
    padding-bottom: 6px;
    font-size: var(--ha-font-size-s, 12px);
    color: var(--secondary-text-color, #727272);
  }

  .compare-table tr.sub td:first-child {
    padding-inline-start: 14px;
  }

  .compare-table tr.total td {
    font-weight: var(--ha-font-weight-medium, 500);
    color: var(--primary-text-color, #212121);
    border-bottom: none;
  }

  /* Simulator controls inside dialog */
  .sim-panel {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 14px;
    border-radius: var(--ha-border-radius-lg, 12px);
    border: 1px solid var(--divider-color, rgba(0, 0, 0, 0.12));
    margin-top: var(--ha-space-4, 16px);
  }

  .sim-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
  }

  .sim-kwh-val {
    font-size: var(--ha-font-size-xl, 20px);
    font-weight: var(--ha-font-weight-medium, 500);
    font-variant-numeric: tabular-nums;
    color: var(--card-accent);
  }

  .sim-slider {
    width: 100%;
    accent-color: var(--card-accent);
    height: 24px;
    cursor: pointer;
  }

  .sim-presets {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .sim-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding-top: 6px;
    border-top: 1px solid var(--divider-color, rgba(0, 0, 0, 0.1));
  }

  .sim-select {
    font: inherit;
    font-size: var(--ha-font-size-m, 14px);
    color: var(--primary-text-color, #212121);
    background: var(--card-background-color, #ffffff);
    border: 1px solid var(--divider-color, rgba(127, 127, 127, 0.35));
    border-radius: var(--ha-border-radius-md, 8px);
    padding: 6px 10px;
  }

  .calib-badge {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: var(--ha-font-size-s, 12px);
    color: var(--success-color, #43a047);
    margin-top: 4px;
  }

  @media (prefers-reduced-motion: reduce) {
    * {
      animation-duration: 1ms !important;
      transition-duration: 1ms !important;
    }
  }
`;

// ---------------------------------------------------------------------------
// Main Card Element: custom:alperia-bill-estimate-card
// ---------------------------------------------------------------------------
class AlperiaBillEstimateCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._config = {};
    this._hass = null;
    this._viewMode = "projected";
    this._activeSheet = null;
    this._simKwh = null;
    this._simMonth = null;
    this._lastSig = "";
    this._bound = false;
    this._entityMap = {};
    this._deviceName = "";
    this._anyEntityId = "";
    this._restoredCount = 0;
  }

  static getConfigElement() {
    return document.createElement(EDITOR_TAG);
  }

  static getStubConfig(hass) {
    const deviceId = AlperiaBillEstimateCard._findFirstAlperiaDevice(hass);
    return {
      type: `custom:${CARD_TAG}`,
      ...(deviceId ? { device_id: deviceId } : {}),
      default_view: "projected",
      include_canone_tv: "auto",
    };
  }

  static _findFirstAlperiaDevice(hass) {
    if (!hass) return "";
    if (hass.entities) {
      for (const entry of Object.values(hass.entities)) {
        if (entry && entry.platform === INTEGRATION_DOMAIN && entry.device_id) {
          return entry.device_id;
        }
      }
    }
    if (hass.devices) {
      for (const dev of Object.values(hass.devices)) {
        if (dev && dev.manufacturer === "Alperia" && dev.id) {
          return dev.id;
        }
      }
    }
    return "";
  }

  setConfig(config) {
    if (!config) throw new Error("Invalid configuration");
    const view = config.default_view === "accrued" ? "accrued" : "projected";
    const changedView = this._config?.default_view !== config.default_view;
    this._config = {
      ...config,
      default_view: view,
      include_canone_tv: config.include_canone_tv || "auto",
    };
    if (changedView) this._viewMode = view;
    this._lastSig = "";
    if (this._hass) this._update(true);
  }

  getCardSize() {
    return this._config?.compact ? 6 : 8;
  }

  getGridOptions() {
    return {
      columns: 12,
      min_columns: 6,
      rows: "auto",
    };
  }

  set hass(hass) {
    this._hass = hass;
    this._update(false);
  }

  _resolvePalette() {
    const dark = Boolean(this._hass?.themes?.darkMode);
    let accentRaw = "";
    const cs = typeof getComputedStyle === "function" ? getComputedStyle(this) : null;
    const cfgColor = (this._config.color || "").trim();
    if (cfgColor && (cfgColor.startsWith("#") || cfgColor.startsWith("rgb"))) {
      accentRaw = cfgColor;
    } else if (cs) {
      if (cfgColor && cfgColor !== "state" && cfgColor !== "primary" && /^[a-z-]+$/.test(cfgColor)) {
        accentRaw = cs.getPropertyValue(`--${cfgColor}-color`);
      } else if (cfgColor === "primary") {
        accentRaw = cs.getPropertyValue("--primary-color");
      }
      if (!accentRaw.trim()) {
        accentRaw = cs.getPropertyValue("--energy-grid-consumption-color");
      }
    }
    const base = parseColor(accentRaw || "#488fc2");
    const alt = parseColor(
      cs?.getPropertyValue("--energy-grid-return-color") || "#8353d1",
      [131, 83, 209]
    );
    const warn = parseColor(
      cs?.getPropertyValue("--warning-color") || "#ffa600",
      [255, 166, 0]
    );
    return {
      base,
      usage: labShade(base, 0, dark),
      fixed: labShade(base, 1, dark),
      power: labShade(base, 2, dark),
      taxes: alt,
      tv: warn,
    };
  }

  _resolveDeviceEntities() {
    const hass = this._hass;
    const map = {};
    if (!hass) return { map, deviceId: "", deviceName: "" };

    let deviceId = this._config.device_id || "";
    if (!deviceId) deviceId = AlperiaBillEstimateCard._findFirstAlperiaDevice(hass);

    const dev = deviceId && hass.devices ? hass.devices[deviceId] : null;
    const deviceName = dev?.name_by_user || dev?.name || "";
    // An entity of the device for more-info when nothing is usable, and how many
    // were left restored (the integration did not load)
    let anyEntityId = "";
    let restoredCount = 0;

    if (deviceId && hass.entities) {
      for (const [eid, entry] of Object.entries(hass.entities)) {
        if (!entry || entry.device_id !== deviceId) continue;
        const stateObj = hass.states?.[eid];
        const key = entry.translation_key || KNOWN_KEYS.find((k) => eid.endsWith(`_${k}`));
        if (!anyEntityId || key === "effective_kwh_cost") anyEntityId = eid;
        if (stateObj?.attributes?.restored === true) {
          restoredCount++;
          continue;
        }
        if (!key) continue;
        const existing = map[key];
        if (!existing || (!isUsableState(existing.stateObj) && isUsableState(stateObj))) {
          map[key] = { entityId: eid, stateObj };
        }
      }
    }
    return { map, deviceId, deviceName, anyEntityId, restoredCount };
  }

  // "ok"; "offline" when the estimate entities are unavailable or were left
  // restored because the integration did not load; "waiting" when they are only
  // unknown (first update still pending)
  _dataState() {
    const items = KNOWN_KEYS.map((k) => this._entityMap[k]).filter(Boolean);
    if (items.length === 0) return this._restoredCount > 0 ? "offline" : "ok";
    if (items.some((e) => isUsableState(e.stateObj))) return "ok";
    return items.some((e) => !e.stateObj || e.stateObj.state === "unavailable") ? "offline" : "waiting";
  }

  _computeSignature(map, deviceName) {
    const hass = this._hass;
    const now = getZonedNow(hass);
    const energyEid = this._config.energy_entity || "";
    const energySt = energyEid ? hass?.states?.[energyEid] : null;
    // The open sheet is not part of the signature: opening or closing it redraws
    // only the dialog, and the first hass update after that must not redraw again.
    const parts = [
      this._viewMode,
      this._config.title || "",
      this._config.subtitle || "",
      this._config.icon || "",
      this._config.color || "",
      this._config.include_canone_tv || "auto",
      String(Boolean(this._config.compact)),
      deviceName,
      `${now.year}-${now.month}-${now.day}-${now.hour}`,
      `${energyEid}:${energySt?.state ?? ""}:${energySt?.last_updated ?? ""}`,
      hass?.locale?.language || hass?.language || "",
      hass?.locale?.number_format || "",
      String(Boolean(hass?.themes?.darkMode)),
      hass?.themes?.theme || "",
      String(hass?.user?.is_admin !== false),
      `restored:${this._restoredCount}`,
    ];
    for (const k of KNOWN_KEYS) {
      const item = map[k];
      if (!item) continue;
      const st = item.stateObj;
      parts.push(`${k}:${st?.state ?? ""}:${st?.last_updated ?? ""}`);
    }
    return parts.join("|");
  }

  _update(force) {
    if (!this._hass || !this.shadowRoot) return;
    const { map, deviceName, anyEntityId, restoredCount } = this._resolveDeviceEntities();
    this._entityMap = map;
    this._deviceName = deviceName;
    this._anyEntityId = anyEntityId || "";
    this._restoredCount = restoredCount || 0;

    const sig = this._computeSignature(map, deviceName);
    if (!force && sig === this._lastSig) return;
    this._lastSig = sig;
    this._render();
  }

  _getState(key) {
    return this._entityMap[key]?.stateObj || null;
  }

  _openMoreInfo(keyOrEntityId) {
    const eid = this._entityMap[keyOrEntityId]?.entityId || keyOrEntityId;
    if (!eid) return;
    fireEvent(this, "hass-more-info", { entityId: eid });
  }

  _openSheet(sheetId) {
    this._activeSheet = sheetId;
    const ctx = this._computeContext();
    if (this._simKwh === null) {
      this._simKwh = Math.max(10, r0(ctx.projectedKwh || ctx.fallbackKwh || 150));
    }
    if (this._simMonth === null) {
      this._simMonth = ctx.now.month;
    }
    this._renderSheet();
    const dialog = this.shadowRoot?.getElementById("sheet-dialog");
    if (dialog && !dialog.open) dialog.showModal();
  }

  _closeSheet() {
    this._activeSheet = null;
    const dialog = this.shadowRoot?.getElementById("sheet-dialog");
    if (dialog && dialog.open) dialog.close();
  }

  _ensureShell() {
    if (this._bound) return;
    this._bound = true;
    this.shadowRoot.innerHTML = `
      <style>${CARD_STYLES}</style>
      <ha-card>
        <div class="card" id="root"></div>
      </ha-card>
      <dialog id="sheet-dialog" closedby="any" aria-labelledby="sheet-title">
        <div class="dialog-header">
          <h2 class="dialog-title" id="sheet-title"></h2>
          <button type="button" class="icon-button" id="sheet-close-btn" aria-label="Close">
            <ha-icon icon="mdi:close"></ha-icon>
          </button>
        </div>
        <div class="dialog-tabs" id="sheet-tabs" role="tablist"></div>
        <div class="dialog-content" id="sheet-content"></div>
      </dialog>
    `;

    const dialog = this.shadowRoot.getElementById("sheet-dialog");
    const closeBtn = this.shadowRoot.getElementById("sheet-close-btn");
    closeBtn.addEventListener("click", () => this._closeSheet());
    dialog.addEventListener("close", () => {
      this._activeSheet = null;
    });

    if (typeof HTMLDialogElement !== "undefined" && !("closedBy" in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const isOutside = (ev) => {
        const r = dialog.getBoundingClientRect();
        return ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom;
      };
      dialog.addEventListener("pointerdown", (ev) => {
        pressedOutside = isOutside(ev);
      });
      dialog.addEventListener("pointerup", (ev) => {
        if (pressedOutside && isOutside(ev)) this._closeSheet();
        pressedOutside = false;
      });
    }

    const handleAction = (ev) => {
      const btn = ev.target.closest("[data-action]");
      if (!btn) return;
      const action = btn.dataset.action;
      if (action === "more-info") {
        this._openMoreInfo(btn.dataset.key);
      } else if (action === "view") {
        const nextView = btn.dataset.view;
        if (nextView && nextView !== this._viewMode) {
          this._viewMode = nextView;
          // Recompute the signature, so the next hass update does not redraw again
          this._update(true);
        }
      } else if (action === "sheet") {
        const sheetId = btn.dataset.sheet;
        if (sheetId) this._openSheet(sheetId);
      } else if (action === "sim-preset") {
        const v = Number(btn.dataset.kwh);
        if (!Number.isNaN(v)) {
          this._simKwh = v;
          this._renderSheet();
        }
      } else if (action === "sim-reset") {
        const ctx = this._computeContext();
        this._simKwh = Math.max(10, r0(ctx.projectedKwh || ctx.fallbackKwh || 150));
        this._simMonth = ctx.now.month;
        this._renderSheet();
      } else if (action === "setup") {
        const url = btn.dataset.url || URL_SETUP;
        if (typeof history !== "undefined") {
          history.pushState(null, "", url);
          window.dispatchEvent(new Event("location-changed"));
        }
      }
    };

    const contentEl = this.shadowRoot.getElementById("sheet-content");
    contentEl.addEventListener("input", (ev) => {
      if (ev.target?.id === "sim-kwh-slider") {
        this._simKwh = Number(ev.target.value);
        this._updateSimulatorOutput();
      }
    });
    contentEl.addEventListener("change", (ev) => {
      if (ev.target?.id === "sim-month-select") {
        this._simMonth = Number(ev.target.value);
        this._renderSheet();
      }
    });

    this.shadowRoot.getElementById("root").addEventListener("click", handleAction);
    this.shadowRoot.getElementById("sheet-tabs").addEventListener("click", handleAction);
    contentEl.addEventListener("click", handleAction);
  }

  _computeContext() {
    const hass = this._hass;
    const now = getZonedNow(hass);
    const model = extractTariffModel(this._entityMap);
    const tvMode = this._config.include_canone_tv || "auto";

    // Fallback historical monthly kWh (same month last year -> monthly history average -> last bill)
    const consState = this._getState("last_billed_consumption");
    const history = Array.isArray(consState?.attributes?.monthly_history)
      ? consState.attributes.monthly_history
      : [];
    let historyMonthlyKwh = null;
    const sameMonthHist = history.find(
      (m) => Number(m.month_num) === now.month && Number(m.total_kwh) > 0
    );
    if (sameMonthHist) {
      historyMonthlyKwh = Number(sameMonthHist.total_kwh);
    } else if (history.length > 0) {
      const valid = history.map((m) => Number(m.total_kwh || 0)).filter((v) => v > 0);
      if (valid.length > 0) {
        historyMonthlyKwh = valid.reduce((a, b) => a + b, 0) / valid.length;
      }
    }
    const lastBilledMonthKwh =
      numState(consState) !== null ? numState(consState) / (model.sourceMonths || 1) : null;
    const fallbackKwh = historyMonthlyKwh ?? lastBilledMonthKwh ?? 150;

    // Live monthly kWh sensor reading
    const energyEid = (this._config.energy_entity || "").trim();
    const energyState = energyEid ? hass?.states?.[energyEid] || null : null;
    const liveKwh = energyState ? readEnergyKwh(energyState) : null;
    const hasConfiguredSensor = Boolean(energyEid);
    const hasLiveSensor = liveKwh !== null && liveKwh >= 0;

    // Elapsed time in current month
    const elapsedDays = Math.max(0, now.day - 1 + (now.hour + now.minute / 60) / 24);
    const progressPct = Math.min(100, Math.max(0, (elapsedDays / now.daysInMonth) * 100));

    let accruedKwh = fallbackKwh;
    let projectedKwh = fallbackKwh;
    let dailyPace = fallbackKwh / now.daysInMonth;
    let earlyMonthFallback = false;

    if (hasLiveSensor) {
      accruedKwh = liveKwh;
      if (elapsedDays >= 0.5 && liveKwh > 0) {
        dailyPace = liveKwh / elapsedDays;
        projectedKwh = dailyPace * now.daysInMonth;
      } else {
        // First 12 hours of the month: avoid noisy extrapolation
        earlyMonthFallback = true;
        projectedKwh = Math.max(liveKwh, fallbackKwh);
        dailyPace = projectedKwh / now.daysInMonth;
      }
    }

    const accruedBill = computeBillEstimate(accruedKwh, now.month, model, {
      months: 1,
      tvMode,
    });
    const projectedBill = computeBillEstimate(projectedKwh, now.month, model, {
      months: 1,
      tvMode,
    });

    const avgMonthlyBill = numState(this._getState("average_monthly_bill"));
    const lastInvoiceAmount = numState(this._getState("last_invoice_amount"));
    // The estimate covers one month: compare it with one month of the last bill
    const lastInvoiceMonthly =
      lastInvoiceAmount !== null ? r2(lastInvoiceAmount / (model.sourceMonths || 1)) : null;

    return {
      now,
      model,
      tvMode,
      energyEid,
      hasConfiguredSensor,
      hasLiveSensor,
      earlyMonthFallback,
      elapsedDays,
      progressPct,
      dailyPace,
      fallbackKwh,
      accruedKwh,
      projectedKwh,
      accruedBill,
      projectedBill,
      avgMonthlyBill,
      lastInvoiceAmount,
      lastInvoiceMonthly,
    };
  }

  _buildSegments(bill, palette, t) {
    const segs = [
      { key: "usage", label: t.seg_usage, value: bill.quota_consumi, color: rgbCss(palette.usage) },
      { key: "fixed", label: t.seg_fixed, value: bill.quota_fissa, color: rgbCss(palette.fixed) },
      { key: "power", label: t.seg_power, value: bill.quota_potenza, color: rgbCss(palette.power) },
      { key: "taxes", label: t.seg_taxes, value: bill.imposte, color: rgbCss(palette.taxes) },
    ];
    if (bill.canone_tv > 0) {
      segs.push({ key: "tv", label: t.seg_tv, value: bill.canone_tv, color: rgbCss(palette.tv) });
    }
    return segs;
  }

  // -------------------------------------------------------------------------
  // Main Card Render
  // -------------------------------------------------------------------------
  _render() {
    this._ensureShell();
    const hass = this._hass;
    const t = getStrings(hass);
    const root = this.shadowRoot.getElementById("root");
    const palette = this._resolvePalette();
    this.style.setProperty("--card-accent", rgbCss(palette.base));

    const hasAnyEntity = Object.keys(this._entityMap).length > 0;
    if (!hasAnyEntity && !this._restoredCount) {
      const isAdmin = hass?.user?.is_admin !== false;
      const hasIntegration = Object.values(hass?.entities || {}).some(
        (e) => e?.platform === INTEGRATION_DOMAIN
      );
      const targetUrl = hasIntegration ? URL_INTEGRATION : URL_SETUP;
      root.innerHTML = `
        <div class="tile" style="--tile-color:var(--state-inactive-color, #9e9e9e)">
          <div class="tile-main">
            <div class="tile-icon"><ha-icon icon="mdi:receipt-text-clock-outline" aria-hidden="true"></ha-icon></div>
            <div class="tile-info">
              <span class="primary">${escapeHtml(this._config.title || t.setup_title)}</span>
              <span class="secondary">${escapeHtml(isAdmin ? t.setup_hint : t.ask_admin)}</span>
            </div>
          </div>
          ${isAdmin ? `<button type="button" class="text-button" data-action="setup" data-url="${targetUrl}">${escapeHtml(t.setup_action)}</button>` : ""}
        </div>
      `;
      return;
    }

    const dataState = this._dataState();
    if (dataState !== "ok") {
      this._renderUnavailable(root, t, dataState);
      return;
    }

    const ctx = this._computeContext();
    const isProjected = this._viewMode === "projected";
    const activeBill = isProjected ? ctx.projectedBill : ctx.accruedBill;
    const activeKwh = isProjected ? ctx.projectedKwh : ctx.accruedKwh;

    const title = (this._config.title || "").trim() || t.default_title;
    const defaultSubtitle = `${fmtMonthName(hass, ctx.now.month)} ${ctx.now.year}`;
    const subtitle = (this._config.subtitle || "").trim() || defaultSubtitle;
    const iconName = this._config.icon || "mdi:receipt-text-clock-outline";

    const headerActionKey = ctx.hasLiveSensor ? ctx.energyEid : "effective_kwh_cost";
    const headerHtml = `
      <div class="tile" style="--tile-color:var(--card-accent)">
        <button type="button" class="tile-main" data-action="more-info" data-key="${escapeHtml(headerActionKey)}">
          <div class="tile-icon">
            <ha-icon icon="${escapeHtml(iconName)}" aria-hidden="true"></ha-icon>
          </div>
          <div class="tile-info">
            <span class="primary">${escapeHtml(title)}</span>
            <span class="secondary">${escapeHtml(subtitle)}</span>
          </div>
        </button>
      </div>
    `;

    // Contextual notice banner (missing tariffs or unconfigured/unavailable sensor)
    let noticeHtml = "";
    if (ctx.model.source === "fallback") {
      noticeHtml = `
        <div class="alert warning" role="status">
          <ha-icon icon="mdi:file-alert-outline" aria-hidden="true"></ha-icon>
          <div class="alert-text">
            <div class="alert-title">${escapeHtml(t.no_tariffs_title)}</div>
            <div>${escapeHtml(t.no_tariffs_text)}</div>
          </div>
        </div>
      `;
    } else if (!ctx.hasConfiguredSensor) {
      noticeHtml = `
        <div class="alert" role="status">
          <ha-icon icon="mdi:information-outline" aria-hidden="true"></ha-icon>
          <div class="alert-text">${escapeHtml(t.no_sensor_banner)}</div>
        </div>
      `;
    } else if (!ctx.hasLiveSensor) {
      noticeHtml = `
        <div class="alert warning" role="status">
          <ha-icon icon="mdi:alert-circle-outline" aria-hidden="true"></ha-icon>
          <div class="alert-text">${escapeHtml(t.sensor_unavailable_banner)}</div>
        </div>
      `;
    }

    // Segmented switcher (top, right above hero stage)
    const segmentedHtml = `
      <div class="segmented" role="radiogroup" aria-label="${escapeHtml(title)}">
        <button type="button" class="option" role="radio" aria-checked="${isProjected ? "true" : "false"}" data-action="view" data-view="projected">
          <ha-icon icon="mdi:chart-timeline-variant" aria-hidden="true"></ha-icon>
          <span>${escapeHtml(t.view_projected)}</span>
        </button>
        <button type="button" class="option" role="radio" aria-checked="${!isProjected ? "true" : "false"}" data-action="view" data-view="accrued">
          <ha-icon icon="mdi:cash-clock" aria-hidden="true"></ha-icon>
          <span>${escapeHtml(t.view_accrued)}</span>
        </button>
      </div>
    `;

    // Hero estimate stage (Amount + ARERA SVG Donut + Month progress + Split bar)
    const segs = this._buildSegments(activeBill, palette, t);
    const segSum = segs.reduce((a, s) => a + Math.max(0, Number(s.value)), 0);
    const kwhSubTemplate = !ctx.hasLiveSensor
      ? t.history_kwh_sub
      : isProjected
        ? t.estimated_kwh_sub
        : t.accrued_kwh_sub;
    const kwhSub = kwhSubTemplate.replace("{kwh}", fmtNum(hass, activeKwh, 0));
    const unitCostStr =
      activeBill.costo_medio_kwh !== null
        ? `${fmtNum(hass, activeBill.costo_medio_kwh, 2, 2)} ${t.per_kwh_short}`
        : "-";

    const monthHtml = this._monthHtml(ctx, t, true);

    const compareRef = ctx.avgMonthlyBill ?? ctx.lastInvoiceMonthly;
    const compareLabel =
      ctx.avgMonthlyBill !== null ? t.vs_avg : ctx.model.sourceMonths > 1 ? t.vs_last_month : t.vs_last;
    let compareHtml = "";
    if (compareRef !== null) {
      const diff = activeBill.totale_da_pagare - compareRef;
      const pctDiff = compareRef > 0 ? Math.round((diff / compareRef) * 100) : null;
      const pctSign = pctDiff !== null && pctDiff > 0 ? "+" : "";
      const pctStr = pctDiff !== null ? ` (${pctSign}${pctDiff}%)` : "";
      let deltaCls = "";
      if (pctDiff !== null) {
        if (pctDiff >= 15) deltaCls = "err";
        else if (pctDiff >= 5) deltaCls = "warn";
        else if (isProjected && pctDiff <= -5) deltaCls = "ok";
      }
      compareHtml = `<span class="hero-subline">${escapeHtml(compareLabel)}: <span class="hero-delta ${deltaCls}">${escapeHtml(`${fmtSignedMoney(hass, diff)}${pctStr}`)}</span></span>`;
    }

    const stageHtml = `
      <div class="stage-wrap">
        <div class="hero-row">
          <div class="hero-main">
            <span class="hero-amount">
              <span class="number">${escapeHtml(fmtNum(hass, activeBill.totale_da_pagare, 2, 2))}</span>
              <span class="unit">€</span>
            </span>
            <div class="hero-meta">
              <span>${escapeHtml(kwhSub)}</span>
              <span class="sep" aria-hidden="true">·</span>
              <strong>${escapeHtml(unitCostStr)}</strong>
            </div>
            ${
              ctx.earlyMonthFallback && isProjected
                ? `<span class="hero-subline">${escapeHtml(t.early_month_hint)}</span>`
                : compareHtml
            }
          </div>
          ${monthHtml}
        </div>
        <div class="split-block">
          <div class="split-bar" aria-hidden="true">
            ${segs
              .filter((s) => s.value > 0)
              .map((s) => `<span style="flex-grow:${s.value};background:${s.color}"></span>`)
              .join("")}
          </div>
          <div class="legend-strip">
            ${segs
              .filter((s) => s.value > 0)
              .map((s) => {
                const pct = segSum > 0 ? Math.round((s.value / segSum) * 100) : 0;
                return `
                  <span class="legend-item">
                    <span class="dot" style="background:${s.color}"></span>
                    <span>${escapeHtml(s.label)}</span>
                    <span class="pct">${pct}%</span>
                  </span>
                `;
              })
              .join("")}
          </div>
        </div>
      </div>
    `;

    // 2x2 Quick Breakdown Tiles (hidden in compact mode)
    const vatPct = Math.round(ctx.model.vatRate * 100);
    let fourthTileHtml = "";
    if (activeBill.canone_tv > 0) {
      fourthTileHtml = `
        <button type="button" class="quick-item" data-action="sheet" data-sheet="scontrino">
          <span class="quick-label">${escapeHtml(t.tile_tv)}</span>
          <div class="quick-row">
            <span class="quick-value">${escapeHtml(fmtMoney(hass, activeBill.canone_tv))}</span>
            <span class="quick-sub">${escapeHtml(t.tile_tv_months)}</span>
          </div>
        </button>
      `;
    } else if (ctx.avgMonthlyBill !== null) {
      const diff = activeBill.totale_da_pagare - ctx.avgMonthlyBill;
      const cls = diff > 2 ? "warn" : diff < -2 ? "ok" : "";
      fourthTileHtml = `
        <button type="button" class="quick-item" data-action="more-info" data-key="average_monthly_bill">
          <span class="quick-label">${escapeHtml(t.tile_avg_compare)}</span>
          <div class="quick-row">
            <span class="quick-value">${escapeHtml(fmtMoney(hass, ctx.avgMonthlyBill))}</span>
            <span class="quick-sub ${cls}">${escapeHtml(fmtSignedMoney(hass, diff))}</span>
          </div>
        </button>
      `;
    } else {
      fourthTileHtml = `
        <button type="button" class="quick-item" data-action="more-info" data-key="last_invoice_amount">
          <span class="quick-label">${escapeHtml(t.tile_last_bill)}</span>
          <div class="quick-row">
            <span class="quick-value">${ctx.lastInvoiceAmount !== null ? escapeHtml(fmtMoney(hass, ctx.lastInvoiceAmount)) : "-"}</span>
            <span class="quick-sub">${escapeHtml(t.tile_tv_exempt)}</span>
          </div>
        </button>
      `;
    }

    const quickHtml = this._config.compact
      ? ""
      : `
        <div class="quick">
          <button type="button" class="quick-item" data-action="sheet" data-sheet="scontrino">
            <span class="quick-label">${escapeHtml(t.tile_usage)}</span>
            <div class="quick-row">
              <span class="quick-value">${escapeHtml(fmtMoney(hass, activeBill.quota_consumi))}</span>
              <span class="quick-sub">${escapeHtml(fmtNum(hass, activeBill.kwh, 0))} kWh</span>
            </div>
          </button>
          <button type="button" class="quick-item" data-action="sheet" data-sheet="tariffe">
            <span class="quick-label">${escapeHtml(t.tile_fixed_power)}</span>
            <div class="quick-row">
              <span class="quick-value">${escapeHtml(fmtMoney(hass, activeBill.fissi_totali))}</span>
              <span class="quick-sub">${escapeHtml(t.tile_fixed_sub)}</span>
            </div>
          </button>
          <button type="button" class="quick-item" data-action="sheet" data-sheet="scontrino">
            <span class="quick-label">${escapeHtml(t.tile_taxes)}</span>
            <div class="quick-row">
              <span class="quick-value">${escapeHtml(fmtMoney(hass, activeBill.imposte))}</span>
              <span class="quick-sub">${escapeHtml(t.tile_vat_sub.replace("{vat}", String(vatPct)))}</span>
            </div>
          </button>
          ${fourthTileHtml}
        </div>
      `;

    // Bottom 3-button menu bar (Receipt, Simulator, Tariffs)
    const menuHtml = `
      <div class="menu">
        ${SHEETS.map(
          (s) => `
          <button type="button" class="menu-item" data-action="sheet" data-sheet="${s.id}">
            <ha-icon icon="${s.icon}" aria-hidden="true"></ha-icon>
            <span>${escapeHtml(t[s.key])}</span>
          </button>
        `
        ).join("")}
      </div>
    `;

    root.innerHTML = `${headerHtml}${noticeHtml}${segmentedHtml}${stageHtml}${quickHtml}${menuHtml}`;

    if (this._activeSheet === "simulatore") {
      // Keep the slider and the month select: a state change must not end a drag
      this._updateSimulatorOutput();
    } else if (this._activeSheet) {
      this._renderSheet();
    }
  }

  // Month ring (days elapsed) with the daily pace under it; tap opens the kWh sensor
  _monthHtml(ctx, t, showPace) {
    const hass = this._hass;
    const paceStr = t.daily_pace.replace("{rate}", fmtNum(hass, ctx.dailyPace, 1));
    const monthLabel = `${t.month_progress}: ${t.month_progress_label
      .replace("{day}", String(ctx.now.day))
      .replace("{total}", String(ctx.now.daysInMonth))
      .replace("{pct}", String(Math.round(ctx.progressPct)))
      .replace("{rate}", showPace ? paceStr : "")
      .replace(/,\s*$/, "")}`;
    const monthKey = ctx.hasConfiguredSensor ? ctx.energyEid : "last_billed_consumption";
    return `
      <button type="button" class="month" data-action="more-info" data-key="${escapeHtml(monthKey)}" aria-label="${escapeHtml(monthLabel)}">
        ${ringHtml(
          ctx.progressPct,
          76,
          7,
          `<span class="ring-day">${escapeHtml(String(ctx.now.day))}</span>
           <span class="ring-total">${escapeHtml(t.ring_of_days.replace("{total}", String(ctx.now.daysInMonth)))}</span>`
        )}
        ${showPace ? `<span class="month-pace">${escapeHtml(paceStr)}</span>` : ""}
      </button>
    `;
  }

  // -------------------------------------------------------------------------
  // Alperia data unavailable: no estimate in euro, only what is still true
  // (the live kWh sensor and the days of the month)
  // -------------------------------------------------------------------------
  _renderUnavailable(root, t, state) {
    const hass = this._hass;
    if (this._activeSheet) this._closeSheet();
    const ctx = this._computeContext();
    const isAdmin = hass?.user?.is_admin !== false;
    const offline = state === "offline";

    const title = (this._config.title || "").trim() || t.default_title;
    const subtitle = (this._config.subtitle || "").trim() || (offline ? t.unavailable : t.waiting_short);
    const iconName = this._config.icon || "mdi:receipt-text-clock-outline";
    const infoEid = this._entityMap.effective_kwh_cost?.entityId || this._anyEntityId;
    const tileInner = `
      <div class="tile-icon">
        <ha-icon icon="${escapeHtml(iconName)}" aria-hidden="true"></ha-icon>
      </div>
      <div class="tile-info">
        <span class="primary">${escapeHtml(title)}</span>
        <span class="secondary">${escapeHtml(subtitle)}</span>
      </div>
    `;
    const headerHtml = `
      <div class="tile" style="--tile-color:var(--state-unavailable-color, var(--disabled-text-color, #bdbdbd))">
        ${
          infoEid
            ? `<button type="button" class="tile-main" data-action="more-info" data-key="${escapeHtml(infoEid)}">${tileInner}</button>`
            : `<div class="tile-main">${tileInner}</div>`
        }
      </div>
    `;

    const alertHtml = `
      <div class="alert ${offline ? "warning" : ""}" role="status">
        <ha-icon icon="${offline ? "mdi:cloud-off-outline" : "mdi:timer-sand"}" aria-hidden="true"></ha-icon>
        <div class="alert-text">
          <div class="alert-title">${escapeHtml(offline ? t.offline_title : t.waiting_title)}</div>
          <div>${escapeHtml(offline ? t.offline_text : t.waiting_text)}</div>
        </div>
        ${
          offline && isAdmin
            ? `<button type="button" class="text-button" data-action="setup" data-url="${URL_INTEGRATION}">${escapeHtml(t.open_integration)}</button>`
            : ""
        }
      </div>
    `;

    const stageHtml = ctx.hasLiveSensor
      ? `
        <div class="stage-wrap">
          <div class="hero-row">
            <div class="hero-main">
              <span class="hero-amount">
                <span class="number">${escapeHtml(fmtNum(hass, ctx.accruedKwh, 0))}</span>
                <span class="unit">kWh</span>
              </span>
              <div class="hero-meta"><span>${escapeHtml(t.offline_kwh_sub)}</span></div>
            </div>
            ${this._monthHtml(ctx, t, !ctx.earlyMonthFallback)}
          </div>
        </div>
      `
      : "";

    root.innerHTML = `${headerHtml}${alertHtml}${stageHtml}`;
  }

  // -------------------------------------------------------------------------
  // Tabbed Sheet Dialog (Receipt, Simulator, Tariffs)
  // -------------------------------------------------------------------------
  _renderSheet() {
    if (!this._activeSheet || !this._hass) return;
    const t = getStrings(this._hass);
    const palette = this._resolvePalette();
    const ctx = this._computeContext();
    const titleEl = this.shadowRoot.getElementById("sheet-title");
    const closeBtn = this.shadowRoot.getElementById("sheet-close-btn");
    const tabsEl = this.shadowRoot.getElementById("sheet-tabs");
    const contentEl = this.shadowRoot.getElementById("sheet-content");

    const curMeta = SHEETS.find((s) => s.id === this._activeSheet) || SHEETS[0];
    titleEl.textContent = t[curMeta.key];
    closeBtn.setAttribute("aria-label", t.close);

    tabsEl.innerHTML = SHEETS.map(
      (s) => `
      <button
        type="button"
        class="chip"
        role="tab"
        aria-selected="${s.id === this._activeSheet ? "true" : "false"}"
        aria-pressed="${s.id === this._activeSheet ? "true" : "false"}"
        data-action="sheet"
        data-sheet="${s.id}"
      >
        <ha-icon icon="${s.icon}" aria-hidden="true"></ha-icon>
        <span>${escapeHtml(t[s.key])}</span>
      </button>
    `
    ).join("");

    if (this._activeSheet === "scontrino") {
      contentEl.innerHTML = this._renderReceiptSheet(ctx, palette, t);
    } else if (this._activeSheet === "simulatore") {
      contentEl.innerHTML = this._renderSimulatorSheet(ctx, palette, t);
    } else {
      contentEl.innerHTML = this._renderTariffsSheet(ctx, t);
    }
  }

  _renderReceiptSheet(ctx, palette, t) {
    const hass = this._hass;
    const a = ctx.accruedBill;
    const p = ctx.projectedBill;
    const m = ctx.model;
    const vatPct = Math.round(m.vatRate * 100);
    const lossPctInt = Math.round(m.lossPct * 100);

    const segs = this._buildSegments(p, palette, t);
    const summaryHtml = `
      <div class="mt-summary">
        ${donutChartHtml(
          segs,
          68,
          6,
          `<span class="donut-big">${escapeHtml(fmtNum(hass, p.kwh, 0))}</span><span class="donut-small">kWh</span>`,
          `${fmtMoney(hass, p.totale_da_pagare)}`
        )}
        <div class="mt-summary-text">
          <span class="mt-summary-title">${escapeHtml(t.view_projected)}: ${escapeHtml(fmtMoney(hass, p.totale_da_pagare))}</span>
          <span class="muted">${escapeHtml(t.view_accrued)}: ${escapeHtml(fmtMoney(hass, a.totale_da_pagare))} (${escapeHtml(fmtNum(hass, a.kwh, 0))} kWh)</span>
        </div>
      </div>
    `;

    const rows = [
      { label: t.row_quota_consumi, av: fmtMoney(hass, a.quota_consumi), pv: fmtMoney(hass, p.quota_consumi) },
      { label: t.row_energy_raw, av: fmtMoney(hass, a.energia), pv: fmtMoney(hass, p.energia), sub: true },
      m.lossPct > 0
        ? { label: t.row_losses.replace("{pct}", String(lossPctInt)), av: fmtMoney(hass, a.perdite), pv: fmtMoney(hass, p.perdite), sub: true }
        : null,
      m.dispatchPrice > 0
        ? { label: t.row_dispatch, av: fmtMoney(hass, a.dispacc), pv: fmtMoney(hass, p.dispacc), sub: true }
        : null,
      m.gridVariablePrice > 0
        ? { label: t.row_grid_var, av: fmtMoney(hass, a.rete_var), pv: fmtMoney(hass, p.rete_var), sub: true }
        : null,
      { label: t.row_quota_fissa, av: fmtMoney(hass, a.quota_fissa), pv: fmtMoney(hass, p.quota_fissa) },
      { label: t.row_quota_potenza.replace("{kw}", fmtNum(hass, m.powerKw, 1)), av: fmtMoney(hass, a.quota_potenza), pv: fmtMoney(hass, p.quota_potenza) },
      { label: t.row_excise, av: fmtMoney(hass, a.accise), pv: fmtMoney(hass, p.accise) },
      { label: t.row_vat.replace("{vat}", String(vatPct)), av: fmtMoney(hass, a.iva), pv: fmtMoney(hass, p.iva) },
      { label: t.row_totale_bolletta, av: fmtMoney(hass, a.totale_bolletta), pv: fmtMoney(hass, p.totale_bolletta) },
      a.canone_tv > 0 || p.canone_tv > 0
        ? { label: t.row_canone_tv, av: fmtMoney(hass, a.canone_tv), pv: fmtMoney(hass, p.canone_tv) }
        : null,
      { label: t.row_totale_pagare, av: fmtMoney(hass, a.totale_da_pagare), pv: fmtMoney(hass, p.totale_da_pagare), total: true },
    ].filter(Boolean);

    const metrics = [
      {
        icon: "mdi:flash-outline",
        label: t.row_kwh_used,
        val: `${fmtNum(hass, a.kwh, 0)} / ~${fmtNum(hass, p.kwh, 0)} kWh`,
      },
      p.costo_medio_kwh !== null
        ? {
            icon: "mdi:calculator-variant-outline",
            label: t.row_avg_kwh_cost,
            val: `${fmtNum(hass, p.costo_medio_kwh, 4, 4)} €/kWh`,
          }
        : null,
      ctx.avgMonthlyBill !== null
        ? {
            icon: "mdi:chart-line",
            label: t.row_delta_avg,
            val: fmtSignedMoney(hass, p.totale_da_pagare - ctx.avgMonthlyBill),
          }
        : null,
      ctx.lastInvoiceMonthly !== null
        ? {
            icon: "mdi:receipt-text-outline",
            label: m.sourceMonths > 1 ? t.row_delta_last_month : t.row_delta_last,
            val: fmtSignedMoney(hass, p.totale_da_pagare - ctx.lastInvoiceMonthly),
          }
        : null,
    ].filter(Boolean);

    return `
      ${summaryHtml}
      <section class="group">
        <h3 class="group-title">${escapeHtml(t.group_receipt_compare)}</h3>
        <table class="compare-table">
          <thead>
            <tr>
              <th>${escapeHtml(t.col_item)}</th>
              <th class="num">${escapeHtml(t.col_accrued)}</th>
              <th class="num">${escapeHtml(t.col_projected)}</th>
            </tr>
          </thead>
          <tbody>
            ${rows
              .map(
                (r) => `
              <tr class="${r.total ? "total" : r.sub ? "sub" : ""}">
                <td>${escapeHtml(r.label)}</td>
                <td class="num">${escapeHtml(r.av)}</td>
                <td class="num">${escapeHtml(r.pv)}</td>
              </tr>
            `
              )
              .join("")}
          </tbody>
        </table>
      </section>
      <section class="group">
        <h3 class="group-title">${escapeHtml(t.group_receipt_metrics)}</h3>
        <div class="group-rows">
          ${metrics
            .map(
              (r) => `
            <div class="row">
              <div class="row-head">
                <ha-icon class="row-icon" icon="${r.icon}" aria-hidden="true"></ha-icon>
                <span class="row-name">${escapeHtml(r.label)}</span>
              </div>
              <span class="row-value strong">${escapeHtml(r.val)}</span>
            </div>
          `
            )
            .join("")}
        </div>
      </section>
    `;
  }

  _renderSimulatorBody(ctx, palette, t) {
    const hass = this._hass;
    const kwh = Math.max(0, Number(this._simKwh ?? 150));
    const month = Number(this._simMonth ?? ctx.now.month);
    const bill = computeBillEstimate(kwh, month, ctx.model, { months: 1, tvMode: ctx.tvMode });
    const segs = this._buildSegments(bill, palette, t);
    const vatPct = Math.round(ctx.model.vatRate * 100);
    const costStr =
      bill.costo_medio_kwh !== null ? fmtNum(hass, bill.costo_medio_kwh, 3, 3) : "-";

    const summaryHtml = `
      <div class="mt-summary">
        ${donutChartHtml(
          segs,
          68,
          6,
          `<span class="donut-big">${escapeHtml(fmtNum(hass, bill.kwh, 0))}</span><span class="donut-small">kWh</span>`,
          fmtMoney(hass, bill.totale_da_pagare)
        )}
        <div class="mt-summary-text">
          <span class="mt-summary-title">${escapeHtml(fmtMoney(hass, bill.totale_da_pagare))}</span>
          <span class="muted">${escapeHtml(t.sim_summary_sub.replace("{kwh}", fmtNum(hass, bill.kwh, 0)).replace("{cost}", costStr))}</span>
        </div>
      </div>
    `;

    const rows = [
      { label: t.row_quota_consumi, val: fmtMoney(hass, bill.quota_consumi) },
      { label: t.row_quota_fissa, val: fmtMoney(hass, bill.quota_fissa) },
      { label: t.row_quota_potenza.replace("{kw}", fmtNum(hass, ctx.model.powerKw, 1)), val: fmtMoney(hass, bill.quota_potenza) },
      { label: t.row_excise, val: fmtMoney(hass, bill.accise) },
      { label: t.row_vat.replace("{vat}", String(vatPct)), val: fmtMoney(hass, bill.iva) },
      { label: t.row_totale_bolletta, val: fmtMoney(hass, bill.totale_bolletta) },
      bill.canone_tv > 0 ? { label: t.row_canone_tv, val: fmtMoney(hass, bill.canone_tv) } : null,
      { label: t.row_totale_pagare, val: fmtMoney(hass, bill.totale_da_pagare), total: true },
    ].filter(Boolean);

    const rowsHtml = `
      <section class="group">
        <h3 class="group-title">${escapeHtml(t.group_receipt_compare)}</h3>
        <div class="group-rows">
          ${rows
            .map(
              (r) => `
            <div class="row ${r.total ? "total-row" : ""}">
              <div class="row-head"><span class="row-name">${escapeHtml(r.label)}</span></div>
              <span class="row-value strong">${escapeHtml(r.val)}</span>
            </div>
          `
            )
            .join("")}
        </div>
      </section>
    `;

    return { summaryHtml, rowsHtml };
  }

  _updateSimulatorOutput() {
    const contentEl = this.shadowRoot?.getElementById("sheet-content");
    if (!contentEl) return;
    const t = getStrings(this._hass);
    const palette = this._resolvePalette();
    const ctx = this._computeContext();
    const { summaryHtml, rowsHtml } = this._renderSimulatorBody(ctx, palette, t);
    const sumHost = contentEl.querySelector("#sim-summary-host");
    const rowsHost = contentEl.querySelector("#sim-rows-host");
    const valEl = contentEl.querySelector("#sim-kwh-readout");
    if (sumHost) sumHost.innerHTML = summaryHtml;
    if (rowsHost) rowsHost.innerHTML = rowsHtml;
    if (valEl) valEl.textContent = `${fmtNum(this._hass, this._simKwh, 0)} kWh`;
    for (const btn of contentEl.querySelectorAll('[data-action="sim-preset"]')) {
      const active = Number(btn.dataset.kwh) === Math.round(this._simKwh);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    }
  }

  _renderSimulatorSheet(ctx, palette, t) {
    const hass = this._hass;
    const kwh = Math.max(0, Number(this._simKwh ?? 150));
    const month = Number(this._simMonth ?? ctx.now.month);
    const maxSlider = Math.max(600, Math.ceil((ctx.projectedKwh || 300) / 100) * 200);
    const { summaryHtml, rowsHtml } = this._renderSimulatorBody(ctx, palette, t);
    const presets = [50, 100, 200, 300, 500];

    const monthOpts = Array.from({ length: 12 }, (_, i) => i + 1)
      .map(
        (mNum) =>
          `<option value="${mNum}" ${mNum === month ? "selected" : ""}>${escapeHtml(fmtMonthName(hass, mNum))}</option>`
      )
      .join("");

    return `
      <div id="sim-summary-host">${summaryHtml}</div>
      <div class="sim-panel">
        <div class="sim-head">
          <span class="row-name">${escapeHtml(t.sim_kwh_label)}</span>
          <span class="sim-kwh-val" id="sim-kwh-readout">${escapeHtml(fmtNum(hass, kwh, 0))} kWh</span>
        </div>
        <input
          id="sim-kwh-slider"
          class="sim-slider"
          type="range"
          min="0"
          max="${maxSlider}"
          step="5"
          value="${Math.min(maxSlider, Math.round(kwh))}"
          aria-label="${escapeHtml(t.sim_kwh_label)}"
        />
        <div class="sim-presets">
          ${presets
            .map(
              (v) => `
            <button type="button" class="chip" aria-pressed="${Math.round(kwh) === v ? "true" : "false"}" data-action="sim-preset" data-kwh="${v}">
              <span>${v} kWh</span>
            </button>
          `
            )
            .join("")}
          <button type="button" class="text-button" data-action="sim-reset">${escapeHtml(t.sim_reset)}</button>
        </div>
        <div class="sim-row">
          <div class="row-stack">
            <span class="row-name">${escapeHtml(t.sim_month_label)}</span>
            <span class="row-sub">${escapeHtml(month <= 10 ? t.sim_include_tv : t.sim_no_tv_month)}</span>
          </div>
          <select id="sim-month-select" class="sim-select" aria-label="${escapeHtml(t.sim_month_label)}">
            ${monthOpts}
          </select>
        </div>
      </div>
      <div id="sim-rows-host">${rowsHtml}</div>
    `;
  }

  _renderTariffsSheet(ctx, t) {
    const hass = this._hass;
    const m = ctx.model;
    const varTotal = m.energyPrice * (1 + m.lossPct) + m.dispatchPrice + m.gridVariablePrice;
    const tone = m.source === "xlsx" ? "ok" : "warning";
    const heading =
      m.source === "xlsx"
        ? t.tariff_source_ok
        : m.source === "scontrino"
          ? t.tariff_source_partial
          : t.tariff_source_fallback;

    const calibLine =
      m.calibrationEst !== null && m.refTotaleBolletta !== null
        ? t.tariff_verified
            .replace("{kwh}", fmtNum(hass, m.billedKwhRef, 0))
            .replace("{est}", fmtMoney(hass, m.calibrationEst))
            .replace("{real}", fmtMoney(hass, m.refTotaleBolletta))
            .replace("{delta}", fmtSignedMoney(hass, m.calibrationDelta))
        : m.refDocument
          ? t.tariff_ref_bill.replace("{doc}", m.refDocument)
          : "";

    const summaryHtml = `
      <div class="mt-summary ${tone}">
        <ha-icon icon="${m.source === "xlsx" ? "mdi:check-decagram-outline" : "mdi:alert-outline"}" style="color:var(--tone);--mdc-icon-size:32px;flex:none" aria-hidden="true"></ha-icon>
        <div class="mt-summary-text">
          <span class="mt-summary-title">${escapeHtml(heading)}</span>
          ${calibLine ? `<span class="muted">${escapeHtml(calibLine)}</span>` : ""}
        </div>
      </div>
    `;

    const varRows = [
      { icon: "mdi:tag-outline", label: t.tariff_energy, val: `${fmtNum(hass, m.energyPrice, 5, 4)} €/kWh` },
      { icon: "mdi:transmission-tower", label: t.tariff_losses, val: `${fmtNum(hass, m.lossPct * 100, 1)}%` },
      { icon: "mdi:swap-horizontal", label: t.tariff_dispatch, val: `${fmtNum(hass, m.dispatchPrice, 5, 4)} €/kWh` },
      { icon: "mdi:lightning-bolt-circle", label: t.tariff_grid_var, val: `${fmtNum(hass, m.gridVariablePrice, 5, 4)} €/kWh` },
      { icon: "mdi:sigma", label: t.tariff_var_total, val: `${fmtNum(hass, varTotal, 4, 4)} €/kWh`, total: true },
    ];

    const fixedRows = [
      { icon: "mdi:calendar-month-outline", label: t.tariff_fixed_sale, val: `${fmtMoney(hass, m.fixedSaleMonth)}/m` },
      m.fixedGridMonth > 0
        ? { icon: "mdi:home-lightning-bolt-outline", label: t.tariff_fixed_grid, val: `${fmtMoney(hass, m.fixedGridMonth)}/m` }
        : null,
      {
        icon: "mdi:gauge",
        label: t.tariff_power.replace("{kw}", fmtNum(hass, m.powerKw, 1)),
        sub: `${fmtNum(hass, m.powerPriceMonth, 4)} €/kW`,
        val: `${fmtMoney(hass, m.powerKw * m.powerPriceMonth)}/m`,
      },
    ].filter(Boolean);

    const tvActive =
      ctx.tvMode === "never" ? false : ctx.tvMode === "always" ? true : Boolean(m.tvAutoEnabled);
    const taxRows = [
      {
        icon: "mdi:percent",
        label: t.tariff_excise,
        sub: m.hasExciseExemption ? t.tariff_excise_exempt : t.tariff_excise_full,
        val: `${fmtNum(hass, m.excisePrice, 4, 4)} €/kWh`,
      },
      { icon: "mdi:scale-balance", label: t.tariff_vat, val: `${Math.round(m.vatRate * 100)}%` },
      {
        icon: "mdi:television-classic",
        label: t.tariff_tv,
        sub: tvActive ? "" : t.tariff_tv_off,
        val: tvActive ? `${fmtMoney(hass, m.tvFeeMonth)}/m` : "-",
      },
    ];

    const renderGroup = (title, rows) => `
      <section class="group">
        <h3 class="group-title">${escapeHtml(title)}</h3>
        <div class="group-rows">
          ${rows
            .map(
              (r) => `
            <div class="row ${r.total ? "total-row" : ""}">
              <div class="row-head">
                <ha-icon class="row-icon" icon="${r.icon}" aria-hidden="true"></ha-icon>
                <div class="row-stack">
                  <span class="row-name">${escapeHtml(r.label)}</span>
                  ${r.sub ? `<span class="row-sub">${escapeHtml(r.sub)}</span>` : ""}
                </div>
              </div>
              <span class="row-value ${r.total ? "strong" : ""}">${escapeHtml(r.val)}</span>
            </div>
          `
            )
            .join("")}
        </div>
      </section>
    `;

    return (
      summaryHtml +
      renderGroup(t.group_tariff_var, varRows) +
      renderGroup(t.group_tariff_fixed, fixedRows) +
      renderGroup(t.group_tariff_tax, taxRows)
    );
  }
}

// ---------------------------------------------------------------------------
// Visual Card Editor using Home Assistant native <ha-form>
// ---------------------------------------------------------------------------
class AlperiaBillEstimateCardEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._config = {};
    this._hass = null;
    this._form = null;
  }

  setConfig(config) {
    this._config = { ...config };
    this._syncForm();
  }

  set hass(hass) {
    this._hass = hass;
    this._syncForm();
  }

  _buildSchema() {
    const t = getStrings(this._hass);
    return [
      {
        name: "device_id",
        required: true,
        selector: {
          device: {
            integration: INTEGRATION_DOMAIN,
          },
        },
      },
      {
        name: "energy_entity",
        selector: {
          entity: {
            filter: {
              domain: "sensor",
              device_class: "energy",
            },
          },
        },
      },
      {
        type: "grid",
        name: "",
        schema: [
          { name: "title", selector: { text: {} } },
          { name: "subtitle", selector: { text: {} } },
        ],
      },
      {
        type: "grid",
        name: "",
        schema: [
          { name: "icon", selector: { icon: {} } },
          { name: "color", selector: { ui_color: { default_color: "state" } } },
        ],
      },
      {
        name: "default_view",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "projected", label: t.view_projected },
              { value: "accrued", label: t.view_accrued },
            ],
          },
        },
      },
      {
        name: "include_canone_tv",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "auto", label: t.editor_tv_auto },
              { value: "always", label: t.editor_tv_always },
              { value: "never", label: t.editor_tv_never },
            ],
          },
        },
      },
      {
        name: "compact",
        selector: { boolean: {} },
      },
    ];
  }

  _syncForm() {
    if (!this._hass || !this.shadowRoot) return;
    const t = getStrings(this._hass);

    if (!this._form) {
      this.shadowRoot.innerHTML = `<style>:host{display:block;}</style>`;
      const form = document.createElement("ha-form");
      form.addEventListener("value-changed", (ev) => {
        const val = ev.detail.value || {};
        const next = { ...this._config, ...val };
        for (const k of ["energy_entity", "title", "subtitle", "icon", "color"]) {
          if (!next[k]) delete next[k];
        }
        this._config = next;
        fireEvent(this, "config-changed", { config: next });
      });
      this.shadowRoot.appendChild(form);
      this._form = form;
    }

    this._form.computeLabel = (schema) => {
      const labels = {
        device_id: t.editor_device,
        energy_entity: t.editor_energy_entity,
        title: t.editor_title,
        subtitle: t.editor_subtitle,
        icon: t.editor_icon,
        color: t.editor_color,
        default_view: t.editor_default_view,
        include_canone_tv: t.editor_canone_tv,
        compact: t.editor_compact,
      };
      return labels[schema.name] || schema.name;
    };
    this._form.hass = this._hass;
    this._form.schema = this._buildSchema();
    this._form.data = {
      device_id: this._config.device_id || "",
      energy_entity: this._config.energy_entity || "",
      title: this._config.title || "",
      subtitle: this._config.subtitle || "",
      icon: this._config.icon || "",
      color: this._config.color || "",
      default_view: this._config.default_view || "projected",
      include_canone_tv: this._config.include_canone_tv || "auto",
      compact: Boolean(this._config.compact),
    };
  }
}

// ---------------------------------------------------------------------------
// Safe Registration (survives Home Assistant's customElements registry swap)
// ---------------------------------------------------------------------------
function registerAlperiaEstimateCard() {
  const registry = window.customElements;
  if (!registry.get(CARD_TAG)) registry.define(CARD_TAG, AlperiaBillEstimateCard);
  if (!registry.get(EDITOR_TAG)) registry.define(EDITOR_TAG, AlperiaBillEstimateCardEditor);
}

if (window.customElements.get("home-assistant") || window.__ALPERIA_STANDALONE_DEMO__) {
  registerAlperiaEstimateCard();
} else {
  window.customElements.whenDefined("home-assistant").then(registerAlperiaEstimateCard);
  if (typeof window.addEventListener === "function") {
    window.addEventListener("load", () => {
      if (typeof document !== "undefined" && !document.querySelector("home-assistant")) {
        registerAlperiaEstimateCard();
      }
    });
  }
}

window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === CARD_TAG)) {
  const navLang = (typeof navigator !== "undefined" ? navigator.language : "en").toLowerCase();
  const langKey = navLang.startsWith("it") ? "it" : navLang.startsWith("de") ? "de" : "en";
  window.customCards.push({
    type: CARD_TAG,
    name: STRINGS[langKey].card_name,
    description: STRINGS[langKey].card_description,
    preview: true,
    documentationURL: "https://github.com/fabioscarparo/HomeAssistant-Alperia#lovelace-cards",
  });
}

console.info(
  `%c ALPERIA ESTIMATE CARD %c ${VERSION} `,
  "color:#fff;background:#488fc2;font-weight:500",
  "color:#488fc2;background:transparent"
);
})();
