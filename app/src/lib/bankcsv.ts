// Liest CSV-Kontoauszüge deutscher Banken (Sparkasse, Volksbank, ING, Commerzbank, DKB u. a.)
import { parseNum } from './format';

const nrm = (s: string) => String(s || '').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss');

function parseCSV(t: string, d: string) {
  const r: string[][] = []; let row: string[] = [], c = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; }
    else if (ch === '"') q = true;
    else if (ch === d) { row.push(c); c = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; row.push(c); c = ''; r.push(row); row = []; }
    else c += ch;
  }
  if (c || row.length) { row.push(c); r.push(row); }
  return r;
}
const toISO = (s: string) => {
  s = (s || '').trim();
  let m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/); if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2})$/); if (m) return `20${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  return '';
};

export type ParsedTx = { datum: string; betrag: number; name: string; zweck: string; text: string; dedup_key: string };
export type ParseResult = { rows: ParsedTx[]; ausgaben: number; von: string; bis: string };

export async function parseBankFile(f: File): Promise<ParseResult> {
  const buf = await f.arrayBuffer();
  let t: string;
  try { t = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { t = new TextDecoder('windows-1252').decode(buf); }
  t = t.replace(/^﻿/, '');
  const head = t.split(/\r?\n/).slice(0, 30).join('\n'), cnt = (x: string) => head.split(x).length;
  const d = [';', '\t', ','].reduce((a, x) => (cnt(x) > cnt(a) ? x : a), ';');
  const rows = parseCSV(t, d);
  const hi = rows.findIndex((r) => { const j = nrm(r.join(' ')); return /betrag/.test(j) && /(datum|buchung|valuta)/.test(j); });
  if (hi < 0) throw new Error('Spalten nicht erkannt. Die Datei braucht mindestens eine Spalte für das Buchungsdatum und eine für den Betrag.');
  const h = rows[hi].map(nrm), ix = (re: RegExp) => h.findIndex((x) => re.test(x));
  const ci = ix(/buchungstag|^buchung$|buchungsdatum|^datum/), dI = ci >= 0 ? ci : ix(/valuta|wertstellung/);
  const aI = ix(/^betrag/), nI = ix(/zahlungspflichtiger|beguenstigter|auftraggeber|empfaenger|^name/), zI = ix(/verwendungszweck/);
  if (dI < 0 || aI < 0) throw new Error('Spalten nicht erkannt. Die Datei braucht mindestens eine Spalte für das Buchungsdatum und eine für den Betrag.');
  const out: ParsedTx[] = []; let ausgaben = 0, von = '', bis = '';
  for (const r of rows.slice(hi + 1)) {
    if (r.length <= aI) continue;
    const datum = toISO(r[dI]); const betrag = parseNum(r[aI]) ?? 0;
    if (!datum) continue;
    if (!von || datum < von) von = datum; if (datum > bis) bis = datum;
    if (betrag <= 0) { ausgaben++; continue; }
    const text = r.filter((_, i) => i !== aI).join(' ').replace(/\s+/g, ' ').trim();
    out.push({ datum, betrag, name: nI >= 0 ? (r[nI] || '').trim().slice(0, 200) : '', zweck: zI >= 0 ? (r[zI] || '').trim().slice(0, 500) : '', text, dedup_key: `${datum}|${betrag.toFixed(2)}|${text.slice(0, 160)}` });
  }
  return { rows: out, ausgaben, von, bis };
}

/** Vorschlag: Mieter anhand von Namensbestandteilen und Betrag (Vielfaches der Warmmiete) */
export function suggest(text: string, betrag: number, cands: { leaseId: string; name: string; soll: number }[]) {
  const hay = nrm(text); let best: string | null = null, bs = 0;
  for (const c of cands) {
    const tk = nrm(c.name).replace(/\(.*?\)/g, ' ').split(/[\s,.\-]+/).filter((x) => x.length >= 3);
    if (!tk.length) continue;
    const hit = tk.filter((x) => hay.includes(x)).length;
    const k = c.soll > 0 ? betrag / c.soll : 0, am = k >= 1 && Math.abs(k - Math.round(k)) < 0.002;
    if (!hit || (hit < 2 && tk.length > 1 && !am)) continue;
    const sc = hit * 10 + (am ? 5 : 0);
    if (sc > bs) { bs = sc; best = c.leaseId; }
  }
  return best;
}
