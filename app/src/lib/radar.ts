import type { Lease, MarketData, Org, Property, RentChange, Unit } from './supabase';
import { addMonths, curMonth, todayISO } from './format';
import { rentAt } from './rent';

export type Quality = 'hoch' | 'mittel' | 'gering' | 'Eigenangabe';
export type Ref = { v: number; lo: number; hi: number; src: string; mietspiegel: boolean; q: Quality; rows: MarketData[] };

const monthsSince = (d: string) => { const [y, m] = d.slice(0, 7).split('-').map(Number), [cy, cm] = curMonth().split('-').map(Number); return (cy - y) * 12 + (cm - m); };
/** Veraltet: Gültigkeit abgelaufen, sonst älter als 24 (Mietspiegel) bzw. 12 Monate */
export const isOld = (x: MarketData) => (x.gueltig_bis ? x.gueltig_bis < todayISO() : monthsSince(x.stand) > (x.typ === 'Mietspiegel' ? 24 : 12));
export function quality(x: MarketData): Quality | 'veraltet' {
  if (isOld(x)) return 'veraltet';
  if (x.typ === 'Mietspiegel') return 'hoch';
  return x.anzahl >= 30 ? 'hoch' : x.anzahl >= 15 ? 'mittel' : 'gering';
}
const key = (s: string) => s.trim().toLowerCase();

/** Vergleichsmiete für ein Objekt: gültiger Mietspiegel hat Vorrang, sonst Marktdaten, sonst eigene Angabe am Objekt */
export function referenceFor(p: Property, market: MarketData[]): Ref | null {
  const all = market.filter((m) => key(m.ort) === key(p.ort || '') && !isOld(m));
  const ms = all.filter((m) => m.typ === 'Mietspiegel');
  const use = ms.length ? ms : all;
  if (use.length) {
    const v = use.reduce((a, x) => a + x.wert, 0) / use.length;
    const q: Quality = ms.length ? 'hoch' : use.some((x) => quality(x) === 'gering') ? 'gering' : use.every((x) => quality(x) === 'hoch') ? 'hoch' : 'mittel';
    return { v, lo: Math.min(...use.map((x) => x.unten || x.wert)), hi: Math.max(...use.map((x) => x.oben || x.wert)), src: use.map((x) => `${x.typ} ${x.quelle || p.ort}`.trim()).join('; '), mietspiegel: !!ms.length, q, rows: use };
  }
  if (p.vergleichsmiete && p.vergleichsmiete > 0) return { v: p.vergleichsmiete, lo: p.vergleichsmiete, hi: p.vergleichsmiete, src: 'Eigene Angabe am Objekt', mietspiegel: false, q: 'Eigenangabe', rows: [] };
  return null;
}

export type Analysis = {
  l: Lease; u: Unit; p: Property; akt: number; ist: number; ref: Ref | null; ziel: number; luecke: number; abw: number;
  vertrag: '' | 'Staffelmiete' | 'Indexmiete'; ab: string; wartefrist: boolean; kappung: number; basis: number; cap: number; erreichbar: number; vorschlag: number;
};

/** Rechtlicher Vorcheck nach § 558 BGB: 15 Monate seit letzter Änderung, Wirksamkeit frühestens im dritten Monat nach Zugang, Kappungsgrenze in 3 Jahren */
export function analyse(l: Lease, u: Unit, p: Property, org: Org, market: MarketData[], changes: RentChange[]): Analysis | null {
  if (!u.flaeche || u.flaeche <= 0) return null;
  const cur = curMonth(), ref = referenceFor(p, market);
  const last = changes.filter((c) => c.lease_id === l.id).map((c) => c.ab).sort().pop() || l.beginn;
  // Bereits vereinbarte, künftige Erhöhungen zählen mit: verglichen wird die zuletzt vereinbarte Miete
  const lastMo = last.slice(0, 7), akt = rentAt(l, lastMo > cur ? lastMo : cur, changes);
  const ziel = ref ? ref.v * u.flaeche : 0;
  const sperr = addMonths(last.slice(0, 7), 15), frueh = addMonths(cur, 3);
  const abMo = sperr > frueh ? sperr : frueh, ab = abMo + '-01';
  const basis = rentAt(l, addMonths(abMo, -36), changes);
  const kappung = p.angespannt ? 15 : org.kappung || 20, cap = basis * (1 + kappung / 100);
  const vertrag = l.vertragsart === 'Standard' ? '' : l.vertragsart;
  const erreichbar = !ref || vertrag ? 0 : Math.max(0, Math.min(ziel, cap) - akt);
  return {
    l, u, p, akt, ist: akt / u.flaeche, ref, ziel, luecke: Math.max(0, ziel - akt), abw: ziel ? (1 - akt / ziel) * 100 : 0,
    vertrag, ab, wartefrist: sperr > frueh, kappung, basis, cap, erreichbar, vorschlag: Math.floor(akt + erreichbar),
  };
}

export const statusOf = (abw: number, org: Org): [string, 'ok' | 'wa' | 'ac'] =>
  abw < 0 ? ['über Vergleich', 'ok'] : abw < org.radar_leicht ? ['marktgerecht', 'ok'] : abw < org.radar_erhoeht ? ['leichtes Potenzial', 'wa'] : abw < org.radar_hoch ? ['erhöhtes Potenzial', 'ac'] : ['hohes Potenzial', 'ac'];
