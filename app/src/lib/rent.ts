import type { Lease, Payment, RentChange } from './supabase';
import { addDays, curMonth, months, todayISO } from './format';

/** Fälligkeit: Miete am 3. des Monats, 2 Tage Kulanz (wie in der bisherigen ProMieter-App) */
export const DUE_DAY = 3;
export const GRACE_DAYS = 2;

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
    .filter((mo) => addDays(mo + '-' + String(DUE_DAY).padStart(2, '0'), GRACE_DAYS) <= stichtag)
    .map((mo) => ({ mo, offen: sollAt(l, mo, changes) - paidIn(l, mo, pays) }))
    .filter((x) => x.offen > 0.005);
}

export type MonthStatus = 'bezahlt' | 'teilweise' | 'offen' | 'überfällig' | 'nicht fällig';
export function monthStatus(l: Lease, mo: string, pays: Payment[], changes: RentChange[]): { status: MonthStatus; soll: number; ist: number } {
  const soll = sollAt(l, mo, changes), ist = paidIn(l, mo, pays);
  if (ist >= soll - 0.005) return { status: 'bezahlt', soll, ist };
  const due = addDays(mo + '-' + String(DUE_DAY).padStart(2, '0'), GRACE_DAYS);
  if (due > todayISO()) return { status: ist > 0 ? 'teilweise' : 'nicht fällig', soll, ist };
  if (mo < curMonth() || ist === 0) return { status: ist > 0 ? 'teilweise' : 'überfällig', soll, ist };
  return { status: 'offen', soll, ist };
}
