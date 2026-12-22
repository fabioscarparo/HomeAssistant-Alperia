/*
 * Alperia Supply Card for Home Assistant Lovelace
 *
 * Served directly by the Alperia integration (see lovelace_card.py): no manual
 * Lovelace resource required.
 *
 * Architecture & visual language:
 *   - Compact, fixed-rhythm dashboard card face built on Home Assistant tokens:
 *       1. Tile header (36px tinted icon, 14px title, 12px status, 32px bordered bill pill)
 *       2. Actionable alerts (12% semantic tint with inline sheet action)
 *       3. Glanceable bordered status chips (32px HA badges)
 *       4. Framed Energy stage (12% tinted canvas with floating header pills,
 *          stacked LAB-shaded Energy Dashboard chart, and proportional F1/F2/F3 bar)
 *       5. Native 42px segmented switcher (Usage / Bills) with icons + labels
 *       6. 2x2 soft-tinted 48px quick metric tiles (10px label / 14px medium value)
 *       7. 4-item bottom icon menu opening tabbed native <dialog> sheets
 *   - Tabbed native <dialog> (580px desktop modal / 85dvh mobile bottom sheet)
 *     for Bills (expandable cards), Costs (ARERA breakdown + Scontrino + Excel
 *     line items), Meter (SVG ring gauges for Peak Power & F1/F2/F3 + 2G readings),
 *     and Contract (grouped HA entity rows).
 *
 * Plain web component in one file, zero dependencies.
 */
(() => {
"use strict";

const VERSION = "0.1.3";
const CARD_TAG = "alperia-supply-card";
const EDITOR_TAG = "alperia-supply-card-editor";
const INTEGRATION_DOMAIN = "alperia";
const URL_SETUP = "/_my_redirect/config_flow_start?domain=alperia";
const URL_INTEGRATION = "/config/integrations/integration/alperia";
const EXPIRY_DISMISS_STORAGE_KEY = "alperia_card_dismissed_expiry";
const BADGE_ALIASES = {
  annual: "annual_consumption",
  yearly_spend: "yearly_spend",
  sdd: "sdd_active",
  notifications: "unread_notifications",
};
const ALL_INFO_CARDS = ["consumption", "energy_price", "peak_power", "last_bill"];
const DEFAULT_INFO_CARDS = ["energy_price", "last_bill"];
const KEY_ICONS = {
  last_invoice_amount: "mdi:receipt-text-outline",
  last_invoice_status: "mdi:receipt-text",
  last_invoice_due_date: "mdi:calendar-clock",
  unpaid_balance: "mdi:cash-clock",
  yearly_spend: "mdi:currency-eur",
  average_monthly_bill: "mdi:chart-line",
  energy_unit_price: "mdi:tag-outline",
  variable_kwh_cost: "mdi:lightning-bolt-circle",
  effective_kwh_cost: "mdi:calculator-variant-outline",
  fixed_monthly_cost: "mdi:calendar-month-outline",
  canone_tv: "mdi:television-classic",
  invoice_count: "mdi:file-document-multiple-outline",
  last_billed_consumption: "mdi:flash-outline",
  consumption_f1: "mdi:weather-sunny",
  consumption_f2: "mdi:weather-sunset",
  consumption_f3: "mdi:weather-night",
  annual_consumption: "mdi:counter",
  max_power_drawn: "mdi:gauge",
  power_utilization: "mdi:speedometer",
  committed_power: "mdi:transmission-tower",
  available_power: "mdi:transmission-tower-export",
  meter_reading_total: "mdi:meter-electric-outline",
  meter_reading_f1: "mdi:meter-electric-outline",
  meter_reading_f2: "mdi:meter-electric-outline",
  meter_reading_f3: "mdi:meter-electric-outline",
  supply_status: "mdi:lightning-bolt",
  offer_name: "mdi:file-certificate-outline",
  offer_expiry_date: "mdi:calendar-alert",
  unread_notifications: "mdi:bell-badge-outline",
  unpaid_invoices: "mdi:receipt-text-clock-outline",
  overdue_invoices: "mdi:alert-circle-outline",
  sdd_active: "mdi:bank-check",
  offer_expiring_soon: "mdi:calendar-alert",
};
const BANDS = ["f1", "f2", "f3"];

const SHEETS = [
  { id: "bollette", icon: "mdi:receipt-text-outline", key: "sheet_bollette" },
  { id: "costi", icon: "mdi:chart-donut", key: "sheet_costi" },
  { id: "contatore", icon: "mdi:meter-electric-outline", key: "sheet_contatore" },
  { id: "contratto", icon: "mdi:file-certificate-outline", key: "sheet_contratto" },
];

// ---------------------------------------------------------------------------
// Translations (IT, EN, DE)
// ---------------------------------------------------------------------------
const STRINGS = {
  it: {
    card_name: "Alperia · Luce",
    card_description: "Consumi elettrici F1/F2/F3, bollette, Scontrino dell'energia e contratto Alperia.",
    setup_title: "Configura la card Alperia",
    setup_hint: "Configura l'integrazione Alperia o scegli la fornitura nelle impostazioni della card.",
    setup_action: "Configura",
    ask_admin: "Chiedi a un amministratore di configurare l'integrazione.",
    unavailable: "Non disponibile",
    offline_title: "Fornitura non disponibile",
    offline_text: "Controlla la connessione dell'integrazione Alperia.",
    waiting_title: "In attesa dei dati Alperia",
    waiting_text: "I dati della fornitura compaiono dopo il primo aggiornamento dell'integrazione.",
    waiting_short: "In attesa di dati",
    open_integration: "Apri integrazione",
    mode_consumi: "Consumi",
    mode_bollette: "Bollette",
    sheet_bollette: "Bollette",
    sheet_costi: "Costi",
    sheet_contatore: "Contatore",
    sheet_contratto: "Contratto",
    chip_annual: "Anno",
    chip_yearly_spend: "12 mesi",
    chip_sdd: "SDD",
    chip_sdd_on: "Attivo",
    chip_sdd_off: "Manuale",
    quick_consumption: "Consumo periodo",
    quick_energy_price: "Prezzo energia",
    quick_peak_power: "Picco potenza",
    quick_last_bill: "Ultima bolletta",
    all_in_short: "fin.",
    annual_short: "anno",
    month_short: "mese",
    avg_short: "Media",
    status_active: "Attiva",
    status_under_processing: "In attivazione",
    status_ceased: "Cessata",
    status_canceled: "Annullata",
    bill_paid: "Pagata",
    bill_unpaid: "Da pagare",
    bill_overdue: "Scaduta",
    alert_overdue: "Bolletta scaduta",
    alert_unpaid: "Bolletta da pagare",
    alert_expiring: "Condizioni economiche in scadenza",
    alert_open_bills: "Vedi",
    alert_open_contract: "Dettagli",
    alert_dismiss: "Ignora avviso",
    days_left: "giorni rimasti",
    days_unit: "giorni",
    days_letter: "g",
    expired_ago: "Scaduta",
    due_on: "Scadenza",
    paid_on: "Pagata",
    sdd_badge: "SDD",
    chart_label_consumption: "Consumi mensili per fascia F1/F2/F3",
    chart_label_bills: "Andamento mensile bollette",
    chart_empty: "Storico non ancora disponibile (attiva l'analisi documenti nelle opzioni dell'integrazione).",
    pmax_label: "Picco potenza",
    bill_amount_label: "Bolletta",
    total_label: "Totale",
    group_bills_summary: "Riepilogo",
    group_bills_history: "Storico bollette",
    group_cost_mix: "Composizione spesa",
    group_scontrino: "Scontrino dell'energia",
    group_line_items: "Dettaglio voci fattura",
    group_bands: "Consumi per fascia",
    group_meter_readings: "Ultime letture contatore 2G",
    group_contract_offer: "Offerta e tariffa",
    group_contract_tech: "Dati tecnici fornitura",
    group_contract_admin: "Fatturazione e supporto",
    summary_yearly_spend: "Spesa 12 mesi",
    summary_avg_bill: "Media mensile",
    summary_balance: "Saldo aperto",
    summary_power_ok: "Utilizzo potenza regolare",
    summary_power_high: "Picco vicino alla soglia",
    summary_power_crit: "Picco molto vicino al limite",
    summary_power_sub: "di {committed} kW impegnati · {avail} kW disp.",
    summary_offer_ok: "Condizioni economiche valide",
    summary_offer_soon: "Condizioni in scadenza",
    summary_offer_exp: "Condizioni scadute",
    meter_total: "Lettura totale",
    meter_serial: "Matricola contatore",
    meter_date: "Data lettura",
    meter_type: "Tipo lettura",
    reading_type_R: "Rilevata",
    reading_type_S: "Stimata",
    reading_type_A: "Autolettura",
    no_bills: "Nessuna bolletta disponibile.",
    open_costs_sheet: "Apri Scontrino e voci fattura",
    share_energy_sales: "Vendita energia",
    share_network: "Rete e trasporto",
    share_system: "Oneri di sistema",
    share_excise: "Accise",
    stage_energy: "Energia",
    stage_network: "Rete",
    stage_other: "Oneri e accise",
    range_6m: "6M",
    range_12m: "12M",
    range_year: "Anno",
    prev_year: "Anno precedente",
    next_year: "Anno successivo",
    clear_selection: "Torna al periodo",
    row_quota_consumi: "Quota consumi",
    row_quota_fissa: "Quota fissa",
    row_quota_potenza: "Quota potenza",
    row_accise_iva: "Accise e IVA",
    row_totale_bolletta: "Totale bolletta",
    row_canone_tv: "Canone TV",
    row_totale_pagare: "Totale da pagare",
    row_energy_unit: "Prezzo energia (materia prima)",
    row_var_unit: "Costo variabile medio",
    row_eff_unit: "Costo finito medio (escl. TV)",
    row_fixed_month: "Costi fissi mensili",
    bill_status_label: "Stato pagamento",
    bill_number_label: "Numero documento",
    bill_period_label: "Periodo di competenza",
    col_item: "Voce",
    col_qty: "Quantità",
    col_unit_price: "Prezzo unit.",
    col_total: "Totale",
    close: "Chiudi",
    contract_offer: "Offerta attiva",
    contract_arera_code: "Codice offerta ARERA",
    contract_type: "Tipologia tariffa",
    contract_conditions_expiry: "Scadenza condizioni",
    contract_pod: "Codice POD",
    contract_power: "Potenza impegnata / disp.",
    contract_voltage: "Tensione e fase",
    contract_phase_single: "Monofase",
    contract_phase_three: "Trifase",
    contract_meter: "Contatore",
    contract_payment: "Pagamento e ciclo",
    contract_mailing: "Invio bolletta",
    contract_activation: "Data attivazione",
    contract_distributor: "Distributore",
    contract_emergency: "Pronto intervento guasti",
    contract_notifications: "Notifiche non lette",
    freq_monthly: "Mensile",
    freq_bimonthly: "Bimestrale",
    editor_device: "Fornitura Alperia",
    editor_title: "Nome personalizzato (opzionale)",
    editor_subtitle: "Sottotitolo personalizzato (opzionale)",
    editor_icon: "Icona",
    editor_color: "Colore accento",
    editor_default_tab: "Vista grafico iniziale",
    editor_compact: "Modalità compatta",
    editor_hide_expiry_alert: "Nascondi avviso scadenza offerta",
    editor_badges_section: "Badge in alto",
    editor_info_cards_section: "Card info sotto il grafico",
  },
  en: {
    card_name: "Alperia · Electricity",
    card_description: "F1/F2/F3 electricity consumption, bills, ARERA cost breakdown and contract details.",
    setup_title: "Configure Alperia Card",
    setup_hint: "Set up the Alperia integration or select a supply device in the card editor.",
    setup_action: "Set up",
    ask_admin: "Ask an administrator to configure the integration.",
    unavailable: "Unavailable",
    offline_title: "Supply unavailable",
    offline_text: "Check the Alperia integration connection.",
    waiting_title: "Waiting for Alperia data",
    waiting_text: "Supply data appears after the integration's first update.",
    waiting_short: "Waiting for data",
    open_integration: "Open integration",
    mode_consumi: "Usage",
    mode_bollette: "Bills",
    sheet_bollette: "Bills",
    sheet_costi: "Costs",
    sheet_contatore: "Meter",
    sheet_contratto: "Contract",
    chip_annual: "Annual",
    chip_yearly_spend: "12 mo",
    chip_sdd: "SDD",
    chip_sdd_on: "Active",
    chip_sdd_off: "Manual",
    quick_consumption: "Billed usage",
    quick_energy_price: "Energy price",
    quick_peak_power: "Peak power",
    quick_last_bill: "Last bill",
    all_in_short: "all-in",
    annual_short: "yr",
    month_short: "mo",
    avg_short: "Avg",
    status_active: "Active",
    status_under_processing: "Activating",
    status_ceased: "Ceased",
    status_canceled: "Canceled",
    bill_paid: "Paid",
    bill_unpaid: "To pay",
    bill_overdue: "Overdue",
    alert_overdue: "Overdue bill",
    alert_unpaid: "Unpaid bill",
    alert_expiring: "Tariff conditions expiring soon",
    alert_open_bills: "View",
    alert_open_contract: "Details",
    alert_dismiss: "Dismiss alert",
    days_left: "days left",
    days_unit: "days",
    days_letter: "d",
    expired_ago: "Expired",
    due_on: "Due",
    paid_on: "Paid on",
    sdd_badge: "SDD",
    chart_label_consumption: "Monthly usage by F1/F2/F3 band",
    chart_label_bills: "Monthly bill amounts",
    chart_empty: "History not available yet (enable document parsing in integration options).",
    pmax_label: "Peak power",
    bill_amount_label: "Bill",
    total_label: "Total",
    group_bills_summary: "Summary",
    group_bills_history: "Bill history",
    group_cost_mix: "Cost composition",
    group_scontrino: "Energy cost breakdown",
    group_line_items: "Itemized invoice lines",
    group_bands: "Usage by time band",
    group_meter_readings: "Latest 2G meter readings",
    group_contract_offer: "Offer & tariff",
    group_contract_tech: "Technical supply details",
    group_contract_admin: "Billing & support",
    summary_yearly_spend: "12-month spend",
    summary_avg_bill: "Monthly average",
    summary_balance: "Open balance",
    summary_power_ok: "Normal power demand",
    summary_power_high: "Peak near committed limit",
    summary_power_crit: "Peak close to max limit",
    summary_power_sub: "of {committed} kW committed · {avail} kW avail.",
    summary_offer_ok: "Price conditions active",
    summary_offer_soon: "Conditions expiring soon",
    summary_offer_exp: "Conditions expired",
    meter_total: "Total reading",
    meter_serial: "Meter serial",
    meter_date: "Reading date",
    meter_type: "Reading type",
    reading_type_R: "Actual",
    reading_type_S: "Estimated",
    reading_type_A: "Self-reading",
    no_bills: "No bills available.",
    open_costs_sheet: "Open breakdown & invoice lines",
    share_energy_sales: "Energy sales",
    share_network: "Grid & transport",
    share_system: "System charges",
    share_excise: "Excise taxes",
    stage_energy: "Energy",
    stage_network: "Grid",
    stage_other: "Charges & tax",
    range_6m: "6M",
    range_12m: "12M",
    range_year: "Year",
    prev_year: "Previous year",
    next_year: "Next year",
    clear_selection: "Show full period",
    row_quota_consumi: "Usage charge",
    row_quota_fissa: "Fixed charge",
    row_quota_potenza: "Power charge",
    row_accise_iva: "Excise & VAT",
    row_totale_bolletta: "Bill subtotal",
    row_canone_tv: "TV license fee",
    row_totale_pagare: "Total due",
    row_energy_unit: "Raw energy price",
    row_var_unit: "Average variable cost",
    row_eff_unit: "Effective all-in cost (excl. TV)",
    row_fixed_month: "Fixed monthly charges",
    bill_status_label: "Payment status",
    bill_number_label: "Document number",
    bill_period_label: "Billing period",
    col_item: "Item",
    col_qty: "Qty",
    col_unit_price: "Unit price",
    col_total: "Total",
    close: "Close",
    contract_offer: "Active offer",
    contract_arera_code: "ARERA offer code",
    contract_type: "Tariff type",
    contract_conditions_expiry: "Conditions expiry",
    contract_pod: "POD code",
    contract_power: "Committed / avail. power",
    contract_voltage: "Voltage & phase",
    contract_phase_single: "Single-phase",
    contract_phase_three: "Three-phase",
    contract_meter: "Meter",
    contract_payment: "Payment & cycle",
    contract_mailing: "Bill delivery",
    contract_activation: "Activation date",
    contract_distributor: "Grid distributor",
    contract_emergency: "Fault emergency line",
    contract_notifications: "Unread notifications",
    freq_monthly: "Monthly",
    freq_bimonthly: "Bimonthly",
    editor_device: "Alperia Supply",
    editor_title: "Custom name (optional)",
    editor_subtitle: "Custom subtitle (optional)",
    editor_icon: "Icon",
    editor_color: "Accent color",
    editor_default_tab: "Initial chart view",
    editor_compact: "Compact mode",
    editor_hide_expiry_alert: "Hide offer expiry alert",
    editor_badges_section: "Top badges",
    editor_info_cards_section: "Info cards below chart",
  },
  de: {
    card_name: "Alperia · Strom",
    card_description: "F1/F2/F3-Stromverbrauch, Rechnungen, Kostenaufschlüsselung und Vertragsdaten.",
    setup_title: "Alperia-Karte konfigurieren",
    setup_hint: "Richten Sie die Alperia-Integration ein oder wählen Sie eine Lieferstelle im Editor.",
    setup_action: "Einrichten",
    ask_admin: "Bitten Sie einen Administrator, die Integration einzurichten.",
    unavailable: "Nicht verfügbar",
    offline_title: "Lieferstelle nicht verfügbar",
    offline_text: "Verbindung der Alperia-Integration prüfen.",
    waiting_title: "Warten auf Alperia-Daten",
    waiting_text: "Die Daten der Lieferstelle erscheinen nach der ersten Aktualisierung der Integration.",
    waiting_short: "Warten auf Daten",
    open_integration: "Integration öffnen",
    mode_consumi: "Verbrauch",
    mode_bollette: "Rechnungen",
    sheet_bollette: "Rechnungen",
    sheet_costi: "Kosten",
    sheet_contatore: "Zähler",
    sheet_contratto: "Vertrag",
    chip_annual: "Jahr",
    chip_yearly_spend: "12 Mon.",
    chip_sdd: "SEPA",
    chip_sdd_on: "Aktiv",
    chip_sdd_off: "Manuell",
    quick_consumption: "Verbrauch",
    quick_energy_price: "Energiepreis",
    quick_peak_power: "Spitzenleistung",
    quick_last_bill: "Letzte Rechnung",
    all_in_short: "ges.",
    annual_short: "Jahr",
    month_short: "Mon.",
    avg_short: "Ø",
    status_active: "Aktiv",
    status_under_processing: "In Aktivierung",
    status_ceased: "Beendet",
    status_canceled: "Storniert",
    bill_paid: "Bezahlt",
    bill_unpaid: "Offen",
    bill_overdue: "Überfällig",
    alert_overdue: "Überfällige Rechnung",
    alert_unpaid: "Offene Rechnung",
    alert_expiring: "Preiskonditionen laufen bald ab",
    alert_open_bills: "Ansehen",
    alert_open_contract: "Details",
    alert_dismiss: "Hinweis ignorieren",
    days_left: "Tage verbleibend",
    days_unit: "Tage",
    days_letter: "T",
    expired_ago: "Abgelaufen",
    due_on: "Fällig",
    paid_on: "Bezahlt am",
    sdd_badge: "SEPA",
    chart_label_consumption: "Monatsverbrauch nach F1/F2/F3",
    chart_label_bills: "Monatliche Rechnungsbeträge",
    chart_empty: "Verlauf noch nicht verfügbar (Dokumentenanalyse in den Optionen aktivieren).",
    pmax_label: "Max. Leistung",
    bill_amount_label: "Rechnung",
    total_label: "Gesamt",
    group_bills_summary: "Übersicht",
    group_bills_history: "Rechnungsverlauf",
    group_cost_mix: "Kostenanteile",
    group_scontrino: "Kostenaufschlüsselung",
    group_line_items: "Rechnungspositionen",
    group_bands: "Verbrauch nach Tarifzone",
    group_meter_readings: "Letzte 2G-Zählerstände",
    group_contract_offer: "Angebot & Tarif",
    group_contract_tech: "Technische Lieferdaten",
    group_contract_admin: "Abrechnung & Support",
    summary_yearly_spend: "12-Monats-Ausgaben",
    summary_avg_bill: "Monatsdurchschnitt",
    summary_balance: "Offener Betrag",
    summary_power_ok: "Normale Leistungsnutzung",
    summary_power_high: "Spitze nahe Vertragsgrenze",
    summary_power_crit: "Spitze sehr nahe Limit",
    summary_power_sub: "von {committed} kW Vertrag · {avail} kW verf.",
    summary_offer_ok: "Preiskonditionen aktiv",
    summary_offer_soon: "Konditionen laufen bald ab",
    summary_offer_exp: "Konditionen abgelaufen",
    meter_total: "Gesamtstand",
    meter_serial: "Zählernummer",
    meter_date: "Ablesedatum",
    meter_type: "Ableseart",
    reading_type_R: "Abgelesen",
    reading_type_S: "Geschätzt",
    reading_type_A: "Selbstablesung",
    no_bills: "Keine Rechnungen verfügbar.",
    open_costs_sheet: "Aufschlüsselung & Positionen öffnen",
    share_energy_sales: "Energieverkauf",
    share_network: "Netzkosten",
    share_system: "Systemgebühren",
    share_excise: "Steuern",
    stage_energy: "Energie",
    stage_network: "Netz",
    stage_other: "Abgaben",
    range_6m: "6M",
    range_12m: "12M",
    range_year: "Jahr",
    prev_year: "Vorheriges Jahr",
    next_year: "Nächstes Jahr",
    clear_selection: "Gesamten Zeitraum zeigen",
    row_quota_consumi: "Verbrauchsanteil",
    row_quota_fissa: "Fixanteil",
    row_quota_potenza: "Leistungsanteil",
    row_accise_iva: "Steuern & MwSt.",
    row_totale_bolletta: "Rechnungssumme",
    row_canone_tv: "TV-Gebühr",
    row_totale_pagare: "Gesamtbetrag",
    row_energy_unit: "Reiner Energiepreis",
    row_var_unit: "Ø variabler Preis",
    row_eff_unit: "Effektiver Gesamtpreis (ohne TV)",
    row_fixed_month: "Monatliche Fixkosten",
    bill_status_label: "Zahlungsstatus",
    bill_number_label: "Rechnungsnummer",
    bill_period_label: "Abrechnungszeitraum",
    col_item: "Position",
    col_qty: "Menge",
    col_unit_price: "Einzelpreis",
    col_total: "Summe",
    close: "Schließen",
    contract_offer: "Aktives Angebot",
    contract_arera_code: "ARERA-Angebotscode",
    contract_type: "Tariftyp",
    contract_conditions_expiry: "Ablauf Konditionen",
    contract_pod: "POD-Code",
    contract_power: "Vertrags- / verf. Leistung",
    contract_voltage: "Spannung & Phase",
    contract_phase_single: "Einphasig",
    contract_phase_three: "Dreiphasig",
    contract_meter: "Zähler",
    contract_payment: "Zahlung & Turnus",
    contract_mailing: "Rechnungsversand",
    contract_activation: "Aktivierungsdatum",
    contract_distributor: "Netzbetreiber",
    contract_emergency: "Störungsdienst",
    contract_notifications: "Ungelesene Mitteilungen",
    freq_monthly: "Monatlich",
    freq_bimonthly: "Zweimonatlich",
    editor_device: "Alperia-Lieferstelle",
    editor_title: "Eigener Name (optional)",
    editor_subtitle: "Eigener Untertitel (optional)",
    editor_icon: "Symbol",
    editor_color: "Akzentfarbe",
    editor_default_tab: "Start-Diagrammansicht",
    editor_compact: "Kompaktmodus",
    editor_hide_expiry_alert: "Hinweis zu Angebotsablauf ausblenden",
    editor_badges_section: "Obere Badges",
    editor_info_cards_section: "Infokarten unter dem Diagramm",
  },
};

const KNOWN_KEYS = [
  "last_invoice_amount",
  "last_invoice_status",
  "last_invoice_due_date",
  "unpaid_balance",
  "yearly_spend",
  "average_monthly_bill",
  "energy_unit_price",
  "variable_kwh_cost",
  "effective_kwh_cost",
  "fixed_monthly_cost",
  "canone_tv",
  "invoice_count",
  "last_billed_consumption",
  "consumption_f1",
  "consumption_f2",
  "consumption_f3",
  "annual_consumption",
  "max_power_drawn",
  "power_utilization",
  "committed_power",
  "available_power",
  "meter_reading_total",
  "meter_reading_f1",
  "meter_reading_f2",
  "meter_reading_f3",
  "supply_status",
  "offer_name",
  "offer_expiry_date",
  "unread_notifications",
  "unpaid_invoices",
  "overdue_invoices",
  "sdd_active",
  "offer_expiring_soon",
  "refresh_data",
  "calendar",
];

// ---------------------------------------------------------------------------
// Bounded Intl caches, escaping, and formatting helpers
// ---------------------------------------------------------------------------
const _nfCache = new Map();
const _dfCache = new Map();

const ELISIONI = { il: "l'", Il: "L'", al: "all'", Al: "All'", dal: "dall'", Dal: "Dall'" };
function elidiIt(str) {
  return str.replace(/\b(il|Il|al|Al|dal|Dal) (?=(?:1|8|11)(?!\d))/g, (_, art) => ELISIONI[art]);
}

function navigateTo(path) {
  history.pushState(null, "", path);
  window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
}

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

function resolveLocaleTag(hass) {
  const lang = hass?.locale?.language || hass?.language || "it-IT";
  const nf = hass?.locale?.number_format;
  if (nf === "comma_decimal" || nf === "none") return "en-US";
  if (nf === "decimal_comma") return "de-DE";
  if (nf === "space_comma") return "fr-FR";
  return lang;
}

function fmtNum(hass, value, maxDecimals = 2, minDecimals = 0) {
  if (value === null || value === undefined || value === "" || Number.isNaN(Number(value))) {
    return "-";
  }
  const num = Number(value);
  const locale = resolveLocaleTag(hass);
  const grouping = hass?.locale?.number_format !== "none";
  const key = `${locale}|${minDecimals}|${maxDecimals}|${grouping ? 1 : 0}`;
  try {
    let nf = _nfCache.get(key);
    if (!nf) {
      if (_nfCache.size >= 64) _nfCache.clear();
      nf = new Intl.NumberFormat(locale, {
        minimumFractionDigits: minDecimals,
        maximumFractionDigits: maxDecimals,
        useGrouping: grouping,
      });
      _nfCache.set(key, nf);
    }
    return nf.format(num);
  } catch {
    return num.toFixed(maxDecimals);
  }
}

function fmtPercent(hass, value, total) {
  if (!total || value == null) return "-";
  const locale = resolveLocaleTag(hass);
  const key = `pct|${locale}`;
  try {
    let nf = _nfCache.get(key);
    if (!nf) {
      if (_nfCache.size >= 64) _nfCache.clear();
      nf = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 });
      _nfCache.set(key, nf);
    }
    return nf.format(value / total);
  } catch {
    return `${Math.round((value / total) * 100)}%`;
  }
}

function fmtMoney(hass, value) {
  if (value === null || value === undefined || value === "" || Number.isNaN(Number(value))) {
    return "-";
  }
  return `${fmtNum(hass, value, 2, 2)} €`;
}

function capitalize(str) {
  if (!str) return "";
  return str.charAt(0).toUpperCase() + str.slice(1);
}

function fmtDate(hass, isoStr, opts = { day: "numeric", month: "short", year: "numeric" }) {
  if (!isoStr || typeof isoStr !== "string") return "-";
  const clean = isoStr.slice(0, 10);
  const parts = clean.split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoStr;
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], 12, 0, 0));
  const lang = hass?.locale?.language || hass?.language || "it-IT";
  const tz = hass?.locale?.time_zone === "server" ? hass?.config?.time_zone : undefined;
  const key = `${lang}|${tz || ""}|${opts.day || ""}|${opts.month || ""}|${opts.year || ""}`;
  try {
    let df = _dfCache.get(key);
    if (!df) {
      if (_dfCache.size >= 64) _dfCache.clear();
      df = new Intl.DateTimeFormat(lang, {
        ...opts,
        ...(tz ? { timeZone: tz } : {}),
      });
      _dfCache.set(key, df);
    }
    return df.format(d);
  } catch {
    return clean;
  }
}

function fmtPeriod(hass, startIso, endIso) {
  if (!startIso && !endIso) return "";
  if (startIso && endIso && startIso.slice(0, 7) === endIso.slice(0, 7)) {
    return capitalize(fmtDate(hass, startIso, { month: "long", year: "numeric" }));
  }
  const a = fmtDate(hass, startIso, { day: "numeric", month: "short" });
  const b = fmtDate(hass, endIso, { day: "numeric", month: "short", year: "numeric" });
  return `${a} - ${b}`;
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

function fireEvent(node, type, detail = {}) {
  node.dispatchEvent(
    new CustomEvent(type, {
      bubbles: true,
      composed: true,
      detail,
    })
  );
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

// Rounded Y-axis ticks (HA Energy Dashboard algorithm)
function niceScale(min, max, steps = 4) {
  if (max - min <= 0) max = min + 1;
  const raw = (max - min) / steps;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const n = raw / mag;
  const step = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag;
  const lo = Math.floor(min / step + 1e-9) * step;
  const hi = Math.ceil(max / step - 1e-9) * step;
  const ticks = [];
  for (let v = lo; v <= hi + step / 2; v += step) {
    ticks.push(Math.abs(v) < step / 1e6 ? 0 : v);
  }
  return { min: lo, max: hi, ticks };
}

// Energy Dashboard stacked bar segment path (50% fill, 1.5px stroke, 4px top radius)
function barSegmentPath(x, barW, y0, y1, rgb, roundTop) {
  const h = Math.abs(y1 - y0);
  const yy = Math.min(y0, y1);
  if (h < 2) {
    return `<rect x="${x.toFixed(1)}" y="${yy.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(h, 0.5).toFixed(1)}" fill="${rgbCss(rgb)}"/>`;
  }
  const inset = 0.75;
  const L = x + inset;
  const R = x + barW - inset;
  const T = yy + inset;
  const B = yy + h - inset;
  const r = Math.max(0, Math.min(4, (R - L) / 2, (B - T) / 2));
  const rs = roundTop ? r : 0;
  const d =
    `M${L.toFixed(1)},${(T + rs).toFixed(1)}` +
    (rs ? `Q${L.toFixed(1)},${T.toFixed(1)} ${(L + rs).toFixed(1)},${T.toFixed(1)}` : "") +
    `L${(R - rs).toFixed(1)},${T.toFixed(1)}` +
    (rs ? `Q${R.toFixed(1)},${T.toFixed(1)} ${R.toFixed(1)},${(T + rs).toFixed(1)}` : "") +
    `L${R.toFixed(1)},${B.toFixed(1)}L${L.toFixed(1)},${B.toFixed(1)}Z`;
  return `<path d="${d}" fill="${rgbCss(rgb, 0.5)}" stroke="${rgbCss(rgb)}" stroke-width="1.5" stroke-linejoin="round"/>`;
}

// SVG ring gauge (dreame-vacuum-card maintenance style)
function ringGaugeHtml(pct, size, stroke, tone, innerHtml, ariaLabel, customColor = "") {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const val = Math.max(0, Math.min(100, Number(pct) || 0));
  const dash = ((c * val) / 100).toFixed(2);
  const toneStyle = customColor ? `style="width:${size}px;height:${size}px;--tone:${customColor}"` : `style="width:${size}px;height:${size}px"`;
  return `
    <div class="ring ${escapeHtml(tone)}" ${toneStyle} role="img" aria-label="${escapeHtml(ariaLabel)}">
      <svg viewBox="0 0 ${size} ${size}" aria-hidden="true">
        <circle class="ring-track" cx="${size / 2}" cy="${size / 2}" r="${r.toFixed(2)}" stroke-width="${stroke}"></circle>
        <circle class="ring-value" cx="${size / 2}" cy="${size / 2}" r="${r.toFixed(2)}" stroke-width="${stroke}"
          stroke-dasharray="${dash} ${c.toFixed(2)}" transform="rotate(-90 ${size / 2} ${size / 2})"></circle>
      </svg>
      <div class="ring-inner">${innerHtml}</div>
    </div>
  `;
}

// ---------------------------------------------------------------------------
// Card & Sheet Styles (Home Assistant Design System, dreame-vacuum-card style)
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
  [role="button"]:focus-visible {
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

  .tile-icon .badge {
    position: absolute;
    top: -3px;
    right: -3px;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--error-color, #db4437);
    color: var(--text-primary-color, #ffffff);
    --mdc-icon-size: 12px;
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

  /* ---------------------------------------------------------- alerts */
  .alerts {
    display: flex;
    flex-direction: column;
    gap: var(--ha-space-2, 8px);
  }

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
    color: var(--alert-color);
    --mdc-icon-size: 22px;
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

  .alert.warning {
    --alert-color: var(--warning-color, #ffa600);
  }

  .alert.error {
    --alert-color: var(--error-color, #db4437);
  }

  .alert-actions,
  .alert > .text-button {
    flex: none;
    display: flex;
    align-items: center;
    align-self: center;
    gap: 2px;
    margin-inline-start: auto;
  }

  .alert-dismiss {
    flex: none;
    width: 32px;
    height: 32px;
    margin-inline-end: -4px;
    border-radius: 50%;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--secondary-text-color, #727272);
    --mdc-icon-size: 18px;
    transition: background 150ms ease, color 150ms ease;
  }

  .alert-dismiss:hover {
    background: color-mix(in srgb, var(--primary-text-color, #212121) 10%, transparent);
    color: var(--primary-text-color, #212121);
  }

  .text-button {
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    min-height: 36px;
    min-width: 36px;
    padding: 0 12px;
    border-radius: var(--ha-border-radius-pill, 9999px);
    font-size: var(--ha-font-size-m, 14px);
    font-weight: var(--ha-font-weight-medium, 500);
    color: var(--card-accent);
    --mdc-icon-size: 18px;
  }

  .text-button:hover {
    background: color-mix(in srgb, var(--card-accent) 12%, transparent);
  }

  /* ---------------------------------------------------------- chips (left-aligned scrollable strip) */
  .chips {
    display: flex;
    flex-wrap: nowrap;
    justify-content: flex-start;
    align-items: center;
    gap: var(--ha-space-2, 8px);
    overflow-x: auto;
    overscroll-behavior-x: contain;
    scrollbar-width: none;
    user-select: none;
    -webkit-user-select: none;
    --fade-start: 0px;
    --fade-end: 0px;
    -webkit-mask-image: linear-gradient(to right, transparent 0, #000 var(--fade-start), #000 calc(100% - var(--fade-end)), transparent 100%);
    mask-image: linear-gradient(to right, transparent 0, #000 var(--fade-start), #000 calc(100% - var(--fade-end)), transparent 100%);
  }

  .chips::-webkit-scrollbar {
    display: none;
  }

  .chips[data-more-start] {
    --fade-start: 28px;
  }

  .chips[data-more-end] {
    --fade-end: 28px;
  }

  .chips[data-dragging],
  .chips[data-dragging] * {
    cursor: grabbing;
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
    font-variant-numeric: tabular-nums;
    color: var(--primary-text-color, #212121);
    --mdc-icon-size: 18px;
    overflow: hidden;
  }

  .chip ha-icon {
    color: var(--chip-color, var(--secondary-text-color, #727272));
  }

  .chip .label {
    color: var(--secondary-text-color, #727272);
    font-weight: var(--ha-font-weight-normal, 400);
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

  button.chip:hover {
    background: color-mix(in srgb, var(--primary-text-color, #212121) 5%, transparent);
  }

  /* ---------------------------------------------------------- framed energy stage (map-wrap aesthetic) */
  .stage-wrap {
    position: relative;
    height: 266px;
    border-radius: var(--ha-border-radius-lg, 12px);
    overflow: hidden;
    padding: 10px;
    display: flex;
    flex-direction: column;
    gap: 8px;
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

  .stage-tools {
    flex: none;
    height: 28px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    min-width: 0;
  }

  .stage-pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 28px;
    min-width: 0;
    padding: 0 10px;
    border-radius: var(--ha-border-radius-pill, 9999px);
    background: var(--card-background-color, #ffffff);
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.14);
    font-size: var(--ha-font-size-s, 12px);
    font-weight: var(--ha-font-weight-medium, 500);
    font-variant-numeric: tabular-nums;
    color: var(--primary-text-color, #212121);
    white-space: nowrap;
    overflow: hidden;
  }

  .stage-pill span {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .stage-pill .label {
    color: var(--secondary-text-color, #727272);
    font-weight: var(--ha-font-weight-normal, 400);
  }

  .stage-pill.stepper {
    padding: 0 4px;
    gap: 2px;
  }

  .pill-nav {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    color: var(--secondary-text-color, #727272);
    --mdc-icon-size: 16px;
    flex: none;
  }

  .pill-nav:hover:not(:disabled) {
    background: color-mix(in srgb, var(--primary-text-color, #212121) 8%, transparent);
    color: var(--primary-text-color, #212121);
  }

  .pill-nav:disabled {
    opacity: 0.3;
    cursor: default;
  }

  .pill-clear {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 18px;
    height: 18px;
    margin-inline-end: -4px;
    border-radius: 50%;
    color: var(--secondary-text-color, #727272);
    --mdc-icon-size: 14px;
    flex: none;
  }

  .pill-clear:hover {
    background: color-mix(in srgb, var(--primary-text-color, #212121) 10%, transparent);
    color: var(--primary-text-color, #212121);
  }

  .range-pill {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 2px;
    height: 28px;
    padding: 2px;
    border-radius: var(--ha-border-radius-pill, 9999px);
    background: var(--card-background-color, #ffffff);
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.14);
  }

  .range-btn {
    height: 24px;
    padding: 0 8px;
    border-radius: var(--ha-border-radius-pill, 9999px);
    font-size: var(--ha-font-size-s, 12px);
    font-weight: var(--ha-font-weight-medium, 500);
    line-height: 24px;
    color: var(--secondary-text-color, #727272);
    transition: background 120ms ease, color 120ms ease;
    white-space: nowrap;
  }

  .range-btn:hover {
    color: var(--primary-text-color, #212121);
  }

  .range-btn[aria-checked="true"] {
    background: var(--card-accent);
    color: var(--text-primary-color, #ffffff);
  }

  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    flex: none;
  }

  .chart {
    position: relative;
    flex: none;
    height: 168px;
    touch-action: pan-y;
  }

  .chart svg {
    display: block;
    overflow: visible;
  }

  .chart svg .ylab {
    text-anchor: end;
    fill: var(--secondary-text-color, #727272);
    font-size: var(--ha-font-size-s, 12px);
  }

  .chart svg .xlab {
    text-anchor: middle;
    fill: var(--secondary-text-color, #727272);
    font-size: var(--ha-font-size-s, 12px);
  }

  .chart svg .grid {
    stroke: var(--divider-color, rgba(127, 127, 127, 0.2));
    stroke-width: 1;
  }

  .chart svg .grid-zero {
    stroke: var(--divider-color, rgba(127, 127, 127, 0.35));
    stroke-width: 1;
  }

  .chart svg .hover-band {
    fill: var(--secondary-text-color, #727272);
    opacity: 0.08;
  }

  .chart svg .bar-col {
    transition: opacity 120ms ease;
  }

  .chart svg.has-hover .bar-col {
    opacity: 0.42;
  }

  .chart svg.has-hover .bar-col.is-active {
    opacity: 1;
  }

  .chart svg .hit {
    fill: transparent;
    cursor: default;
  }

  .tooltip {
    position: absolute;
    z-index: 2;
    pointer-events: none;
    white-space: nowrap;
    background: var(--ha-card-background, var(--card-background-color, #ffffff));
    border: 1px solid var(--divider-color, rgba(127, 127, 127, 0.25));
    border-radius: var(--ha-border-radius-md, 8px);
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.18);
    padding: 8px 10px;
    font-size: var(--ha-font-size-s, 12px);
    line-height: 18px;
    color: var(--primary-text-color, #212121);
  }

  .tip-title {
    font-weight: var(--ha-font-weight-medium, 500);
    margin-bottom: 3px;
  }

  .tip-row {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .tip-marker {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    flex: none;
  }

  .tip-name {
    flex: 1;
    color: var(--secondary-text-color, #727272);
  }

  .tip-value {
    font-weight: var(--ha-font-weight-medium, 500);
    margin-inline-start: 14px;
    font-variant-numeric: tabular-nums;
  }

  .tip-total {
    border-top: 1px solid var(--divider-color, rgba(127, 127, 127, 0.2));
    margin-top: 4px;
    padding-top: 4px;
  }

  .tip-total .tip-name {
    color: var(--primary-text-color, #212121);
    font-weight: var(--ha-font-weight-medium, 500);
  }

  .stage-footer {
    flex: none;
    height: 34px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }

  .split-bar {
    display: flex;
    gap: 2px;
    height: 6px;
    border-radius: var(--ha-border-radius-pill, 9999px);
    overflow: hidden;
  }

  .split-bar span {
    min-width: 3px;
    border-radius: 2px;
  }

  .split-bar .empty-bar {
    flex: 1;
    background: var(--divider-color, rgba(127, 127, 127, 0.2));
  }

  .band-strip {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    flex-wrap: nowrap;
    overflow: hidden;
  }

  .band-pill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
    font-size: var(--ha-font-size-s, 12px);
    line-height: 18px;
    font-variant-numeric: tabular-nums;
    color: var(--primary-text-color, #212121);
    padding: 2px 4px;
    border-radius: 6px;
    white-space: nowrap;
  }

  .band-pill:hover {
    background: color-mix(in srgb, var(--primary-text-color, #212121) 6%, transparent);
  }

  .band-pill .pct {
    color: var(--secondary-text-color, #727272);
  }

  @container (max-width: 380px) {
    .band-kwh {
      display: none;
    }
  }

  .stage-empty {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    padding: 16px;
    text-align: center;
    color: var(--secondary-text-color, #727272);
    font-size: var(--ha-font-size-m, 14px);
    --mdc-icon-size: 32px;
  }

  /* ---------------------------------------------------------- segmented modes (exact dreame 42px) */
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

  /* ---------------------------------------------------------- quick metric tiles (exact dreame 2x2) */
  .quick {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--ha-space-2, 8px);
  }

  .quick.count-1 {
    grid-template-columns: minmax(0, 1fr);
  }

  .quick.count-3 > .quick-item:last-child {
    grid-column: 1 / -1;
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

  /* ---------------------------------------------------------- bottom sheet menu (exact dreame) */
  .menu {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: var(--ha-space-1, 4px);
  }

  .menu-item {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--ha-space-1, 4px);
    padding: var(--ha-space-2, 8px) 2px;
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

  .menu-item .menu-dot {
    position: absolute;
    top: 6px;
    right: calc(50% - 17px);
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--dot-color, var(--warning-color, #ffa600));
  }

  /* ---------------------------------------------------------- tabbed sheet dialog (exact dreame) */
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

  .dialog-tabs .chip {
    flex: none;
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

  /* ---------------------------------------------------------- sheet content (exact dreame patterns) */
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
    min-height: 48px;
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
    gap: var(--ha-space-4, 16px);
    min-height: 40px;
    text-align: start;
  }

  .row-icon {
    flex: none;
    color: var(--state-icon-color, #44739e);
    --mdc-icon-size: 22px;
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
    max-width: 52%;
    text-align: end;
    font-size: var(--ha-font-size-m, 14px);
    font-variant-numeric: tabular-nums;
    color: var(--secondary-text-color, #727272);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .row-value.strong {
    color: var(--primary-text-color, #212121);
    font-weight: var(--ha-font-weight-medium, 500);
  }

  /* Ring gauges & summary banners (dreame maintenance sheet style) */
  .ring {
    position: relative;
    flex: none;
    --tone: var(--card-accent);
  }

  .ring.ok {
    --tone: var(--success-color, #43a047);
  }

  .ring.warning {
    --tone: var(--warning-color, #ffa600);
  }

  .ring.error {
    --tone: var(--error-color, #db4437);
  }

  .ring svg {
    display: block;
    width: 100%;
    height: 100%;
  }

  .ring-track {
    fill: none;
    stroke: var(--tone);
    stroke-opacity: 0.18;
  }

  .ring-value {
    fill: none;
    stroke: var(--tone);
    stroke-linecap: round;
  }

  .ring-inner {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--tone);
    --mdc-icon-size: 20px;
  }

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

  .mt-summary.error {
    --tone: var(--error-color, #db4437);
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

  .mt-summary-pct {
    font-size: var(--ha-font-size-xl, 20px);
    font-weight: var(--ha-font-weight-medium, 500);
    font-variant-numeric: tabular-nums;
    color: var(--primary-text-color, #212121);
  }

  .mt-summary-pct small {
    font-size: var(--ha-font-size-s, 12px);
    color: var(--secondary-text-color, #727272);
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

  .mt-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--ha-space-2, 8px);
    margin-top: var(--ha-space-2, 8px);
  }

  .mt-grid.three {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  @media (max-width: 480px) {
    .mt-grid.three {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  .mt-tile {
    position: relative;
    display: flex;
    align-items: center;
    gap: var(--ha-space-3, 12px);
    padding: var(--ha-space-3, 12px);
    border: 1px solid var(--divider-color, rgba(0, 0, 0, 0.12));
    border-radius: var(--radius);
    text-align: start;
    overflow: hidden;
  }

  button.mt-tile:hover {
    background: color-mix(in srgb, var(--primary-text-color, #212121) 4%, transparent);
  }

  .mt-tile-text {
    display: flex;
    flex-direction: column;
    min-width: 0;
    font-size: var(--ha-font-size-s, 12px);
    line-height: 16px;
  }

  .mt-name {
    font-size: var(--ha-font-size-s, 12px);
    color: var(--secondary-text-color, #727272);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .mt-val {
    font-size: var(--ha-font-size-l, 16px);
    font-weight: var(--ha-font-weight-medium, 500);
    line-height: 22px;
    font-variant-numeric: tabular-nums;
    color: var(--primary-text-color, #212121);
  }

  /* Expandable bill cards (exact dreame room-card pattern) */
  .bill-list {
    display: flex;
    flex-direction: column;
    gap: var(--ha-space-2, 8px);
    margin-top: var(--ha-space-2, 8px);
  }

  .bill-card {
    border: 1px solid var(--divider-color, rgba(0, 0, 0, 0.12));
    border-radius: var(--radius);
    padding: 0 var(--ha-space-3, 12px);
  }

  .bill-head {
    display: flex;
    align-items: center;
    gap: var(--ha-space-3, 12px);
    min-height: 54px;
    width: 100%;
    text-align: start;
  }

  .bill-dot {
    position: relative;
    flex: none;
    width: 32px;
    height: 32px;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--bill-tone, var(--card-accent));
    --mdc-icon-size: 18px;
  }

  .bill-dot::before {
    content: "";
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background: var(--bill-tone, var(--card-accent));
    opacity: 0.18;
  }

  .bill-dot > * {
    position: relative;
  }

  .bill-info {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }

  .bill-title {
    font-size: var(--ha-font-size-m, 14px);
    font-weight: var(--ha-font-weight-medium, 500);
    line-height: 20px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .bill-sub {
    font-size: var(--ha-font-size-s, 12px);
    line-height: 16px;
    color: var(--secondary-text-color, #727272);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .bill-amount {
    flex: none;
    font-size: var(--ha-font-size-m, 14px);
    font-weight: var(--ha-font-weight-medium, 500);
    font-variant-numeric: tabular-nums;
  }

  .chevron {
    flex: none;
    color: var(--secondary-text-color, #727272);
    --mdc-icon-size: 20px;
    transition: transform 150ms ease-in-out;
  }

  .bill-card.open .chevron {
    transform: rotate(180deg);
  }

  .bill-card .group-rows {
    border-top: 1px solid var(--divider-color, rgba(0, 0, 0, 0.12));
  }

  .bill-card .sheet-link-wrap {
    padding: 8px 0 12px;
    display: flex;
    justify-content: flex-end;
  }

  /* Itemized Excel table inside Costs sheet */
  .items-table {
    width: 100%;
    border-collapse: collapse;
    font-size: var(--ha-font-size-s, 12px);
    line-height: 16px;
    font-variant-numeric: tabular-nums;
    margin-top: var(--ha-space-1, 4px);
  }

  .items-table th {
    text-align: start;
    color: var(--secondary-text-color, #727272);
    font-weight: var(--ha-font-weight-medium, 500);
    padding: 8px 4px;
    border-bottom: 1px solid var(--divider-color, rgba(0, 0, 0, 0.12));
  }

  .items-table th.num,
  .items-table td.num {
    text-align: end;
    white-space: nowrap;
  }

  .items-table td {
    padding: 9px 4px;
    border-bottom: 1px solid var(--divider-color, rgba(0, 0, 0, 0.1));
    vertical-align: top;
  }

  .items-table .item-desc {
    font-size: var(--ha-font-size-m, 14px);
    line-height: 18px;
    color: var(--primary-text-color, #212121);
  }

  .empty {
    margin: var(--ha-space-3, 12px) 0;
    font-size: var(--ha-font-size-s, 12px);
    color: var(--secondary-text-color, #727272);
  }

  @media (prefers-reduced-motion: reduce) {
    * {
      animation-duration: 1ms !important;
      transition-duration: 1ms !important;
    }
  }
`;

// ---------------------------------------------------------------------------
// Main Card Element
// ---------------------------------------------------------------------------
class AlperiaSupplyCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._config = {};
    this._hass = null;
    this._chartMode = "consumi";
    this._chartRange = "12m";
    this._selectedYear = null;
    this._pinnedIdx = null;
    this._activeSheet = null;
    this._expandedBills = new Set([0]);
    this._dismissedExpiries = new Map();
    this._lastSig = "";
    this._bound = false;
    this._entityMap = {};
    this._deviceName = "";
    this._anyEntityId = "";
    this._restoredCount = 0;
    this._chartWidth = 0;
    this._hoverIdx = null;
    this._ro = null;
    this._hideOutsideTooltip = (ev) => {
      if (this._hoverIdx !== null && !ev.composedPath().includes(this)) {
        this._clearChartHover();
      }
    };
  }

  static getConfigElement() {
    return document.createElement(EDITOR_TAG);
  }

  static getStubConfig(hass) {
    const deviceId = AlperiaSupplyCard._findFirstAlperiaDevice(hass);
    return {
      type: `custom:${CARD_TAG}`,
      ...(deviceId ? { device_id: deviceId } : {}),
      default_tab: "consumi",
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
    if (!config) {
      throw new Error("Invalid configuration");
    }
    const mode = config.default_tab === "bollette" ? "bollette" : "consumi";
    const changedMode = this._config?.default_tab !== config.default_tab;
    this._config = { ...config, default_tab: mode };
    if (changedMode) {
      this._chartMode = mode;
      this._hoverIdx = null;
    }
    this._lastSig = "";
    if (this._hass) {
      this._update(true);
    }
  }

  getCardSize() {
    let px = 128; // header + bottom menu + padding
    if (!this._config?.compact) px += 332; // segmented tabs + energy chart stage
    if (Array.isArray(this._config?.badges) && this._config.badges.length > 0) px += 44;
    const infoCount = this._getEnabledList(
      this._config?.info_cards,
      ALL_INFO_CARDS,
      DEFAULT_INFO_CARDS
    ).length;
    if (infoCount > 2) px += 124;
    else if (infoCount > 0) px += 64;
    return Math.max(3, Math.ceil(px / 50));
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

  connectedCallback() {
    if (typeof document !== "undefined") {
      document.addEventListener("pointerdown", this._hideOutsideTooltip);
    }
    if (typeof ResizeObserver !== "undefined") {
      this._ro = new ResizeObserver(() => {
        const chart = this.shadowRoot?.querySelector(".chart");
        const w = chart ? Math.floor(chart.clientWidth) : 0;
        if (w && w !== this._chartWidth) {
          this._chartWidth = w;
          this._renderActiveChart();
        }
        const chips = this.shadowRoot?.querySelector(".chips");
        if (chips) this._updateStripFade(chips);
      });
      const rootEl = this.shadowRoot?.getElementById("root");
      if (rootEl) this._ro.observe(rootEl);
    }
  }

  _updateStripFade(el) {
    if (!el || !el.scrollWidth) return;
    const moreStart = el.scrollLeft > 2;
    const moreEnd = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    if (moreStart) el.setAttribute("data-more-start", "");
    else el.removeAttribute("data-more-start");
    if (moreEnd) el.setAttribute("data-more-end", "");
    else el.removeAttribute("data-more-end");
  }

  _wireScrollStrip(el) {
    if (!el) return;
    this._updateStripFade(el);
    el.addEventListener("scroll", () => this._updateStripFade(el), { passive: true });
    el.addEventListener(
      "wheel",
      (ev) => {
        if (el.scrollWidth <= el.clientWidth) return;
        const delta = Math.abs(ev.deltaX) > Math.abs(ev.deltaY) ? ev.deltaX : ev.deltaY;
        if (!delta) return;
        ev.preventDefault();
        el.scrollLeft += delta;
        this._updateStripFade(el);
      },
      { passive: false }
    );
    let dragging = false;
    let moved = false;
    let startX = 0;
    let startScroll = 0;
    el.addEventListener("pointerdown", (ev) => {
      if (ev.pointerType !== "mouse" || ev.button !== 0 || el.scrollWidth <= el.clientWidth) return;
      dragging = true;
      moved = false;
      startX = ev.clientX;
      startScroll = el.scrollLeft;
    });
    el.addEventListener("pointermove", (ev) => {
      if (!dragging) return;
      const dx = ev.clientX - startX;
      if (!moved && Math.abs(dx) > 4) {
        moved = true;
        el.setAttribute("data-dragging", "");
        el.setPointerCapture?.(ev.pointerId);
      }
      if (moved) {
        el.scrollLeft = startScroll - dx;
        this._updateStripFade(el);
      }
    });
    const endDrag = (ev) => {
      if (!dragging) return;
      dragging = false;
      el.removeAttribute("data-dragging");
      if (moved) {
        el.releasePointerCapture?.(ev.pointerId);
        // Suppress accidental chip click right after a drag gesture
        const blockClick = (ce) => {
          ce.stopPropagation();
          ce.preventDefault();
        };
        el.addEventListener("click", blockClick, { capture: true, once: true });
        setTimeout(() => el.removeEventListener("click", blockClick, { capture: true }), 80);
      }
    };
    el.addEventListener("pointerup", endDrag);
    el.addEventListener("pointercancel", endDrag);
  }

  disconnectedCallback() {
    if (typeof document !== "undefined") {
      document.removeEventListener("pointerdown", this._hideOutsideTooltip);
    }
    this._ro?.disconnect();
  }

  _clearChartHover() {
    this._hoverIdx = null;
    const chartEl = this.shadowRoot?.querySelector(".chart");
    if (!chartEl) return;
    const tip = chartEl.querySelector(".tooltip");
    const svg = chartEl.querySelector("svg");
    const band = svg?.querySelector(".hover-band");
    if (tip) tip.hidden = true;
    if (band) band.setAttribute("width", 0);
    if (svg) {
      svg.classList?.remove("has-hover");
      for (const col of svg.querySelectorAll?.(".bar-col.is-active") || []) {
        col.classList?.remove("is-active");
      }
    }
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
    const alt = parseColor(cs?.getPropertyValue("--energy-grid-return-color") || "#8353d1", [131, 83, 209]);
    const error = parseColor(cs?.getPropertyValue("--error-color") || "#db4437", [219, 68, 55]);
    const warning = parseColor(cs?.getPropertyValue("--warning-color") || "#ffa600", [255, 166, 0]);
    return {
      base,
      f1: labShade(base, 0, dark),
      f2: labShade(base, 1, dark),
      f3: labShade(base, 2, dark),
      alt,
      error,
      warning,
      catEnergy: labShade(base, 0, dark),
      catNetwork: labShade(base, 1, dark),
      catSystem: labShade(base, 2, dark),
      catExcise: alt,
    };
  }

  _resolveDeviceEntities() {
    const hass = this._hass;
    const map = {};
    if (!hass) return { map, deviceId: "", deviceName: "" };

    let deviceId = this._config.device_id || "";
    if (!deviceId) {
      deviceId = AlperiaSupplyCard._findFirstAlperiaDevice(hass);
    }

    const dev = deviceId && hass.devices ? hass.devices[deviceId] : null;
    const deviceName = dev?.name_by_user || dev?.name || "";

    // An entity of the device for more-info when nothing is usable, and how many
    // were left restored (the integration did not load)
    let anyEntityId = "";
    let restoredCount = 0;

    if (deviceId && hass.entities) {
      const candidates = [];
      for (const [eid, entry] of Object.entries(hass.entities)) {
        if (!entry || entry.device_id !== deviceId) continue;
        const stateObj = hass.states?.[eid];
        if (!anyEntityId || entry.translation_key === "offer_name") anyEntityId = eid;
        if (stateObj?.attributes?.restored === true) {
          restoredCount++;
          continue;
        }
        candidates.push({ eid, entry, stateObj });
      }

      for (const { eid, entry, stateObj } of candidates) {
        let key = entry.translation_key;
        if (!key) {
          key = KNOWN_KEYS.find((k) => eid.endsWith(`_${k}`));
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

  // "ok"; "offline" when the entities are unavailable or were left restored
  // because the integration did not load; "waiting" when they are only unknown
  // (first update still pending). The refresh button is "unknown" until pressed.
  _dataState() {
    const items = Object.entries(this._entityMap)
      .filter(([key]) => key !== "refresh_data")
      .map(([, item]) => item);
    if (items.length === 0) return this._restoredCount > 0 ? "offline" : "ok";
    if (items.some((e) => isUsableState(e.stateObj))) return "ok";
    return items.some((e) => !e.stateObj || e.stateObj.state === "unavailable") ? "offline" : "waiting";
  }

  _computeSignature(map, deviceName) {
    const hass = this._hass;
    const parts = [
      this._chartMode,
      this._chartRange,
      String(this._selectedYear ?? ""),
      String(this._pinnedIdx ?? ""),
      // The open sheet and the expanded bills only change the dialog, which is
      // redrawn directly: in the signature they cost a second full redraw.
      this._config.title || "",
      this._config.subtitle || "",
      this._config.icon || "",
      this._config.color || "",
      String(Boolean(this._config.compact)),
      String(Boolean(this._config.hide_expiry_alert)),
      Array.isArray(this._config.badges) ? this._config.badges.join(",") : "*",
      Array.isArray(this._config.info_cards) ? this._config.info_cards.join(",") : "*",
      deviceName,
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
    if (Array.isArray(this._config.badges)) {
      for (const b of this._config.badges) {
        if (typeof b === "string" && b.includes(".")) {
          const st = hass?.states?.[b];
          parts.push(`b:${b}:${st?.state ?? ""}:${st?.last_updated ?? ""}`);
        }
      }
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
    if (!force && sig === this._lastSig) {
      return;
    }
    this._lastSig = sig;
    this._render();
  }

  _getEntity(key) {
    return this._entityMap[key] || null;
  }

  _getState(key) {
    return this._entityMap[key]?.stateObj || null;
  }

  _getAttr(key, attr, fallback = null) {
    const val = this._getState(key)?.attributes?.[attr];
    return val !== undefined ? val : fallback;
  }

  _resolveBadgeEntity(item) {
    if (typeof item !== "string" || !item.trim()) return null;
    const raw = item.trim();
    const hass = this._hass;
    if (raw.includes(".")) {
      const stateObj = hass?.states?.[raw] || null;
      const entry = hass?.entities?.[raw] || null;
      const key =
        entry?.translation_key || KNOWN_KEYS.find((k) => raw.endsWith(`_${k}`)) || "";
      return { entityId: raw, stateObj, entry, key };
    }
    const key = BADGE_ALIASES[raw] || raw;
    const mapped = this._entityMap[key];
    if (!mapped) return null;
    return {
      entityId: mapped.entityId,
      stateObj: mapped.stateObj,
      entry: hass?.entities?.[mapped.entityId] || null,
      key,
    };
  }

  _formatBadgeState(entityId, stateObj, key, t) {
    const hass = this._hass;
    if (key === "sdd_active") {
      return stateObj.state === "on" ? t.chip_sdd_on : t.chip_sdd_off;
    }
    if (key === "annual_consumption") {
      const n = Number(stateObj.state);
      if (!Number.isNaN(n)) return `${fmtNum(hass, n, 0)} kWh`;
    }
    if (key === "yearly_spend") {
      const n = Number(stateObj.state);
      if (!Number.isNaN(n)) return fmtMoney(hass, n);
    }
    if (typeof hass?.formatEntityState === "function") {
      try {
        const formatted = hass.formatEntityState(stateObj);
        if (formatted !== undefined && formatted !== null && formatted !== "") {
          return String(formatted);
        }
      } catch {
        // Fallback below
      }
    }
    const dc = stateObj.attributes?.device_class;
    const unit = stateObj.attributes?.unit_of_measurement;
    if (dc === "date") return fmtDate(hass, stateObj.state);
    if (unit === "€") return fmtMoney(hass, stateObj.state);
    const num = Number(stateObj.state);
    if (unit && !Number.isNaN(num)) return `${fmtNum(hass, num, 2)} ${unit}`;
    if (entityId.startsWith("binary_sensor.")) {
      return stateObj.state === "on" ? t.chip_sdd_on : t.chip_sdd_off;
    }
    return String(stateObj.state ?? "-");
  }

  _renderBadgeChip(item, t) {
    const resolved = this._resolveBadgeEntity(item);
    if (!resolved || !resolved.entityId || !isUsableState(resolved.stateObj)) return "";
    const hass = this._hass;
    const { entityId, stateObj, entry, key } = resolved;

    let icon = stateObj.attributes?.icon || KEY_ICONS[key] || "mdi:information-outline";
    if (!stateObj.attributes?.icon && key === "last_invoice_status") {
      const st = String(stateObj.state || "").toLowerCase();
      if (st === "paid") icon = "mdi:receipt-text-check";
      else if (st === "unpaid") icon = "mdi:receipt-text-clock";
      else if (st === "overdue") icon = "mdi:receipt-text-remove";
    }

    let label = "";
    if (key === "annual_consumption") label = t.chip_annual;
    else if (key === "yearly_spend") label = t.chip_yearly_spend;
    else if (key === "sdd_active") label = t.chip_sdd;
    else if (key === "unread_notifications") label = "";
    else if (entry?.name) {
      label = String(entry.name);
    } else {
      let fn = String(stateObj.attributes?.friendly_name || entityId);
      const dev = entry?.device_id ? hass?.devices?.[entry.device_id] : null;
      const devNames = [dev?.name_by_user, dev?.name, this._deviceName].filter(Boolean);
      for (const dn of devNames) {
        if (fn.startsWith(`${dn} `) && fn.length > dn.length + 1) {
          fn = fn.slice(dn.length + 1).trim();
          break;
        }
      }
      label = fn;
    }

    const value = this._formatBadgeState(entityId, stateObj, key, t);

    let chipColor = "";
    if (key === "sdd_active" && stateObj.state === "on") {
      chipColor = "var(--success-color, #43a047)";
    } else if (key === "overdue_invoices" && stateObj.state === "on") {
      chipColor = "var(--error-color, #db4437)";
    } else if ((key === "unpaid_invoices" || key === "offer_expiring_soon") && stateObj.state === "on") {
      chipColor = "var(--warning-color, #ffa600)";
    } else if (key === "unread_notifications" && Number(stateObj.state) > 0) {
      chipColor = "var(--card-accent)";
    } else if (key === "last_invoice_status") {
      const st = String(stateObj.state || "").toLowerCase();
      if (st === "paid") chipColor = "var(--success-color, #43a047)";
      else if (st === "overdue") chipColor = "var(--error-color, #db4437)";
      else if (st === "unpaid") chipColor = "var(--warning-color, #ffa600)";
    }

    return `
      <button type="button" class="chip" ${chipColor ? `style="--chip-color:${chipColor}"` : ""} data-action="more-info" data-key="${escapeHtml(entityId)}">
        <ha-icon icon="${escapeHtml(icon)}" aria-hidden="true"></ha-icon>
        ${label ? `<span class="label">${escapeHtml(label)}</span>` : ""}
        <span>${escapeHtml(value)}</span>
      </button>
    `;
  }

  _getEnabledList(cfgVal, allItems, defaultItems = allItems) {
    if (!Array.isArray(cfgVal)) return defaultItems;
    const valid = new Set(allItems);
    return cfgVal.filter((id) => valid.has(id));
  }

  _getExpiryDismissContext() {
    const pod = this._getAttr("offer_name", "pod", "");
    const supplyKey = pod || this._config.device_id || "default";
    const expState = this._getState("offer_expiry_date");
    const expDateIso = isUsableState(expState) ? String(expState.state).slice(0, 10) : "active";
    return { supplyKey, expDateIso };
  }

  _isExpiryDismissed(supplyKey, expDateIso) {
    if (this._dismissedExpiries.get(supplyKey) === expDateIso) {
      return true;
    }
    try {
      const raw = window.localStorage?.getItem(EXPIRY_DISMISS_STORAGE_KEY);
      if (!raw) return false;
      const stored = JSON.parse(raw);
      return Boolean(stored && typeof stored === "object" && stored[supplyKey] === expDateIso);
    } catch {
      return false;
    }
  }

  _dismissExpiryAlert(supplyKey, expDateIso) {
    this._dismissedExpiries.set(supplyKey, expDateIso);
    try {
      const raw = window.localStorage?.getItem(EXPIRY_DISMISS_STORAGE_KEY);
      const stored = raw ? JSON.parse(raw) : {};
      const next = stored && typeof stored === "object" ? stored : {};
      next[supplyKey] = expDateIso;
      window.localStorage?.setItem(EXPIRY_DISMISS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors (private mode / restricted iframe); in-memory Map still applies
    }
  }

  _openMoreInfo(keyOrEntityId) {
    const eid = this._entityMap[keyOrEntityId]?.entityId || keyOrEntityId;
    if (!eid) return;
    fireEvent(this, "hass-more-info", { entityId: eid });
  }

  _openSheet(sheetId) {
    this._activeSheet = sheetId;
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
      } else if (action === "mode") {
        const nextMode = btn.dataset.mode;
        if (nextMode && nextMode !== this._chartMode) {
          this._chartMode = nextMode;
          this._hoverIdx = null;
          this._pinnedIdx = null;
          this._update(true);
        }
      } else if (action === "range") {
        const nextRange = btn.dataset.range;
        if (nextRange && nextRange !== this._chartRange) {
          this._chartRange = nextRange;
          this._hoverIdx = null;
          this._pinnedIdx = null;
          this._update(true);
        }
      } else if (action === "year-prev" || action === "year-next") {
        const { years, activeYear } = this._getStageDataset(this._chartMode);
        const curIdx = years.indexOf(activeYear);
        const nextIdx = action === "year-prev" ? curIdx - 1 : curIdx + 1;
        if (nextIdx >= 0 && nextIdx < years.length) {
          this._selectedYear = years[nextIdx];
          this._hoverIdx = null;
          this._pinnedIdx = null;
          this._update(true);
        }
      } else if (action === "unpin-bar") {
        this._pinnedIdx = null;
        this._hoverIdx = null;
        this._update(true);
      } else if (action === "sheet") {
        const sheetId = btn.dataset.sheet;
        if (sheetId) this._openSheet(sheetId);
      } else if (action === "toggle-bill") {
        const idx = Number(btn.dataset.index);
        if (this._expandedBills.has(idx)) this._expandedBills.delete(idx);
        else this._expandedBills.add(idx);
        this._renderSheet();
      } else if (action === "dismiss-expiry") {
        const { supplyKey, expDateIso } = this._getExpiryDismissContext();
        this._dismissExpiryAlert(supplyKey, expDateIso);
        this._update(true);
      } else if (action === "setup") {
        navigateTo(btn.dataset.url || URL_SETUP);
      }
    };

    this.shadowRoot.getElementById("root").addEventListener("click", handleAction);
    this.shadowRoot.getElementById("sheet-tabs").addEventListener("click", handleAction);
    this.shadowRoot.getElementById("sheet-content").addEventListener("click", handleAction);
  }

  // -------------------------------------------------------------------------
  // Main Card Render (Compact, Constant-Height, Dreame-Style Native HA Card)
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
            <div class="tile-icon"><ha-icon icon="mdi:transmission-tower" aria-hidden="true"></ha-icon></div>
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

    const offerState = this._getState("offer_name");
    const statusState = this._getState("supply_status");
    const offerName = isUsableState(offerState) ? offerState.state : "";
    const pod = this._getAttr("offer_name", "pod", "");
    let cleanDeviceName = this._deviceName || "";
    if (!this._config.title && pod && cleanDeviceName.endsWith(`(${pod})`)) {
      cleanDeviceName = cleanDeviceName.slice(0, -(pod.length + 2)).trim();
    }
    const title = this._config.title || cleanDeviceName || t.card_name;
    const iconName = this._config.icon || "mdi:transmission-tower";

    const normStatus = (statusState?.state || "active").toLowerCase();
    const abnormalStatus =
      normStatus !== "active"
        ? t[`status_${normStatus}`] || (statusState ? hass.formatEntityState?.(statusState) : "")
        : "";

    const hasOverdue = this._getState("overdue_invoices")?.state === "on";
    const hasUnpaid = this._getState("unpaid_invoices")?.state === "on";
    const expiringSoon = this._getState("offer_expiring_soon")?.state === "on";

    const tileColor = normStatus === "ceased" || normStatus === "canceled"
      ? "var(--state-inactive-color, #9e9e9e)"
      : hasOverdue
        ? "var(--error-color, #db4437)"
        : hasUnpaid
          ? "var(--warning-color, #ffa600)"
          : "var(--card-accent)";

    const customSubtitle =
      this._config.subtitle !== undefined ? String(this._config.subtitle).trim() : "";
    const baseSubtitle = customSubtitle || offerName;
    const subtitle = [baseSubtitle, abnormalStatus].filter(Boolean).join(" · ") || t.card_name;

    const lastBillVal = numState(this._getState("last_invoice_amount"));

    // 1. Header
    const headerHtml = `
      <div class="tile" style="--tile-color:${tileColor}">
        <button type="button" class="tile-main" data-action="more-info" data-key="offer_name">
          <div class="tile-icon">
            <ha-icon icon="${escapeHtml(iconName)}" aria-hidden="true"></ha-icon>
            ${hasOverdue ? `<span class="badge"><ha-icon icon="mdi:exclamation-thick" aria-hidden="true"></ha-icon></span>` : ""}
          </div>
          <div class="tile-info">
            <span class="primary">${escapeHtml(title)}</span>
            <span class="secondary">${escapeHtml(subtitle)}</span>
          </div>
        </button>
      </div>
    `;

    // 2. Actionable Alerts (only when needed)
    const alerts = [];
    if (hasOverdue) {
      const bal = fmtMoney(hass, numState(this._getState("unpaid_balance")));
      const due = fmtDate(hass, this._getState("last_invoice_due_date")?.state);
      alerts.push({
        type: "error",
        icon: "mdi:alert-circle-outline",
        title: `${t.alert_overdue} · ${bal}`,
        text: `${t.due_on} ${due}`,
        actionLabel: t.alert_open_bills,
        sheet: "bollette",
      });
    } else if (hasUnpaid) {
      const bal = fmtMoney(hass, numState(this._getState("unpaid_balance")));
      const due = fmtDate(hass, this._getState("last_invoice_due_date")?.state);
      alerts.push({
        type: "warning",
        icon: "mdi:clock-alert-outline",
        title: `${t.alert_unpaid} · ${bal}`,
        text: `${t.due_on} ${due}`,
        actionLabel: t.alert_open_bills,
        sheet: "bollette",
      });
    }
    const { supplyKey: expiryDismissKey, expDateIso } = this._getExpiryDismissContext();
    const expiryIgnored =
      Boolean(this._config.hide_expiry_alert) || this._isExpiryDismissed(expiryDismissKey, expDateIso);
    const showExpiringAlert = expiringSoon && !expiryIgnored;
    if (showExpiringAlert) {
      const expDate = fmtDate(hass, this._getState("offer_expiry_date")?.state);
      const days = this._getAttr("offer_name", "days_to_offer_expiry", null);
      const detail = days !== null ? `${expDate} · ${days >= 0 ? `${days} ${t.days_left}` : t.expired_ago}` : expDate;
      alerts.push({
        type: "warning",
        icon: "mdi:calendar-alert",
        title: t.alert_expiring,
        text: detail,
        actionLabel: t.alert_open_contract,
        sheet: "contratto",
        dismissAction: "dismiss-expiry",
      });
    }

    const alertsHtml = alerts.length
      ? `<div class="alerts">${alerts
          .map(
            (a) => `
          <div class="alert ${a.type}" role="${a.type === "error" ? "alert" : "status"}">
            <ha-icon icon="${a.icon}" aria-hidden="true"></ha-icon>
            <div class="alert-text">
              <div class="alert-title">${escapeHtml(a.title)}</div>
              ${a.text ? `<div>${escapeHtml(a.text)}</div>` : ""}
            </div>
            ${
              a.sheet || a.dismissAction
                ? `<div class="alert-actions">
                    ${a.sheet ? `<button type="button" class="text-button" data-action="sheet" data-sheet="${a.sheet}">${escapeHtml(a.actionLabel)}</button>` : ""}
                    ${a.dismissAction ? `<button type="button" class="alert-dismiss" data-action="${a.dismissAction}" aria-label="${escapeHtml(t.alert_dismiss)}" title="${escapeHtml(t.alert_dismiss)}"><ha-icon icon="mdi:close" aria-hidden="true"></ha-icon></button>` : ""}
                  </div>`
                : ""
            }
          </div>
        `
          )
          .join("")}</div>`
      : "";

    // 3. Bordered Status Chips Strip (customizable with any Alperia entity; empty by default)
    const configuredBadges = Array.isArray(this._config.badges) ? this._config.badges : [];
    const chips = configuredBadges.map((item) => this._renderBadgeChip(item, t)).filter(Boolean);
    const chipsHtml = chips.length ? `<div class="chips">${chips.join("")}</div>` : "";

    // 4. Framed Energy Stage + 5. Segmented Switcher (hidden in compact mode)
    const stageHtml = this._config.compact ? "" : this._renderStage(t, palette);
    const segmentedHtml = this._config.compact
      ? ""
      : `
        <div class="segmented" role="radiogroup" aria-label="${escapeHtml(title)}">
          <button type="button" class="option" role="radio" aria-checked="${this._chartMode === "consumi" ? "true" : "false"}" data-action="mode" data-mode="consumi">
            <ha-icon icon="mdi:chart-bar" aria-hidden="true"></ha-icon>
            <span>${escapeHtml(t.mode_consumi)}</span>
          </button>
          <button type="button" class="option" role="radio" aria-checked="${this._chartMode === "bollette" ? "true" : "false"}" data-action="mode" data-mode="bollette">
            <ha-icon icon="mdi:receipt-text-outline" aria-hidden="true"></ha-icon>
            <span>${escapeHtml(t.mode_bollette)}</span>
          </button>
        </div>
      `;

    // 6. Quick 2x2 Tinted Tiles (exact Dreame .quick style)
    const consVal = numState(this._getState("last_billed_consumption"));
    const f1 = numState(this._getState("consumption_f1"));
    const f2 = numState(this._getState("consumption_f2"));
    const f3 = numState(this._getState("consumption_f3"));
    const bandSum = (f1 || 0) + (f2 || 0) + (f3 || 0);
    const unitPriceVal = numState(this._getState("energy_unit_price"));
    const effCostVal = numState(this._getState("effective_kwh_cost"));
    const maxPowerVal = numState(this._getState("max_power_drawn"));
    const powerPct = numState(this._getState("power_utilization"));
    const lastStatus = (this._getState("last_invoice_status")?.state || "").toLowerCase();

    let dominantBandTxt = "";
    if (bandSum > 0) {
      const bands = [
        ["F1", f1 || 0],
        ["F2", f2 || 0],
        ["F3", f3 || 0],
      ].sort((a, b) => b[1] - a[1]);
      dominantBandTxt = `${bands[0][0]} ${fmtPercent(hass, bands[0][1], bandSum)}`;
    }

    const powerSubCls =
      powerPct !== null && powerPct >= 90 ? "err" : powerPct !== null && powerPct >= 75 ? "warn" : "";
    const billSubTxt =
      lastStatus === "paid" ? t.bill_paid : lastStatus === "overdue" ? t.bill_overdue : lastStatus === "unpaid" ? t.bill_unpaid : "";
    const billSubCls =
      lastStatus === "paid" ? "ok" : lastStatus === "overdue" ? "err" : lastStatus === "unpaid" ? "warn" : "";

    const quickRenderers = {
      consumption: () => `
        <button type="button" class="quick-item" data-action="more-info" data-key="last_billed_consumption">
          <span class="quick-label">${escapeHtml(t.quick_consumption)}</span>
          <div class="quick-row">
            <span class="quick-value">${consVal !== null ? `${escapeHtml(fmtNum(hass, consVal, 1))} kWh` : "-"}</span>
            ${dominantBandTxt ? `<span class="quick-sub">${escapeHtml(dominantBandTxt)}</span>` : ""}
          </div>
        </button>
      `,
      energy_price: () => `
        <button type="button" class="quick-item" data-action="sheet" data-sheet="costi">
          <span class="quick-label">${escapeHtml(t.quick_energy_price)}</span>
          <div class="quick-row">
            <span class="quick-value">${unitPriceVal !== null ? `${escapeHtml(fmtNum(hass, unitPriceVal, 3, 3))} €/kWh` : "-"}</span>
            ${effCostVal !== null ? `<span class="quick-sub">${escapeHtml(fmtNum(hass, effCostVal, 2))} ${escapeHtml(t.all_in_short)}</span>` : ""}
          </div>
        </button>
      `,
      peak_power: () => `
        <button type="button" class="quick-item" data-action="sheet" data-sheet="contatore">
          <span class="quick-label">${escapeHtml(t.quick_peak_power)}</span>
          <div class="quick-row">
            <span class="quick-value">${maxPowerVal !== null ? `${escapeHtml(fmtNum(hass, maxPowerVal, 2))} kW` : "-"}</span>
            ${powerPct !== null ? `<span class="quick-sub ${powerSubCls}">${escapeHtml(fmtNum(hass, powerPct, 0))}%</span>` : ""}
          </div>
        </button>
      `,
      last_bill: () => `
        <button type="button" class="quick-item" data-action="sheet" data-sheet="bollette">
          <span class="quick-label">${escapeHtml(t.quick_last_bill)}</span>
          <div class="quick-row">
            <span class="quick-value">${lastBillVal !== null ? escapeHtml(fmtMoney(hass, lastBillVal)) : "-"}</span>
            ${billSubTxt ? `<span class="quick-sub ${billSubCls}">${escapeHtml(billSubTxt)}</span>` : ""}
          </div>
        </button>
      `,
    };

    const enabledInfoCards = this._getEnabledList(
      this._config.info_cards,
      ALL_INFO_CARDS,
      DEFAULT_INFO_CARDS
    );
    const quickTiles = enabledInfoCards.map((id) => quickRenderers[id]?.() || "").filter(Boolean);
    const quickHtml = quickTiles.length
      ? `<div class="quick count-${quickTiles.length}">${quickTiles.join("")}</div>`
      : "";

    // 7. Bottom Sheet Menu Bar (exact Dreame .menu)
    const menuDots = {
      bollette: hasOverdue ? "var(--error-color, #db4437)" : hasUnpaid ? "var(--warning-color, #ffa600)" : "",
      contatore: powerPct !== null && powerPct >= 85 ? "var(--warning-color, #ffa600)" : "",
      contratto: showExpiringAlert ? "var(--warning-color, #ffa600)" : "",
    };

    const menuHtml = `
      <div class="menu">
        ${SHEETS.map(
          (s) => `
          <button type="button" class="menu-item" data-action="sheet" data-sheet="${s.id}">
            ${menuDots[s.id] ? `<span class="menu-dot" style="--dot-color:${menuDots[s.id]}"></span>` : ""}
            <ha-icon icon="${s.icon}" aria-hidden="true"></ha-icon>
            <span>${escapeHtml(t[s.key])}</span>
          </button>
        `
        ).join("")}
      </div>
    `;

    root.innerHTML = `${headerHtml}${alertsHtml}${chipsHtml}${segmentedHtml}${stageHtml}${quickHtml}${menuHtml}`;

    if (this._ro) {
      this._ro.disconnect();
      this._ro.observe(root);
    }

    const chipsEl = root.querySelector(".chips");
    if (chipsEl) {
      this._wireScrollStrip(chipsEl);
    }

    const chartEl = root.querySelector(".chart");
    if (chartEl) {
      this._chartWidth = chartEl.clientWidth || this._chartWidth || 460;
      this._renderActiveChart();
    }

    if (this._activeSheet) {
      this._renderSheet();
    }
  }

  // Alperia data unavailable: the header and one alert, nothing that would show
  // empty or stale values as if they were real
  _renderUnavailable(root, t, state) {
    const hass = this._hass;
    if (this._activeSheet) this._closeSheet();
    const isAdmin = hass?.user?.is_admin !== false;
    const offline = state === "offline";

    // The POD attribute is gone too: drop a trailing "(IT...)" from the device name
    const cleanDeviceName = (this._deviceName || "").replace(/\s*\(IT[0-9A-Z]+\)$/, "");
    const title = this._config.title || cleanDeviceName || t.card_name;
    const customSubtitle =
      this._config.subtitle !== undefined ? String(this._config.subtitle).trim() : "";
    const subtitle = [customSubtitle, offline ? t.unavailable : t.waiting_short].filter(Boolean).join(" · ");
    const iconName = this._config.icon || "mdi:transmission-tower";
    const infoEid = this._entityMap.offer_name?.entityId || this._anyEntityId;
    const tileInner = `
      <div class="tile-icon">
        <ha-icon icon="${escapeHtml(iconName)}" aria-hidden="true"></ha-icon>
      </div>
      <div class="tile-info">
        <span class="primary">${escapeHtml(title)}</span>
        <span class="secondary">${escapeHtml(subtitle)}</span>
      </div>
    `;

    root.innerHTML = `
      <div class="tile" style="--tile-color:var(--state-unavailable-color, var(--disabled-text-color, #bdbdbd))">
        ${
          infoEid
            ? `<button type="button" class="tile-main" data-action="more-info" data-key="${escapeHtml(infoEid)}">${tileInner}</button>`
            : `<div class="tile-main">${tileInner}</div>`
        }
      </div>
      <div class="alerts">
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
      </div>
    `;
  }

  _getStageDataset(mode) {
    if (mode === "bollette") {
      const raw = this._getAttr("last_invoice_amount", "invoices_history", []);
      const chrono = Array.isArray(raw)
        ? [...raw].reverse().map((inv) => {
            const iso = inv.period_end || inv.document_date || "";
            const yr = Number(iso.slice(0, 4));
            return { ...inv, _year: Number.isInteger(yr) && yr > 2000 ? yr : null };
          })
        : [];
      const years = [...new Set(chrono.map((x) => x._year).filter(Boolean))].sort((a, b) => a - b);
      const activeYear =
        this._selectedYear && years.includes(this._selectedYear)
          ? this._selectedYear
          : years[years.length - 1] || null;
      let items = chrono;
      if (this._chartRange === "6m") items = chrono.slice(-6);
      else if (this._chartRange === "12m") items = chrono.slice(-12);
      else if (this._chartRange === "year" && activeYear) {
        items = chrono.filter((x) => x._year === activeYear);
      }
      return { all: chrono, items, years, activeYear };
    }

    // Consumi dataset with automatic calendar year inference fallback
    const raw = this._getAttr("last_billed_consumption", "monthly_history", []);
    const arr = Array.isArray(raw) ? raw.map((m) => ({ ...m })) : [];
    const anchorIso = this._getAttr("last_invoice_amount", "period_end", "") || new Date().toISOString().slice(0, 10);
    const anchorYear = Number(anchorIso.slice(0, 4)) || new Date().getFullYear();
    const anchorMonth = Number(anchorIso.slice(5, 7)) || 12;
    let curYr = anchorYear;
    let prevM = null;
    for (let i = arr.length - 1; i >= 0; i--) {
      if (arr[i].year) {
        curYr = Number(arr[i].year);
        prevM = Number(arr[i].month_num) || prevM;
        continue;
      }
      const mNum = Number(arr[i].month_num);
      if (Number.isInteger(mNum) && mNum >= 1 && mNum <= 12) {
        if (prevM === null) {
          if (mNum > anchorMonth) curYr -= 1;
        } else if (mNum > prevM) {
          curYr -= 1;
        }
        arr[i].year = curYr;
        prevM = mNum;
      }
    }
    const years = [...new Set(arr.map((x) => x.year).filter(Boolean))].sort((a, b) => a - b);
    const activeYear =
      this._selectedYear && years.includes(this._selectedYear)
        ? this._selectedYear
        : years[years.length - 1] || null;
    let items = arr;
    if (this._chartRange === "6m") items = arr.slice(-6);
    else if (this._chartRange === "12m") items = arr.slice(-12);
    else if (this._chartRange === "year" && activeYear) {
      items = arr.filter((x) => x.year === activeYear);
    }
    return { all: arr, items, years, activeYear };
  }

  _fmtHistoryMonth(m, style) {
    const num = Number(m?.month_num);
    if (Number.isInteger(num) && num >= 1 && num <= 12) {
      const yr = Number(m?.year) || 2026;
      const iso = `${yr}-${String(num).padStart(2, "0")}-15`;
      return capitalize(fmtDate(this._hass, iso, { month: style }));
    }
    return m?.month || "";
  }

  _renderRangePill(t) {
    const opts = [
      { id: "6m", label: t.range_6m },
      { id: "12m", label: t.range_12m },
      { id: "year", label: t.range_year },
    ];
    return `
      <div class="range-pill" role="radiogroup">
        ${opts
          .map(
            (o) => `
          <button type="button" class="range-btn" role="radio" aria-checked="${this._chartRange === o.id ? "true" : "false"}" data-action="range" data-range="${o.id}">${escapeHtml(o.label)}</button>
        `
          )
          .join("")}
      </div>
    `;
  }

  _renderStage(t, palette) {
    const hass = this._hass;
    const ds = this._getStageDataset(this._chartMode);
    const pinnedIdx =
      this._pinnedIdx !== null && this._pinnedIdx >= 0 && this._pinnedIdx < ds.items.length
        ? this._pinnedIdx
        : null;
    const pinnedItem = pinnedIdx !== null ? ds.items[pinnedIdx] : null;
    const rangePillHtml = this._renderRangePill(t);

    if (this._chartMode === "bollette") {
      const hasChart = ds.items.length >= 1;
      const totalSpend = ds.items.reduce((acc, inv) => acc + Math.max(0, Number(inv.amount || 0)), 0);

      let leftPillHtml = "";
      if (pinnedItem) {
        const pLabel = fmtPeriod(hass, pinnedItem.period_start, pinnedItem.period_end) || pinnedItem.document_number || "";
        leftPillHtml = `
          <span class="stage-pill">
            <span class="dot" style="background:${rgbCss(palette.base)}"></span>
            <span class="label">${escapeHtml(pLabel)}</span>
            <span>${escapeHtml(fmtMoney(hass, pinnedItem.amount))}</span>
            <button type="button" class="pill-clear" data-action="unpin-bar" aria-label="${escapeHtml(t.clear_selection)}">
              <ha-icon icon="mdi:close" aria-hidden="true"></ha-icon>
            </button>
          </span>
        `;
      } else if (this._chartRange === "year" && ds.years.length > 1) {
        const yIdx = ds.years.indexOf(ds.activeYear);
        leftPillHtml = `
          <span class="stage-pill stepper">
            <button type="button" class="pill-nav" data-action="year-prev" ${yIdx <= 0 ? "disabled" : ""} aria-label="${escapeHtml(t.prev_year)}">
              <ha-icon icon="mdi:chevron-left" aria-hidden="true"></ha-icon>
            </button>
            <span class="label">${escapeHtml(String(ds.activeYear))}</span>
            <span>${escapeHtml(fmtMoney(hass, totalSpend))}</span>
            <button type="button" class="pill-nav" data-action="year-next" ${yIdx >= ds.years.length - 1 ? "disabled" : ""} aria-label="${escapeHtml(t.next_year)}">
              <ha-icon icon="mdi:chevron-right" aria-hidden="true"></ha-icon>
            </button>
          </span>
        `;
      } else {
        const lbl =
          this._chartRange === "6m"
            ? t.range_6m
            : this._chartRange === "year" && ds.activeYear
              ? String(ds.activeYear)
              : t.range_12m;
        leftPillHtml = `
          <button type="button" class="stage-pill" data-action="sheet" data-sheet="bollette">
            <span class="dot" style="background:${rgbCss(palette.base)}"></span>
            <span class="label">${escapeHtml(lbl)}</span>
            <span>${escapeHtml(fmtMoney(hass, totalSpend))}</span>
          </button>
        `;
      }

      // Symmetrical stage footer: pinned bill detail, or ARERA cost mix, or payment split
      let billsFooter = "";
      if (pinnedItem) {
        const stLbl =
          pinnedItem.status === "paid" ? t.bill_paid : pinnedItem.status === "overdue" ? t.bill_overdue : t.bill_unpaid;
        const stCol =
          pinnedItem.status === "paid"
            ? "var(--success-color, #43a047)"
            : pinnedItem.status === "overdue"
              ? "var(--error-color, #db4437)"
              : "var(--warning-color, #ffa600)";
        billsFooter = `
          <div class="stage-footer">
            <div class="split-bar" aria-hidden="true"><span style="flex:1;background:${stCol}"></span></div>
            <div class="band-strip">
              <button type="button" class="band-pill" data-action="sheet" data-sheet="bollette">
                <span class="dot" style="background:${stCol}"></span>
                <span>${escapeHtml(stLbl)}</span>
                <span class="pct">${escapeHtml(pinnedItem.document_number || "")}</span>
              </button>
              <button type="button" class="band-pill" data-action="sheet" data-sheet="bollette">
                <span>${escapeHtml(t.due_on)}</span>
                <span class="pct">${escapeHtml(fmtDate(hass, pinnedItem.due_date, { day: "numeric", month: "short", year: "numeric" }))}</span>
              </button>
            </div>
          </div>
        `;
      } else {
        const pct = this._getAttr("effective_kwh_cost", "percentages", {}) || {};
        const br = this._getAttr("effective_kwh_cost", "breakdown", {}) || {};
        const cEnergy = pct.energy_sales ?? (br.energy_sales || 0);
        const cNetwork = pct.network ?? (br.network || 0);
        const cOther = (pct.system_charges ?? (br.system_charges || 0)) + (pct.excise ?? (br.excise || 0));
        const cTotal = cEnergy + cNetwork + cOther;
        if (cTotal > 0) {
          const usePct = pct.energy_sales != null;
          const mix = [
            { label: t.stage_energy, val: cEnergy, color: palette.catEnergy },
            { label: t.stage_network, val: cNetwork, color: palette.catNetwork },
            { label: t.stage_other, val: cOther, color: palette.catSystem },
          ];
          billsFooter = `
            <div class="stage-footer">
              <div class="split-bar" aria-hidden="true">
                ${mix.map((m) => (m.val > 0 ? `<span style="flex-grow:${m.val};background:${rgbCss(m.color)}"></span>` : "")).join("")}
              </div>
              <div class="band-strip">
                ${mix
                  .map(
                    (m) => `
                  <button type="button" class="band-pill" data-action="sheet" data-sheet="costi">
                    <span class="dot" style="background:${rgbCss(m.color)}"></span>
                    <span>${escapeHtml(m.label)}</span>
                    <span class="pct">${escapeHtml(usePct ? `${Math.round(m.val)}%` : fmtPercent(hass, m.val, cTotal))}</span>
                  </button>
                `
                  )
                  .join("")}
              </div>
            </div>
          `;
        } else if (ds.items.length > 0) {
          const paidN = ds.items.filter((i) => i.status === "paid").length;
          const openN = ds.items.length - paidN;
          billsFooter = `
            <div class="stage-footer">
              <div class="split-bar" aria-hidden="true">
                ${paidN > 0 ? `<span style="flex-grow:${paidN};background:var(--success-color, #43a047)"></span>` : ""}
                ${openN > 0 ? `<span style="flex-grow:${openN};background:var(--warning-color, #ffa600)"></span>` : ""}
              </div>
              <div class="band-strip">
                <button type="button" class="band-pill" data-action="sheet" data-sheet="bollette">
                  <span class="dot" style="background:var(--success-color, #43a047)"></span>
                  <span>${escapeHtml(t.bill_paid)}</span>
                  <span class="pct">${paidN}/${ds.items.length}</span>
                </button>
                <button type="button" class="band-pill" data-action="sheet" data-sheet="bollette">
                  <span>${escapeHtml(t.avg_short)}</span>
                  <span class="pct">${escapeHtml(fmtMoney(hass, totalSpend / ds.items.length))}/${escapeHtml(t.month_short)}</span>
                </button>
              </div>
            </div>
          `;
        } else {
          billsFooter = `<div class="stage-footer"><div class="split-bar" aria-hidden="true"><span class="empty-bar"></span></div><div class="band-strip"></div></div>`;
        }
      }

      return `
        <div class="stage-wrap">
          <div class="stage-tools">
            ${leftPillHtml}
            ${rangePillHtml}
          </div>
          ${
            hasChart
              ? `<div class="chart" data-chart="bills"><div class="svg-host"></div><div class="tooltip" hidden></div></div>${billsFooter}`
              : `<div class="stage-empty"><ha-icon icon="mdi:receipt-text-outline" aria-hidden="true"></ha-icon><span>${escapeHtml(t.no_bills)}</span></div>`
          }
        </div>
      `;
    }

    // Default: Consumi stage
    const hasChart = ds.items.length > 0;
    const rangeTotalKwh = ds.items.reduce(
      (acc, m) => acc + Number(m.total_kwh || (m.f1_kwh || 0) + (m.f2_kwh || 0) + (m.f3_kwh || 0)),
      0
    );

    let leftPillHtml = "";
    if (pinnedItem) {
      const mName = `${this._fmtHistoryMonth(pinnedItem, "short")}${pinnedItem.year ? ` ${pinnedItem.year}` : ""}`;
      const mTot = Number(pinnedItem.total_kwh || (pinnedItem.f1_kwh || 0) + (pinnedItem.f2_kwh || 0) + (pinnedItem.f3_kwh || 0));
      leftPillHtml = `
        <span class="stage-pill">
          <span class="dot" style="background:${rgbCss(palette.base)}"></span>
          <span class="label">${escapeHtml(mName)}</span>
          <span>${escapeHtml(fmtNum(hass, mTot, 0))} kWh</span>
          <button type="button" class="pill-clear" data-action="unpin-bar" aria-label="${escapeHtml(t.clear_selection)}">
            <ha-icon icon="mdi:close" aria-hidden="true"></ha-icon>
          </button>
        </span>
      `;
    } else if (this._chartRange === "year" && ds.years.length > 1) {
      const yIdx = ds.years.indexOf(ds.activeYear);
      leftPillHtml = `
        <span class="stage-pill stepper">
          <button type="button" class="pill-nav" data-action="year-prev" ${yIdx <= 0 ? "disabled" : ""} aria-label="${escapeHtml(t.prev_year)}">
            <ha-icon icon="mdi:chevron-left" aria-hidden="true"></ha-icon>
          </button>
          <span class="label">${escapeHtml(String(ds.activeYear))}</span>
          <span>${escapeHtml(fmtNum(hass, rangeTotalKwh, 0))} kWh</span>
          <button type="button" class="pill-nav" data-action="year-next" ${yIdx >= ds.years.length - 1 ? "disabled" : ""} aria-label="${escapeHtml(t.next_year)}">
            <ha-icon icon="mdi:chevron-right" aria-hidden="true"></ha-icon>
          </button>
        </span>
      `;
    } else {
      const lbl =
        this._chartRange === "6m"
          ? t.range_6m
          : this._chartRange === "year" && ds.activeYear
            ? String(ds.activeYear)
            : t.range_12m;
      leftPillHtml = `
        <button type="button" class="stage-pill" data-action="more-info" data-key="last_billed_consumption">
          <span class="dot" style="background:${rgbCss(palette.base)}"></span>
          <span class="label">${escapeHtml(lbl)}</span>
          <span>${hasChart ? `${escapeHtml(fmtNum(hass, rangeTotalKwh, 0))} kWh` : "-"}</span>
        </button>
      `;
    }

    // Dynamic F1/F2/F3 breakdown: pinned month, or sum over visible range, or latest bill fallback
    let f1 = 0;
    let f2 = 0;
    let f3 = 0;
    if (pinnedItem) {
      f1 = Number(pinnedItem.f1_kwh || 0);
      f2 = Number(pinnedItem.f2_kwh || 0);
      f3 = Number(pinnedItem.f3_kwh || 0);
    } else if (hasChart) {
      for (const m of ds.items) {
        f1 += Number(m.f1_kwh || 0);
        f2 += Number(m.f2_kwh || 0);
        f3 += Number(m.f3_kwh || 0);
      }
    }
    if (f1 + f2 + f3 === 0) {
      f1 = numState(this._getState("consumption_f1")) || 0;
      f2 = numState(this._getState("consumption_f2")) || 0;
      f3 = numState(this._getState("consumption_f3")) || 0;
    }
    const bandSum = f1 + f2 + f3;

    let footerHtml = `<div class="stage-footer"><div class="split-bar" aria-hidden="true"><span class="empty-bar"></span></div><div class="band-strip"></div></div>`;
    if (bandSum > 0) {
      const vals = [f1, f2, f3];
      const keys = ["consumption_f1", "consumption_f2", "consumption_f3"];
      footerHtml = `
        <div class="stage-footer">
          <div class="split-bar" role="img" aria-label="${BANDS.map((b, i) => `${b.toUpperCase()} ${fmtPercent(hass, vals[i], bandSum)}`).join(", ")}">
            ${BANDS.map((b, i) => (vals[i] > 0 ? `<span style="flex-grow:${vals[i]};background:${rgbCss(palette[b])}"></span>` : "")).join("")}
          </div>
          <div class="band-strip">
            ${BANDS.map(
              (b, i) => `
              <button type="button" class="band-pill" data-action="more-info" data-key="${keys[i]}">
                <span class="dot" style="background:${rgbCss(palette[b])}"></span>
                <span>${b.toUpperCase()}</span>
                <span class="pct">${escapeHtml(fmtPercent(hass, vals[i], bandSum))}<span class="band-kwh"> · ${escapeHtml(fmtNum(hass, vals[i], 0))} kWh</span></span>
              </button>
            `
            ).join("")}
          </div>
        </div>
      `;
    }

    return `
      <div class="stage-wrap">
        <div class="stage-tools">
          ${leftPillHtml}
          ${rangePillHtml}
        </div>
        ${
          hasChart
            ? `<div class="chart" data-chart="consumption"><div class="svg-host"></div><div class="tooltip" hidden></div></div>${footerHtml}`
            : `<div class="stage-empty"><ha-icon icon="mdi:chart-bar" aria-hidden="true"></ha-icon><span>${escapeHtml(t.chart_empty)}</span></div>`
        }
      </div>
    `;
  }

  // -------------------------------------------------------------------------
  // Tabbed Sheet Dialog (Bills, Costs, Meter, Contract)
  // -------------------------------------------------------------------------
  _renderSheet() {
    if (!this._activeSheet || !this._hass) return;
    const t = getStrings(this._hass);
    const palette = this._resolvePalette();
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

    if (this._activeSheet === "bollette") contentEl.innerHTML = this._renderBillsSheet(t);
    else if (this._activeSheet === "costi") contentEl.innerHTML = this._renderCostsSheet(t, palette);
    else if (this._activeSheet === "contatore") contentEl.innerHTML = this._renderMeterSheet(t, palette);
    else contentEl.innerHTML = this._renderContractSheet(t);
  }

  _renderBillsSheet(t) {
    const hass = this._hass;
    const yearly = numState(this._getState("yearly_spend"));
    const avg = numState(this._getState("average_monthly_bill"));
    const balance = numState(this._getState("unpaid_balance"));
    const invoices = this._getAttr("last_invoice_amount", "invoices_history", []);
    const hasOverdue = this._getState("overdue_invoices")?.state === "on";
    const hasUnpaid = this._getState("unpaid_invoices")?.state === "on";

    const paidCount = Array.isArray(invoices) ? invoices.filter((i) => i.status === "paid").length : 0;
    const totalCount = Array.isArray(invoices) ? invoices.length : 0;
    const paidPct = totalCount > 0 ? Math.round((paidCount / totalCount) * 100) : 100;
    const tone = hasOverdue ? "error" : hasUnpaid ? "warning" : "ok";

    const summaryHtml = `
      <div class="mt-summary ${tone}">
        ${ringGaugeHtml(
          paidPct,
          68,
          6,
          tone,
          `<span class="mt-summary-pct">${paidCount}<small>/${totalCount}</small></span>`,
          `${paidCount}/${totalCount}`
        )}
        <div class="mt-summary-text">
          <span class="mt-summary-title">${escapeHtml(balance > 0 ? `${t.summary_balance}: ${fmtMoney(hass, balance)}` : `${t.summary_yearly_spend}: ${fmtMoney(hass, yearly)}`)}</span>
          <span class="muted">${escapeHtml(
            [
              balance > 0 && yearly !== null ? `${t.summary_yearly_spend} ${fmtMoney(hass, yearly)}` : "",
              avg !== null ? `${t.summary_avg_bill} ${fmtMoney(hass, avg)}` : "",
            ]
              .filter(Boolean)
              .join(" · ")
          )}</span>
        </div>
      </div>
    `;

    const listHtml =
      Array.isArray(invoices) && invoices.length > 0
        ? `
          <section class="group">
            <h3 class="group-title">${escapeHtml(t.group_bills_history)}</h3>
            <div class="bill-list">
              ${invoices
                .map((inv, idx) => {
                  const open = this._expandedBills.has(idx);
                  const period = fmtPeriod(hass, inv.period_start, inv.period_end) || inv.document_number || "";
                  const stLbl =
                    inv.status === "paid" ? t.bill_paid : inv.status === "overdue" ? t.bill_overdue : t.bill_unpaid;
                  const stColor =
                    inv.status === "paid"
                      ? "var(--success-color, #43a047)"
                      : inv.status === "overdue"
                        ? "var(--error-color, #db4437)"
                        : "var(--warning-color, #ffa600)";
                  const stIcon =
                    inv.status === "paid"
                      ? "mdi:check-circle-outline"
                      : inv.status === "overdue"
                        ? "mdi:alert-circle-outline"
                        : "mdi:clock-alert-outline";
                  const paidDateFmt = fmtDate(hass, inv.payment_date);
                  const paidTxt = getLang(hass) === "it" ? elidiIt(`il ${paidDateFmt}`) : paidDateFmt;

                  return `
                    <div class="bill-card ${open ? "open" : ""}">
                      <button type="button" class="bill-head" aria-expanded="${open ? "true" : "false"}" data-action="toggle-bill" data-index="${idx}">
                        <span class="bill-dot" style="--bill-tone:${stColor}"><ha-icon icon="${stIcon}" aria-hidden="true"></ha-icon></span>
                        <span class="bill-info">
                          <span class="bill-title">${escapeHtml(period)}</span>
                          <span class="bill-sub">${escapeHtml(stLbl)} · ${escapeHtml(t.due_on)} ${escapeHtml(fmtDate(hass, inv.due_date, { day: "numeric", month: "short" }))}</span>
                        </span>
                        <span class="bill-amount">${escapeHtml(fmtMoney(hass, inv.amount))}</span>
                        <ha-icon class="chevron" icon="mdi:chevron-down" aria-hidden="true"></ha-icon>
                      </button>
                      ${
                        open
                          ? `
                        <div class="group-rows">
                          <div class="row">
                            <div class="row-head"><ha-icon class="row-icon" icon="mdi:file-document-outline" aria-hidden="true"></ha-icon><span class="row-name">${escapeHtml(t.bill_number_label)}</span></div>
                            <span class="row-value">${escapeHtml(inv.document_number || "-")}</span>
                          </div>
                          <div class="row">
                            <div class="row-head"><ha-icon class="row-icon" icon="mdi:calendar-check-outline" aria-hidden="true"></ha-icon><span class="row-name">${escapeHtml(t.due_on)}</span></div>
                            <span class="row-value">${escapeHtml(fmtDate(hass, inv.due_date))}</span>
                          </div>
                          ${
                            inv.payment_date
                              ? `<div class="row"><div class="row-head"><ha-icon class="row-icon" icon="mdi:check-circle-outline" aria-hidden="true"></ha-icon><span class="row-name">${escapeHtml(t.paid_on)}</span></div><span class="row-value">${escapeHtml(paidTxt)}</span></div>`
                              : ""
                          }
                          <div class="row">
                            <div class="row-head"><ha-icon class="row-icon" icon="mdi:bank-check" aria-hidden="true"></ha-icon><span class="row-name">${escapeHtml(t.contract_payment)}</span></div>
                            <span class="row-value">${inv.sdd ? escapeHtml(t.sdd_badge) : "-"}</span>
                          </div>
                        </div>
                        ${idx === 0 ? `<div class="sheet-link-wrap"><button type="button" class="text-button" data-action="sheet" data-sheet="costi">${escapeHtml(t.open_costs_sheet)}</button></div>` : ""}
                      `
                          : ""
                      }
                    </div>
                  `;
                })
                .join("")}
            </div>
          </section>
        `
        : `<p class="empty">${escapeHtml(t.no_bills)}</p>`;

    return `${summaryHtml}${listHtml}`;
  }

  _renderCostsSheet(t, palette) {
    const hass = this._hass;
    const pct = this._getAttr("effective_kwh_cost", "percentages", {}) || {};
    const br = this._getAttr("effective_kwh_cost", "breakdown", {}) || {};
    const sc = this._getAttr("effective_kwh_cost", "scontrino", {}) || {};
    const lineItems = this._getAttr("effective_kwh_cost", "line_items", []) || [];

    const unitPrice = numState(this._getState("energy_unit_price"));
    const varCost = numState(this._getState("variable_kwh_cost"));
    const effCost = numState(this._getState("effective_kwh_cost"));
    const fixedCost = numState(this._getState("fixed_monthly_cost"));

    // Cost composition tiles (2x2 with 44px ring gauges)
    const pEnergy = pct.energy_sales ?? (br.energy_sales || 0);
    const pNetwork = pct.network ?? (br.network || 0);
    const pSystem = pct.system_charges ?? (br.system_charges || 0);
    const pExcise = pct.excise ?? (br.excise || 0);
    const totalShare = pEnergy + pNetwork + pSystem + pExcise;

    let mixHtml = "";
    if (totalShare > 0) {
      const usePct = pct.energy_sales != null;
      const cats = [
        { label: t.share_energy_sales, val: pEnergy, raw: br.energy_sales, color: rgbCss(palette.catEnergy) },
        { label: t.share_network, val: pNetwork, raw: br.network, color: rgbCss(palette.catNetwork) },
        { label: t.share_system, val: pSystem, raw: br.system_charges, color: rgbCss(palette.catSystem) },
        { label: t.share_excise, val: pExcise, raw: br.excise, color: rgbCss(palette.catExcise) },
      ];
      mixHtml = `
        <section class="group">
          <h3 class="group-title">${escapeHtml(t.group_cost_mix)}</h3>
          <div class="mt-grid">
            ${cats
              .map((c) => {
                const pVal = usePct ? c.val : Math.round((c.val / totalShare) * 100);
                return `
                  <div class="mt-tile">
                    ${ringGaugeHtml(pVal, 44, 4, "", `<span style="font-size:12px;font-weight:500;color:var(--primary-text-color)">${pVal}%</span>`, `${c.label} ${pVal}%`, c.color)}
                    <div class="mt-tile-text">
                      <span class="mt-name">${escapeHtml(c.label)}</span>
                      <span class="mt-val">${escapeHtml(usePct ? `${c.val}%` : fmtMoney(hass, c.raw))}</span>
                    </div>
                  </div>
                `;
              })
              .join("")}
          </div>
        </section>
      `;
    }

    // Scontrino dell'energia
    const qCons = sc.quota_consumi_amount ?? br.quota_variabile;
    const qFissa = sc.quota_fissa_amount ?? br.quota_fissa;
    const qPot = sc.quota_potenza_amount ?? br.quota_potenza;
    const accIva =
      sc.accise_iva_amount ??
      (br.excise != null && br.vat != null ? Number(br.excise) + Number(br.vat) : null);
    const totBol = sc.totale_bolletta;
    const canone = sc.canone_tv ?? br.other_non_taxable;
    const totPay = sc.totale_da_pagare ?? numState(this._getState("last_invoice_amount"));

    const qConsSub =
      sc.quota_consumi_kwh != null && sc.quota_consumi_unit_price != null
        ? `${fmtNum(hass, sc.quota_consumi_kwh, 1)} kWh x ${fmtNum(hass, sc.quota_consumi_unit_price, 4)} €/kWh`
        : "";
    const qPotSub =
      sc.quota_potenza_kw != null && sc.quota_potenza_unit_price != null
        ? `${fmtNum(hass, sc.quota_potenza_kw, 1)} kW x ${fmtNum(hass, sc.quota_potenza_unit_price, 3)} €/kW`
        : "";

    const scRows = [
      qCons != null ? { label: t.row_quota_consumi, sub: qConsSub, val: fmtMoney(hass, qCons) } : null,
      qFissa != null ? { label: t.row_quota_fissa, val: fmtMoney(hass, qFissa) } : null,
      qPot != null ? { label: t.row_quota_potenza, sub: qPotSub, val: fmtMoney(hass, qPot) } : null,
      accIva != null ? { label: t.row_accise_iva, val: fmtMoney(hass, accIva) } : null,
      totBol != null ? { label: t.row_totale_bolletta, val: fmtMoney(hass, totBol) } : null,
      canone > 0 ? { label: t.row_canone_tv, val: fmtMoney(hass, canone) } : null,
      totPay != null ? { label: t.row_totale_pagare, val: fmtMoney(hass, totPay), total: true } : null,
    ].filter(Boolean);

    const scontrinoHtml = scRows.length
      ? `
        <section class="group">
          <h3 class="group-title">${escapeHtml(t.group_scontrino)}</h3>
          <div class="group-rows">
            ${scRows
              .map(
                (r) => `
              <div class="row ${r.total ? "total-row" : ""}">
                <div class="row-head">
                  <div class="row-stack">
                    <span class="row-name">${escapeHtml(r.label)}</span>
                    ${r.sub ? `<span class="row-sub">${escapeHtml(r.sub)}</span>` : ""}
                  </div>
                </div>
                <span class="row-value strong">${escapeHtml(r.val)}</span>
              </div>
            `
              )
              .join("")}
          </div>
        </section>
      `
      : "";

    // Unit costs summary rows
    const unitRows = [
      unitPrice != null ? { key: "energy_unit_price", icon: "mdi:flash-outline", label: t.row_energy_unit, val: `${fmtNum(hass, unitPrice, 4, 4)} €/kWh` } : null,
      varCost != null ? { key: "variable_kwh_cost", icon: "mdi:chart-bar", label: t.row_var_unit, val: `${fmtNum(hass, varCost, 4, 4)} €/kWh` } : null,
      effCost != null ? { key: "effective_kwh_cost", icon: "mdi:cash-multiple", label: t.row_eff_unit, val: `${fmtNum(hass, effCost, 4, 4)} €/kWh` } : null,
      fixedCost != null ? { key: "fixed_monthly_cost", icon: "mdi:calendar-check-outline", label: t.row_fixed_month, val: `${fmtMoney(hass, fixedCost)}/${t.month_short}` } : null,
    ].filter(Boolean);

    const unitsHtml = unitRows.length
      ? `
        <section class="group">
          <h3 class="group-title">${escapeHtml(t.quick_energy_price)}</h3>
          <div class="group-rows">
            ${unitRows
              .map(
                (r) => `
              <div class="row">
                <button type="button" class="row-head" data-action="more-info" data-key="${r.key}">
                  <ha-icon class="row-icon" icon="${r.icon}" aria-hidden="true"></ha-icon>
                  <span class="row-name">${escapeHtml(r.label)}</span>
                </button>
                <span class="row-value">${escapeHtml(r.val)}</span>
              </div>
            `
              )
              .join("")}
          </div>
        </section>
      `
      : "";

    // Excel itemized invoice lines table
    const itemsHtml = lineItems.length
      ? `
        <section class="group">
          <h3 class="group-title">${escapeHtml(t.group_line_items)} (${lineItems.length})</h3>
          <table class="items-table">
            <thead>
              <tr>
                <th>${escapeHtml(t.col_item)}</th>
                <th class="num">${escapeHtml(t.col_qty)}</th>
                <th class="num">${escapeHtml(t.col_unit_price)}</th>
                <th class="num">${escapeHtml(t.col_total)}</th>
              </tr>
            </thead>
            <tbody>
              ${lineItems
                .map((item) => {
                  const qtyStr =
                    item.quantity != null ? `${fmtNum(hass, item.quantity, 2)} ${item.unit || ""}` : "-";
                  const priceStr = item.unit_price != null ? fmtNum(hass, item.unit_price, 5) : "-";
                  return `
                    <tr>
                      <td>
                        <div class="item-desc">${escapeHtml(item.description || item.code)}</div>
                        <div class="row-sub">${escapeHtml(item.code || "")}</div>
                      </td>
                      <td class="num">${escapeHtml(qtyStr)}</td>
                      <td class="num">${escapeHtml(priceStr)}</td>
                      <td class="num"><strong>${escapeHtml(fmtMoney(hass, item.total))}</strong></td>
                    </tr>
                  `;
                })
                .join("")}
            </tbody>
          </table>
        </section>
      `
      : "";

    return `${mixHtml}${scontrinoHtml}${unitsHtml}${itemsHtml}` || `<p class="empty">${escapeHtml(t.chart_empty)}</p>`;
  }

  _renderMeterSheet(t, palette) {
    const hass = this._hass;
    const maxPower = numState(this._getState("max_power_drawn"));
    const commPower = numState(this._getState("committed_power"));
    const availPower = numState(this._getState("available_power"));
    const powerPct = numState(this._getState("power_utilization"));

    const pTone = powerPct !== null && powerPct >= 90 ? "error" : powerPct !== null && powerPct >= 75 ? "warning" : "ok";
    const pTitle =
      powerPct !== null && powerPct >= 90
        ? t.summary_power_crit
        : powerPct !== null && powerPct >= 75
          ? t.summary_power_high
          : t.summary_power_ok;

    const powerSub = t.summary_power_sub
      .replace("{committed}", fmtNum(hass, commPower, 1))
      .replace("{avail}", fmtNum(hass, availPower, 1));

    const summaryHtml =
      powerPct !== null
        ? `
          <div class="mt-summary ${pTone}">
            ${ringGaugeHtml(
              powerPct,
              68,
              6,
              pTone,
              `<span class="mt-summary-pct">${Math.round(powerPct)}<small>%</small></span>`,
              `${t.quick_peak_power} ${Math.round(powerPct)}%`
            )}
            <div class="mt-summary-text">
              <span class="mt-summary-title">${escapeHtml(pTitle)} · ${escapeHtml(fmtNum(hass, maxPower, 2))} kW</span>
              <span class="muted">${escapeHtml(powerSub)}</span>
            </div>
          </div>
        `
        : "";

    const f1 = numState(this._getState("consumption_f1"));
    const f2 = numState(this._getState("consumption_f2"));
    const f3 = numState(this._getState("consumption_f3"));
    const bandSum = (f1 || 0) + (f2 || 0) + (f3 || 0);

    let bandsHtml = "";
    if (bandSum > 0) {
      const vals = [f1 || 0, f2 || 0, f3 || 0];
      const keys = ["consumption_f1", "consumption_f2", "consumption_f3"];
      bandsHtml = `
        <section class="group">
          <h3 class="group-title">${escapeHtml(t.group_bands)}</h3>
          <div class="mt-grid three">
            ${BANDS.map((b, i) => {
              const p = Math.round((vals[i] / bandSum) * 100);
              return `
                <button type="button" class="mt-tile" data-action="more-info" data-key="${keys[i]}">
                  ${ringGaugeHtml(p, 44, 4, "", `<span style="font-size:12px;font-weight:500;color:var(--primary-text-color)">${p}%</span>`, `${b.toUpperCase()} ${p}%`, rgbCss(palette[b]))}
                  <div class="mt-tile-text">
                    <span class="mt-name">${b.toUpperCase()}</span>
                    <span class="mt-val">${escapeHtml(fmtNum(hass, vals[i], 1))} kWh</span>
                  </div>
                </button>
              `;
            }).join("")}
          </div>
        </section>
      `;
    }

    const mTotal = numState(this._getState("meter_reading_total"));
    const mSerial = this._getAttr("meter_reading_total", "meter_serial", "");
    const mDate = fmtDate(hass, this._getAttr("meter_reading_total", "reading_date"));
    const mTypeCode = this._getAttr("meter_reading_total", "reading_type", "");
    const mType = t[`reading_type_${mTypeCode}`] || mTypeCode;
    const mf1 = this._getAttr("meter_reading_total", "f1_kwh");
    const mf2 = this._getAttr("meter_reading_total", "f2_kwh");
    const mf3 = this._getAttr("meter_reading_total", "f3_kwh");

    const readingRows = [
      mTotal != null ? { key: "meter_reading_total", icon: "mdi:meter-electric-outline", label: t.meter_total, val: `${fmtNum(hass, mTotal, 2)} kWh`, strong: true } : null,
      mf1 != null ? { key: "meter_reading_f1", icon: "mdi:flash-outline", label: "F1", val: `${fmtNum(hass, mf1, 2)} kWh` } : null,
      mf2 != null ? { key: "meter_reading_f2", icon: "mdi:flash-outline", label: "F2", val: `${fmtNum(hass, mf2, 2)} kWh` } : null,
      mf3 != null ? { key: "meter_reading_f3", icon: "mdi:flash-outline", label: "F3", val: `${fmtNum(hass, mf3, 2)} kWh` } : null,
      mDate && mDate !== "-" ? { icon: "mdi:calendar-check-outline", label: t.meter_date, val: mDate } : null,
      mType ? { icon: "mdi:check-circle-outline", label: t.meter_type, val: mType } : null,
      mSerial ? { icon: "mdi:barcode", label: t.meter_serial, val: mSerial } : null,
    ].filter(Boolean);

    const readingsHtml = readingRows.length
      ? `
        <section class="group">
          <h3 class="group-title">${escapeHtml(t.group_meter_readings)}</h3>
          <div class="group-rows">
            ${readingRows
              .map((r) => {
                const head = r.key
                  ? `<button type="button" class="row-head" data-action="more-info" data-key="${r.key}"><ha-icon class="row-icon" icon="${r.icon}" aria-hidden="true"></ha-icon><span class="row-name">${escapeHtml(r.label)}</span></button>`
                  : `<div class="row-head"><ha-icon class="row-icon" icon="${r.icon}" aria-hidden="true"></ha-icon><span class="row-name">${escapeHtml(r.label)}</span></div>`;
                return `<div class="row">${head}<span class="row-value ${r.strong ? "strong" : ""}">${escapeHtml(r.val)}</span></div>`;
              })
              .join("")}
          </div>
        </section>
      `
      : "";

    return `${summaryHtml}${bandsHtml}${readingsHtml}` || `<p class="empty">${escapeHtml(t.chart_empty)}</p>`;
  }

  _renderContractGroup(title, rows) {
    if (!rows.length) return "";
    return `
      <section class="group">
        <h3 class="group-title">${escapeHtml(title)}</h3>
        <div class="group-rows">
          ${rows
            .map((r) => {
              const head = r.key
                ? `<button type="button" class="row-head" data-action="more-info" data-key="${escapeHtml(r.key)}"><ha-icon class="row-icon" icon="${escapeHtml(r.icon)}" aria-hidden="true"></ha-icon><span class="row-name">${escapeHtml(r.label)}</span></button>`
                : `<div class="row-head"><ha-icon class="row-icon" icon="${escapeHtml(r.icon)}" aria-hidden="true"></ha-icon><span class="row-name">${escapeHtml(r.label)}</span></div>`;
              return `<div class="row">${head}<span class="row-value">${escapeHtml(r.value)}</span></div>`;
            })
            .join("")}
        </div>
      </section>
    `;
  }

  _renderContractSheet(t) {
    const hass = this._hass;
    const offerAttrs = this._getState("offer_name")?.attributes || {};
    const offerName = isUsableState(this._getState("offer_name")) ? this._getState("offer_name").state : "-";
    const commPwr = numState(this._getState("committed_power"));
    const availPwr = numState(this._getState("available_power"));
    const unread = numState(this._getState("unread_notifications"));
    const daysToExpiry = offerAttrs.days_to_offer_expiry;
    const expiringSoon = this._getState("offer_expiring_soon")?.state === "on";

    const voltageClean = (offerAttrs.voltage || "").replaceAll("_", " ") + (offerAttrs.voltage ? " V" : "");
    const phaseTxt =
      offerAttrs.three_phase === true
        ? t.contract_phase_three
        : offerAttrs.three_phase === false
          ? t.contract_phase_single
          : "";
    const freqRaw = (offerAttrs.billing_frequency || "").toLowerCase();
    const freqTxt =
      freqRaw === "monthly" ? t.freq_monthly : freqRaw === "bimonthly" ? t.freq_bimonthly : offerAttrs.billing_frequency || "";
    const payTxt = [...(offerAttrs.payment_types || []), freqTxt].filter(Boolean).join(" · ");
    const tariffTxt = [offerAttrs.offer_type, offerAttrs.price_type].filter(Boolean).join(" · ");
    const meterTxt = [offerAttrs.meter_type, offerAttrs.meter_serial].filter(Boolean).join(" · ");

    const expDateIso = this._getState("offer_expiry_date")?.state;
    const expDateStr = isUsableState(this._getState("offer_expiry_date"))
      ? fmtDate(hass, expDateIso)
      : offerAttrs.contract_expiry || "-";

    let summaryHtml = "";
    if (daysToExpiry != null) {
      const tone = daysToExpiry < 0 ? "error" : expiringSoon ? "warning" : "ok";
      const pct = Math.max(0, Math.min(100, Math.round((daysToExpiry / 365) * 100)));
      const heading =
        daysToExpiry < 0 ? t.summary_offer_exp : expiringSoon ? t.summary_offer_soon : t.summary_offer_ok;
      summaryHtml = `
        <div class="mt-summary ${tone}">
          ${ringGaugeHtml(
            pct,
            68,
            6,
            tone,
            `<span class="mt-summary-pct">${daysToExpiry >= 0 ? daysToExpiry : 0}<small>${escapeHtml(t.days_letter)}</small></span>`,
            `${daysToExpiry} ${t.days_unit}`
          )}
          <div class="mt-summary-text">
            <span class="mt-summary-title">${escapeHtml(heading)}</span>
            <span class="muted">${escapeHtml(offerName)} · ${escapeHtml(t.due_on)} ${escapeHtml(expDateStr)}</span>
          </div>
        </div>
      `;
    }

    const offerRows = [
      { icon: "mdi:file-certificate-outline", label: t.contract_offer, value: offerName, key: "offer_name" },
      tariffTxt ? { icon: "mdi:tag-outline", label: t.contract_type, value: tariffTxt } : null,
      offerAttrs.arera_offer_code ? { icon: "mdi:barcode", label: t.contract_arera_code, value: offerAttrs.arera_offer_code } : null,
      { icon: "mdi:calendar-alert", label: t.contract_conditions_expiry, value: expDateStr, key: "offer_expiry_date" },
      offerAttrs.activation_date ? { icon: "mdi:calendar-check-outline", label: t.contract_activation, value: fmtDate(hass, offerAttrs.activation_date) } : null,
    ].filter(Boolean);

    const techRows = [
      offerAttrs.pod ? { icon: "mdi:identifier", label: t.contract_pod, value: offerAttrs.pod } : null,
      commPwr != null
        ? {
            icon: "mdi:transmission-tower",
            label: t.contract_power,
            value: `${fmtNum(hass, commPwr, 1)} / ${fmtNum(hass, availPwr, 1)} kW`,
            key: "committed_power",
          }
        : null,
      voltageClean || phaseTxt ? { icon: "mdi:sine-wave", label: t.contract_voltage, value: [voltageClean, phaseTxt].filter(Boolean).join(" · ") } : null,
      meterTxt ? { icon: "mdi:meter-electric-outline", label: t.contract_meter, value: meterTxt, key: "meter_reading_total" } : null,
    ].filter(Boolean);

    const adminRows = [
      payTxt ? { icon: "mdi:bank-check", label: t.contract_payment, value: payTxt, key: "sdd_active" } : null,
      offerAttrs.mailing_type ? { icon: "mdi:email-outline", label: t.contract_mailing, value: offerAttrs.mailing_type } : null,
      offerAttrs.distributor ? { icon: "mdi:domain", label: t.contract_distributor, value: offerAttrs.distributor } : null,
      offerAttrs.emergency_phone ? { icon: "mdi:phone-alert-outline", label: t.contract_emergency, value: offerAttrs.emergency_phone } : null,
      unread != null ? { icon: "mdi:bell-badge-outline", label: t.contract_notifications, value: String(unread), key: "unread_notifications" } : null,
    ].filter(Boolean);

    return (
      summaryHtml +
      this._renderContractGroup(t.group_contract_offer, offerRows) +
      this._renderContractGroup(t.group_contract_tech, techRows) +
      this._renderContractGroup(t.group_contract_admin, adminRows)
    );
  }

  // -------------------------------------------------------------------------
  // Interactive HA Energy Dashboard-style SVG Charts (Consumption & Bills)
  // -------------------------------------------------------------------------
  _renderActiveChart() {
    const chartEl = this.shadowRoot?.querySelector(".chart");
    if (!chartEl) return;
    const host = chartEl.querySelector(".svg-host");
    const tip = chartEl.querySelector(".tooltip");
    if (!host || !tip) return;

    const W = this._chartWidth || chartEl.clientWidth || 460;
    const kind = chartEl.dataset.chart;
    const palette = this._resolvePalette();
    const t = getStrings(this._hass);

    if (kind === "consumption") {
      const { items } = this._getStageDataset("consumi");
      if (!items.length) return;
      this._drawEnergyChart(host, tip, W, 168, {
        unit: "kWh",
        ariaLabel: t.chart_label_consumption,
        items,
        getLabel: (m) => this._fmtHistoryMonth(m, "short"),
        getSegments: (m) => {
          const v1 = Math.max(0, Number(m.f1_kwh || 0));
          const v2 = Math.max(0, Number(m.f2_kwh || 0));
          const v3 = Math.max(0, Number(m.f3_kwh || 0));
          const tot = Math.max(v1 + v2 + v3, Number(m.total_kwh || 0));
          if (v1 + v2 + v3 === 0 && tot > 0) {
            return [{ key: "tot", value: tot, color: palette.base }];
          }
          return [
            { key: "f1", value: v1, color: palette.f1 },
            { key: "f2", value: v2, color: palette.f2 },
            { key: "f3", value: v3, color: palette.f3 },
          ].filter((seg) => seg.value > 0);
        },
        buildTooltip: (m) => {
          const rows = [];
          for (const b of [...BANDS].reverse()) {
            const v = Number(m[`${b}_kwh`] || 0);
            if (v > 0) {
              rows.push(
                `<div class="tip-row"><span class="tip-marker" style="background:${rgbCss(palette[b])}"></span><span class="tip-name">${b.toUpperCase()}</span><span class="tip-value">${escapeHtml(fmtNum(this._hass, v, 1))} kWh</span></div>`
              );
            }
          }
          const tot = Number(m.total_kwh || (m.f1_kwh || 0) + (m.f2_kwh || 0) + (m.f3_kwh || 0));
          rows.push(
            `<div class="tip-row tip-total"><span class="tip-name">${escapeHtml(t.total_label)}</span><span class="tip-value">${escapeHtml(fmtNum(this._hass, tot, 1))} kWh</span></div>`
          );
          if (m.pmax_kw != null) {
            rows.push(
              `<div class="tip-row"><span class="tip-name">${escapeHtml(t.pmax_label)}</span><span class="tip-value">${escapeHtml(fmtNum(this._hass, m.pmax_kw, 1))} kW</span></div>`
            );
          }
          if (m.bill_amount != null) {
            rows.push(
              `<div class="tip-row"><span class="tip-name">${escapeHtml(t.bill_amount_label)}</span><span class="tip-value">${escapeHtml(fmtMoney(this._hass, m.bill_amount))}</span></div>`
            );
          }
          const titleStr = `${this._fmtHistoryMonth(m, "long")}${m.year ? ` ${m.year}` : ""}`;
          return `<div class="tip-title">${escapeHtml(titleStr)}</div>${rows.join("")}`;
        },
      });
    } else if (kind === "bills") {
      const { items } = this._getStageDataset("bollette");
      if (!items.length) return;
      const billColor = (inv) =>
        inv.status === "overdue"
          ? palette.error
          : inv.status === "unpaid"
            ? palette.warning
            : palette.base;
      this._drawEnergyChart(host, tip, W, 168, {
        unit: "€",
        ariaLabel: t.chart_label_bills,
        items,
        getLabel: (inv) => capitalize(fmtDate(this._hass, inv.period_end || inv.document_date, { month: "short" })),
        getSegments: (inv) => {
          const amt = Math.max(0, Number(inv.amount || 0));
          return amt > 0 ? [{ key: "bill", value: amt, color: billColor(inv) }] : [];
        },
        buildTooltip: (inv) => {
          const period = fmtPeriod(this._hass, inv.period_start, inv.period_end) || inv.document_number || "";
          const stLbl =
            inv.status === "paid" ? t.bill_paid : inv.status === "overdue" ? t.bill_overdue : t.bill_unpaid;
          return `
            <div class="tip-title">${escapeHtml(period)}</div>
            <div class="tip-row"><span class="tip-marker" style="background:${rgbCss(billColor(inv))}"></span><span class="tip-name">${escapeHtml(t.bill_amount_label)}</span><span class="tip-value">${escapeHtml(fmtMoney(this._hass, inv.amount))}</span></div>
            <div class="tip-row"><span class="tip-name">${escapeHtml(inv.document_number || "")}</span><span class="tip-value">${escapeHtml(stLbl)}</span></div>
          `;
        },
      });
    }
  }

  _drawEnergyChart(host, tip, W, H, opts) {
    const { items, unit, ariaLabel, getLabel, getSegments, buildTooltip } = opts;
    const n = items.length;
    const totals = items.map((item) => getSegments(item).reduce((acc, s) => acc + s.value, 0));
    const maxVal = Math.max(1, ...totals);
    const scale = niceScale(0, maxVal, 4);

    const top = 20;
    const bottom = 22;
    const hasFrac = scale.ticks.some((v) => v % 1 !== 0);
    const yLabels = scale.ticks.map((v) => fmtNum(this._hass, v, hasFrac ? 1 : 0, hasFrac ? 1 : 0));
    const left = Math.max(28, Math.ceil(Math.max(...yLabels.map((s) => s.length)) * 7) + 8);
    const right = 4;
    const plotW = Math.max(10, W - left - right);
    const plotH = H - top - bottom;
    const y = (v) => top + ((scale.max - v) / (scale.max - scale.min)) * plotH;
    const slotW = plotW / n;
    const barW = Math.min(40, Math.max(8, slotW * 0.62));

    const parts = [];
    scale.ticks.forEach((v, i) => {
      const yy = Math.round(y(v)) + 0.5;
      const cls = v === 0 ? "grid-zero" : "grid";
      parts.push(`<line class="${cls}" x1="${left}" x2="${W - right}" y1="${yy}" y2="${yy}"/>`);
      parts.push(`<text class="ylab" x="${left - 8}" y="${yy + 4}">${escapeHtml(yLabels[i])}</text>`);
    });
    parts.push(`<text class="ylab" x="${left - 8}" y="${top - 8}">${escapeHtml(unit)}</text>`);
    parts.push(`<rect class="hover-band" x="0" y="${top}" width="0" height="${plotH}" rx="4"/>`);

    for (let i = 0; i < n; i++) {
      const x = left + slotW * i + (slotW - barW) / 2;
      const segs = getSegments(items[i]);
      let acc = 0;
      const segHtml = segs
        .map((seg, j) => {
          const out = barSegmentPath(x, barW, y(acc), y(acc + seg.value), seg.color, j === segs.length - 1);
          acc += seg.value;
          return out;
        })
        .join("");
      parts.push(`<g class="bar-col" data-col="${i}">${segHtml}</g>`);
    }

    const xLabels = items.map(getLabel);
    const maxChars = Math.max(1, ...xLabels.map((s) => s.length));
    const estW = maxChars * 6.5 + 8;
    const stepChoices = [1, 2, 3, 4];
    const xStep = stepChoices.find((p) => slotW * p >= estW) || 4;
    for (let i = 0; i < n; i += xStep) {
      const cx = left + slotW * (i + 0.5);
      parts.push(`<text class="xlab" x="${cx.toFixed(1)}" y="${H - 4}">${escapeHtml(xLabels[i])}</text>`);
    }

    host.innerHTML = `
      <svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${escapeHtml(ariaLabel)}">
        <title>${escapeHtml(ariaLabel)}</title>
        ${parts.join("")}
        <rect class="hit" x="${left}" y="${top}" width="${plotW}" height="${plotH}"/>
      </svg>
    `;

    const svg = host.querySelector("svg");
    const hoverBand = svg?.querySelector(".hover-band");
    if (!svg || !hoverBand) return;

    const setActiveCol = (idx) => {
      const cols = svg.querySelectorAll?.(".bar-col") || [];
      if (idx === null) {
        svg.classList?.remove("has-hover");
        for (const c of cols) c.classList?.remove("is-active");
        return;
      }
      svg.classList?.add("has-hover");
      for (const c of cols) {
        if (Number(c.getAttribute?.("data-col")) === idx) c.classList?.add("is-active");
        else c.classList?.remove("is-active");
      }
    };

    const slotIndex = (ev) => {
      const r = svg.getBoundingClientRect();
      const idx = Math.floor((ev.clientX - r.left - left) / slotW);
      return idx >= 0 && idx < n ? idx : null;
    };

    const showTip = (idx) => {
      if (idx === null) return hideTip();
      this._hoverIdx = idx;
      setActiveCol(idx);
      hoverBand.setAttribute("x", (left + slotW * idx).toFixed(1));
      hoverBand.setAttribute("width", slotW.toFixed(1));
      tip.innerHTML = buildTooltip(items[idx]);
      tip.hidden = false;
      const cx = left + slotW * (idx + 0.5);
      const tw = tip.offsetWidth || 150;
      const lx = cx < W / 2 ? cx + slotW / 2 + 8 : cx - slotW / 2 - 8 - tw;
      tip.style.left = `${Math.max(0, Math.min(W - tw, lx))}px`;
      tip.style.top = `${Math.max(0, Math.min(top, H - (tip.offsetHeight || 86)))}px`;
    };

    const restorePinnedHighlight = () => {
      if (this._pinnedIdx !== null && this._pinnedIdx < n) {
        setActiveCol(this._pinnedIdx);
        hoverBand.setAttribute("x", (left + slotW * this._pinnedIdx).toFixed(1));
        hoverBand.setAttribute("width", slotW.toFixed(1));
      } else {
        setActiveCol(null);
        hoverBand.setAttribute("width", 0);
      }
    };

    const hideTip = () => {
      this._hoverIdx = null;
      tip.hidden = true;
      restorePinnedHighlight();
    };

    svg.addEventListener("pointermove", (ev) => {
      if (ev.pointerType === "mouse") showTip(slotIndex(ev));
    });
    svg.addEventListener("pointerleave", (ev) => {
      if (ev.pointerType === "mouse") hideTip();
    });
    svg.addEventListener("click", (ev) => {
      const idx = slotIndex(ev);
      if (idx === null) return;
      this._pinnedIdx = idx === this._pinnedIdx ? null : idx;
      this._hoverIdx = this._pinnedIdx;
      this._update(true);
    });

    if (this._hoverIdx !== null && this._hoverIdx < n) {
      showTip(this._hoverIdx);
    } else {
      restorePinnedHighlight();
    }
  }
}

// ---------------------------------------------------------------------------
// Visual Card Editor using Home Assistant native <ha-form>
// ---------------------------------------------------------------------------
class AlperiaSupplyCardEditor extends HTMLElement {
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
        name: "default_tab",
        selector: {
          select: {
            mode: "dropdown",
            options: [
              { value: "consumi", label: t.mode_consumi },
              { value: "bollette", label: t.mode_bollette },
            ],
          },
        },
      },
      {
        name: "compact",
        selector: { boolean: {} },
      },
      {
        name: "hide_expiry_alert",
        selector: { boolean: {} },
      },
      {
        type: "expandable",
        name: "",
        flatten: true,
        title: t.editor_badges_section,
        icon: "mdi:tag-multiple-outline",
        schema: [
          {
            name: "badges",
            selector: {
              entity: {
                multiple: true,
                filter: [
                  { integration: INTEGRATION_DOMAIN, domain: "sensor" },
                  { integration: INTEGRATION_DOMAIN, domain: "binary_sensor" },
                ],
              },
            },
          },
        ],
      },
      {
        type: "expandable",
        name: "",
        flatten: true,
        title: t.editor_info_cards_section,
        icon: "mdi:view-grid-outline",
        schema: [
          {
            name: "info_cards",
            selector: {
              select: {
                multiple: true,
                mode: "list",
                options: [
                  { value: "consumption", label: t.quick_consumption },
                  { value: "energy_price", label: t.quick_energy_price },
                  { value: "peak_power", label: t.quick_peak_power },
                  { value: "last_bill", label: t.quick_last_bill },
                ],
              },
            },
          },
        ],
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
        for (const k of ["title", "subtitle", "icon", "color"]) {
          if (!next[k]) delete next[k];
        }
        const sameList = (a, b) =>
          Array.isArray(a) && a.length === b.length && a.every((v, i) => v === b[i]);
        if (!Array.isArray(val.badges) || val.badges.length === 0) {
          delete next.badges;
        }
        if (!Array.isArray(val.info_cards)) {
          next.info_cards = [];
        } else if (sameList(val.info_cards, DEFAULT_INFO_CARDS)) {
          delete next.info_cards;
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
        title: t.editor_title,
        subtitle: t.editor_subtitle,
        icon: t.editor_icon,
        color: t.editor_color,
        default_tab: t.editor_default_tab,
        compact: t.editor_compact,
        hide_expiry_alert: t.editor_hide_expiry_alert,
        badges: "",
        info_cards: "",
      };
      return schema.name in labels ? labels[schema.name] : schema.name;
    };
    const resolvedBadges = Array.isArray(this._config.badges)
      ? this._config.badges
          .map((item) => {
            if (typeof item !== "string" || !item.trim()) return "";
            if (item.includes(".")) return item.trim();
            const key = BADGE_ALIASES[item.trim()] || item.trim();
            const devId =
              this._config.device_id || AlperiaSupplyCard._findFirstAlperiaDevice(this._hass);
            if (!devId || !this._hass?.entities) return "";
            for (const [eid, entry] of Object.entries(this._hass.entities)) {
              if (
                entry &&
                entry.device_id === devId &&
                (entry.translation_key === key || eid.endsWith(`_${key}`))
              ) {
                return eid;
              }
            }
            return "";
          })
          .filter(Boolean)
      : [];

    this._form.hass = this._hass;
    this._form.schema = this._buildSchema();
    this._form.data = {
      device_id: this._config.device_id || "",
      title: this._config.title || "",
      subtitle: this._config.subtitle || "",
      icon: this._config.icon || "",
      color: this._config.color || "",
      default_tab: this._config.default_tab || "consumi",
      compact: Boolean(this._config.compact),
      hide_expiry_alert: Boolean(this._config.hide_expiry_alert),
      badges: resolvedBadges,
      info_cards: Array.isArray(this._config.info_cards)
        ? this._config.info_cards
        : [...DEFAULT_INFO_CARDS],
    };
  }
}

// ---------------------------------------------------------------------------
// Safe Registration (survives Home Assistant's customElements registry swap)
// ---------------------------------------------------------------------------
function registerAlperiaCard() {
  const registry = window.customElements;
  if (!registry.get(CARD_TAG)) registry.define(CARD_TAG, AlperiaSupplyCard);
  if (!registry.get(EDITOR_TAG)) registry.define(EDITOR_TAG, AlperiaSupplyCardEditor);
}

if (window.customElements.get("home-assistant") || window.__ALPERIA_STANDALONE_DEMO__) {
  registerAlperiaCard();
} else {
  window.customElements.whenDefined("home-assistant").then(registerAlperiaCard);
  if (typeof window.addEventListener === "function") {
    window.addEventListener("load", () => {
      if (typeof document !== "undefined" && !document.querySelector("home-assistant")) {
        registerAlperiaCard();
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
    documentationURL: "https://github.com/fabioscarparo/HomeAssistant-Alperia#lovelace-card",
  });
}

console.info(
  `%c ALPERIA CARD %c ${VERSION} `,
  "color:#fff;background:#488fc2;font-weight:500",
  "color:#488fc2;background:transparent"
);
})();
