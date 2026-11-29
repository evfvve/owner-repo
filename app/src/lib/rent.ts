import type { Lease, Payment, RentChange } from './supabase';
import { addDays, curMonth, months, todayISO } from './format';

/** Fälligkeit und Kulanz kommen aus den Firmeneinstellungen (Standard: am 3., 2 Tage Kulanz) */
export let DUE_DAY = 3;
export let GRACE_DAYS = 2;
export function setRentConfig(due: number, grace: number) { DUE_DAY = due || 3; GRACE_DAYS = grace ?? 2; }
export const dueDate = (mo: string) => mo + '-' + String(DUE_DAY).padStart(2, '0');

export const isActive = (l: Lease, mo: string) => l.beginn.slice(0, 7) <= mo && (!l.ende || l.ende.slice(0, 7) >= mo);

export function rentAt(l: Lease, mo: string, changes: RentChange[]) {
  const c = changes.filter((x) => x.lease_id === l.id && x.ab.slice(0, 7) <= mo).sort((a, b) => a.ab.localeCompare(b.ab)).pop();
  return c ? c.kaltmiete : l.kaltmiete;
}
export const sollAt = (l: Lease, mo: string, changes: RentChange[]) => rentAt(l, mo, changes) + (l.nebenkosten || 0);
export const paidIn = (l: Lease, mo: string, pays: Payment[]) =>
  pays.filter((p) => p.lease_id === l.id && p.monat === mo).reduce((a, p) => a + p.betrag, 0);

/** Offene Monatsbeträge, deren Fälligkeit (inkl. Kulanz) bis zum Stichtag erreicht ist */
export function openItems(l: Lease, pays: Payment[], changes: RentChange[], stichtag = todayISO()) {
  const end = (l.ende && l.ende < stichtag ? l.ende : stichtag).slice(0, 7);
  return months(l.beginn.slice(0, 7), end)
    .filter((mo) => addDays(dueDate(mo), GRACE_DAYS) <= stichtag)
    .map((mo) => ({ mo, offen: sollAt(l, mo, changes) - paidIn(l, mo, pays) }))
    .filter((x) => x.offen > 0.005);
}

export type MonthStatus = 'bezahlt' | 'teilweise' | 'offen' | 'überfällig' | 'nicht fällig';
export function monthStatus(l: Lease, mo: string, pays: Payment[], changes: RentChange[]): { status: MonthStatus; soll: number; ist: number } {
  const soll = sollAt(l, mo, changes), ist = paidIn(l, mo, pays);
  if (ist >= soll - 0.005) return { status: 'bezahlt', soll, ist };
  const due = addDays(dueDate(mo), GRACE_DAYS);
  if (due > todayISO()) return { status: ist > 0 ? 'teilweise' : 'nicht fällig', soll, ist };
  if (mo < curMonth() || ist === 0) return { status: ist > 0 ? 'teilweise' : 'überfällig', soll, ist };
  return { status: 'offen', soll, ist };
}

/** Verteilt einen Zahlungseingang auf offene Monate ab startMonat (älteste zuerst); Rest auf den letzten Monat */
export function allocate(l: Lease, betrag: number, startMonat: string, pays: Payment[], changes: RentChange[]) {
  const out: { monat: string; betrag: number }[] = [];
  let rest = betrag, last = startMonat, mo = startMonat;
  for (let i = 0; i < 36 && rest > 0.005; i++) {
    if (isActive(l, mo) || mo === startMonat) {
      const offen = Math.max(0, sollAt(l, mo, changes) - paidIn(l, mo, pays) - out.filter((x) => x.monat === mo).reduce((a, x) => a + x.betrag, 0));
      const p = Math.min(rest, offen);
      if (p > 0.005) { out.push({ monat: mo, betrag: +p.toFixed(2) }); rest -= p; }
      last = mo;
    }
    const [y, m] = mo.split('-').map(Number); mo = m === 12 ? (y + 1) + '-01' : y + '-' + String(m + 1).padStart(2, '0');
  }
  if (rest > 0.005) out.push({ monat: last, betrag: +rest.toFixed(2) });
  return out;
}
