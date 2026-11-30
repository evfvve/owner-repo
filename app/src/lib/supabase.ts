import { createClient } from '@supabase/supabase-js';

// Öffentlicher Schlüssel: für den Browser gedacht. Die Daten schützen die Zugriffsregeln (RLS) in der Datenbank.
export const SUPABASE_URL = 'https://xkutaxpocgdldrvkxuus.supabase.co';
const SUPABASE_KEY = 'sb_publishable_onT34xETKd7Qx9JcEvoqKg_07eKWehj';

export const sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { flowType: 'pkce', detectSessionInUrl: true, persistSession: true },
});

// Öffentlicher Demo-Zugang: sieht nur die Demo-Firma mit fiktiven Daten. Passwort und E-Mail sind in der Datenbank gegen Änderung geschützt.
export const DEMO_EMAIL = 'demo@example.com';
const DEMO_PASSWORD = 'Demo-GFvSnHd3II7t2WVZbBqm';
export const wantsDemo = () => new URLSearchParams(location.search).has('demo');
export const isDemoSession = (s: { user?: { email?: string } } | null) => s?.user?.email === DEMO_EMAIL;
export const signInDemo = () => sb.auth.signInWithPassword({ email: DEMO_EMAIL, password: DEMO_PASSWORD });
/** Abmelden. Im Demo-Zugang nur auf diesem Gerät, damit andere Besucher angemeldet bleiben. */
export async function signOut() {
  const { data } = await sb.auth.getSession();
  if (isDemoSession(data.session)) { await sb.auth.signOut({ scope: 'local' }); location.replace(location.pathname); }
  else await sb.auth.signOut();
}

export type Property = {
  id: string; org_id: string; name: string; typ: string; strasse: string; plz: string; ort: string; bundesland: string;
  baujahr: number | null; kaufpreis: number | null; wert: number | null; angespannt: boolean; vergleichsmiete: number | null;
  notiz: string; archived: boolean; created_at: string;
};
export type Unit = { id: string; org_id: string; property_id: string; name: string; flaeche: number | null; zimmer: number | null; ausstattung: string; merkmale: string };
export type Renter = { id: string; org_id: string; name: string; email: string; telefon: string; anschrift: string; notiz: string; archived: boolean };
export type Lease = {
  id: string; org_id: string; unit_id: string; renter_id: string; beginn: string; ende: string | null; vertrag_datum: string | null;
  kaltmiete: number; nebenkosten: number; kaution: number; vertragsart: 'Standard' | 'Staffelmiete' | 'Indexmiete'; mahnstufe: number; mahn_datum: string | null;
  personen: number;
};
export type RentChange = { id: string; org_id: string; lease_id: string; ab: string; kaltmiete: number };
export type Payment = { id: string; org_id: string; lease_id: string; monat: string; betrag: number; datum: string; quelle: string; created_at: string; bank_tx_id: string | null };
export type Task = {
  id: string; org_id: string; property_id: string | null; titel: string; typ: 'Aufgabe' | 'Schaden' | 'Wartung';
  prio: 'Hoch' | 'Mittel' | 'Niedrig'; status: 'Offen' | 'In Arbeit' | 'Erledigt'; faellig: string | null; notiz: string; created_at: string;
};
export type Org = {
  id: string; name: string; absender: string; briefkopf: string; bankverbindung: string; fusszeile: string; ort: string;
  faellig_tag: number; kulanz_tage: number; zahlungsziel_tage: number; gebuehr_1: number; gebuehr_2: number; gebuehr_3: number;
  radar_leicht: number; radar_erhoeht: number; radar_hoch: number; kappung: number;
};
export type BankImport = { id: string; org_id: string; dateiname: string; von: string | null; bis: string | null; neu: number; doppelt: number; created_at: string };
export type BankTx = {
  id: string; org_id: string; import_id: string | null; dedup_key: string; datum: string; betrag: number; name: string; zweck: string;
  status: 'offen' | 'verbucht' | 'ignoriert'; lease_id: string | null; monat: string | null; vorschlag: boolean; created_at: string;
};
export type Letter = { id: string; org_id: string; lease_id: string; stufe: number; betrag: number; gebuehr: number; monate: string[]; frist: string; created_at: string };
export type Meter = { id: string; org_id: string; property_id: string; unit_id: string | null; art: string; nummer: string; masseinheit: string; aktiv: boolean; ersetzt_am: string | null; notiz: string };
export type Reading = { id: string; org_id: string; meter_id: string; datum: string; stand: number; notiz: string };
export type CostItem = { id: string; org_id: string; property_id: string; jahr: number; kostenart: string; betrag: number; schluessel: 'flaeche' | 'einheiten' | 'personen'; umlagefaehig: boolean; notiz: string };
export type Member = { org_id: string; user_id: string; email: string; role: 'inhaber' | 'admin' | 'mitarbeiter' };
export type Invitation = { org_id: string; email: string; role: string; created_at: string };

// Zahlen kommen von PostgREST bei numeric als String: hier vereinheitlichen
const NUM = new Set(['baujahr', 'kaufpreis', 'wert', 'vergleichsmiete', 'flaeche', 'zimmer', 'kaltmiete', 'nebenkosten', 'kaution', 'betrag', 'mahnstufe', 'stand', 'gebuehr', 'gebuehr_1', 'gebuehr_2', 'gebuehr_3', 'personen', 'jahr', 'neu', 'doppelt', 'radar_leicht', 'radar_erhoeht', 'radar_hoch', 'kappung', 'unten', 'oben', 'anzahl', 'ist', 'vergleich', 'luecke', 'erreichbar', 'einheiten', 'groesse']);
// Gleichnamige Felder, die in einzelnen Tabellen keine Zahl sind (z. B. "stand" = Datum bei Marktdaten)
const NOT_NUM: Record<string, string[]> = { market_data: ['stand'] };
export function normalize<T>(rows: any[], table = ''): T[] {
  const skip = new Set(NOT_NUM[table] || []);
  return rows.map((r) => {
    const o: any = { ...r };
    for (const k of Object.keys(o)) if (NUM.has(k) && !skip.has(k) && o[k] !== null && o[k] !== undefined) o[k] = Number(o[k]);
    return o as T;
  });
}
export type MarketData = { id: string; org_id: string; ort: string; typ: 'Mietspiegel' | 'Bestandsmieten' | 'Neuvertragsmieten' | 'Angebotsmieten' | 'Durchschnitt'; wert: number; unten: number | null; oben: number | null; stand: string; gueltig_bis: string | null; anzahl: number; quelle: string; url: string; notiz: string };
export type RadarSnapshot = { org_id: string; datum: string; einheiten: number; ist: number; vergleich: number; luecke: number; erreichbar: number };
export type Doc = { id: string; org_id: string; property_id: string | null; renter_id: string | null; ordner: string; kategorie: string; name: string; path: string; groesse: number; mime: string; archived: boolean; created_at: string };
export type PortalMessage = { id: string; org_id: string; renter_id: string; sender: 'mieter' | 'vermieter'; kategorie: 'Nachricht' | 'Schaden' | 'Zählerstand'; body: string; foto_path: string | null; gelesen: boolean; vorgang: boolean; created_at: string };
export type Automation = { org_id: string; key: AutoKey; enabled: boolean; param: number; titel: string; last_run: string | null };
export type AutoKey = 'mahnung' | 'vertragsende' | 'zaehler' | 'nebenkosten' | 'dokumente' | 'wiederkehrend' | 'finanzen';
