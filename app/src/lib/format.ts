export const eur = (n: number | null | undefined) =>
  new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(n || 0);
export const num = (n: number | null | undefined, d = 2) =>
  (n ?? 0).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
export const de = (d: string | null | undefined) => (d ? d.slice(0, 10).split('-').reverse().join('.') : '–');
export const todayISO = () => {
  const t = new Date();
  return new Date(t.getTime() - t.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
export const curMonth = () => todayISO().slice(0, 7);
export const monthName = (mo: string) =>
  new Date(mo + '-15T12:00:00').toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
export const monthShort = (mo: string) => mo.slice(5) + '/' + mo.slice(2, 4);
export const addMonths = (mo: string, n: number) => {
  let [y, m] = mo.split('-').map(Number);
  m += n; y += Math.floor((m - 1) / 12); m = ((m - 1) % 12 + 12) % 12 + 1;
  return y + '-' + String(m).padStart(2, '0');
};
export const addDays = (d: string, n: number) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
export function months(from: string, to: string) {
  const r: string[] = [];
  let m = from;
  while (m <= to && r.length < 600) { r.push(m); m = addMonths(m, 1); }
  return r;
}
/** Deutsche Zahleneingabe ("1.234,50") in Zahl umwandeln */
export const parseNum = (s: string | number | null | undefined): number | null => {
  if (s === null || s === undefined) return null;
  const t = String(s).trim().replace(/\s|€/g, '');
  if (!t) return null;
  // "1.234,50" → 1234.5 · "1.200" / "450.000" (Tausenderpunkte) → 1200 / 450000 · "9.2" → 9.2
  const de = t.includes(',') || /^-?\d{1,3}(\.\d{3})+$/.test(t);
  const v = parseFloat(de ? t.replace(/\./g, '').replace(',', '.') : t);
  return Number.isFinite(v) ? v : null;
};
