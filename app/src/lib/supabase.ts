import { createClient } from '@supabase/supabase-js';

// Öffentlicher Schlüssel: für den Browser gedacht. Die Daten schützen die Zugriffsregeln (RLS) in der Datenbank.
export const SUPABASE_URL = 'https://xkutaxpocgdldrvkxuus.supabase.co';
const SUPABASE_KEY = 'sb_publishable_onT34xETKd7Qx9JcEvoqKg_07eKWehj';

export const sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { flowType: 'pkce', detectSessionInUrl: true, persistSession: true },
});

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
};
export type RentChange = { id: string; org_id: string; lease_id: string; ab: string; kaltmiete: number };
export type Payment = { id: string; org_id: string; lease_id: string; monat: string; betrag: number; datum: string; quelle: string; created_at: string };
export type Task = {
  id: string; org_id: string; property_id: string | null; titel: string; typ: 'Aufgabe' | 'Schaden' | 'Wartung';
  prio: 'Hoch' | 'Mittel' | 'Niedrig'; status: 'Offen' | 'In Arbeit' | 'Erledigt'; faellig: string | null; notiz: string; created_at: string;
};
export type Org = { id: string; name: string };
export type Member = { org_id: string; user_id: string; email: string; role: 'inhaber' | 'admin' | 'mitarbeiter' };
export type Invitation = { org_id: string; email: string; role: string; created_at: string };

// Zahlen kommen von PostgREST bei numeric als String: hier vereinheitlichen
const NUM = new Set(['baujahr', 'kaufpreis', 'wert', 'vergleichsmiete', 'flaeche', 'zimmer', 'kaltmiete', 'nebenkosten', 'kaution', 'betrag', 'mahnstufe']);
export function normalize<T>(rows: any[]): T[] {
  return rows.map((r) => {
    const o: any = { ...r };
    for (const k of Object.keys(o)) if (NUM.has(k) && o[k] !== null && o[k] !== undefined) o[k] = Number(o[k]);
    return o as T;
  });
}
