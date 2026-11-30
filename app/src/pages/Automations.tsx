import { useEffect, useMemo, useRef, useState } from 'react';
import { sb, type AutoKey, type Automation } from '../lib/supabase';
import { must, useApp } from '../lib/store';
import { addDays, addMonths, curMonth, de, eur, monthName, todayISO } from '../lib/format';
import { isActive, openItems, paidIn, sollAt } from '../lib/rent';
import { Field, PageHeader, Pill } from '../components/ui';

type Def = { key: AutoKey; name: string; text: string; param: string; def: number; min: number; max: number; titel?: boolean };
export const AUTOS: Def[] = [
  { key: 'mahnung', name: 'Zahlungserinnerung bei überfälliger Miete', text: 'Hinweis, wenn die Miete eines Monats so viele Tage nach Fälligkeit noch offen ist. Die Erinnerung erstellst du unter „Bankumsätze und Mahnwesen“.', param: 'Tage nach Fälligkeit', def: 5, min: 0, max: 60 },
  { key: 'vertragsende', name: 'Benachrichtigung vor Mietvertragsende', text: 'Hinweis vor einem eingetragenen Mietende, damit du Übergabe und Nachvermietung planen kannst.', param: 'Tage vorher', def: 90, min: 1, max: 365 },
  { key: 'zaehler', name: 'Erinnerung an Zählerablesung', text: 'Hinweis, wenn ein aktiver Zähler so lange nicht abgelesen wurde.', param: 'Monate ohne Ablesung', def: 12, min: 1, max: 36 },
  { key: 'nebenkosten', name: 'Erinnerung an Nebenkostenabrechnung', text: 'Hinweis auf die Abrechnung des Vorjahres ab diesem Monat. Die gesetzliche Frist endet am 31.12.', param: 'Ab Monat (1–12)', def: 9, min: 1, max: 12 },
  { key: 'dokumente', name: 'Benachrichtigung bei neuen Dokumenten', text: 'Zeigt Dokumente, die in diesem Zeitraum hochgeladen wurden.', param: 'Zeitraum in Tagen', def: 7, min: 1, max: 60 },
  { key: 'wiederkehrend', name: 'Wiederkehrende Aufgabe', text: 'Legt die Aufgabe automatisch als Vorgang an, sobald sie wieder fällig ist, zum Beispiel Rauchmelder prüfen oder Treppenhausreinigung kontrollieren.', param: 'Alle n Monate', def: 12, min: 1, max: 60, titel: true },
  { key: 'finanzen', name: 'Regelmäßige Finanzübersicht', text: 'Zeigt ab diesem Tag des Monats die Übersicht mit Soll, Eingang und offenen Beträgen im Dashboard.', param: 'Ab Tag im Monat', def: 1, min: 1, max: 28 },
];
const get = (list: Automation[], key: AutoKey) => list.find((a) => a.key === key);

export type Hint = { tone: 'ac' | 'wa' | 'ok'; text: string; sub?: string; to?: string };

/** Hinweise aus den aktivierten Automationen */
export function useHints(): Hint[] {
  const { data } = useApp();
  return useMemo(() => {
    const h: Hint[] = [], t = todayISO(), cur = curMonth(), on = (k: AutoKey) => { const a = get(data.automations, k); return a?.enabled ? a.param : null; };
    const renter = (id: string) => data.renters.find((r) => r.id === id)?.name || '';
    let p = on('mahnung');
    if (p !== null) data.leases.forEach((l) => { const o = openItems(l, data.payments, data.changes, addDays(t, -p!)); if (o.length) h.push({ tone: 'ac', text: `${renter(l.renter_id)}: ${eur(o.reduce((a, x) => a + x.offen, 0))} überfällig`, sub: o.length > 3 ? `${o.length} Monate (${monthName(o[0].mo)} bis ${monthName(o[o.length - 1].mo)})` : o.map((x) => monthName(x.mo)).join(', '), to: '/bank' }); });
    p = on('vertragsende');
    if (p !== null) data.leases.filter((l) => l.ende && l.ende >= t && l.ende <= addDays(t, p!)).forEach((l) => h.push({ tone: 'wa', text: `Mietende am ${de(l.ende)}: ${renter(l.renter_id)}`, sub: 'Übergabe, Zählerablesung und Nachvermietung planen', to: '/mieter?id=' + l.renter_id }));
    p = on('zaehler');
    if (p !== null) { const lim = addMonths(cur, -p) + t.slice(7); data.meters.filter((m) => m.aktiv).forEach((m) => { const last = data.readings.filter((r) => r.meter_id === m.id).map((r) => r.datum).sort().pop(); if (!last || last < lim) h.push({ tone: 'wa', text: `Zähler ${m.art} ${m.nummer}: Ablesung fällig`, sub: last ? 'zuletzt ' + de(last) : 'noch nie abgelesen', to: '/zaehler' }); }); }
    p = on('nebenkosten');
    if (p !== null && +cur.slice(5) >= p) { const y = +cur.slice(0, 4) - 1; data.properties.filter((pr) => !pr.archived && data.units.some((u) => u.property_id === pr.id)).forEach((pr) => h.push({ tone: 'wa', text: `Nebenkostenabrechnung ${y}: ${pr.name}`, sub: `Frist 31.12.${y + 1}`, to: '/nebenkosten' })); }
    p = on('dokumente');
    if (p !== null) data.docs.filter((d) => !d.archived && d.created_at.slice(0, 10) >= addDays(t, -p!)).forEach((d) => h.push({ tone: 'ok', text: 'Neues Dokument: ' + d.name, sub: de(d.created_at), to: '/dokumente' }));
    p = on('finanzen');
    if (p !== null && +t.slice(8) >= p) { const act = data.leases.filter((l) => isActive(l, cur)), so = act.reduce((a, l) => a + sollAt(l, cur, data.changes), 0), ei = act.reduce((a, l) => a + paidIn(l, cur, data.payments), 0); h.push({ tone: 'ok', text: `Finanzübersicht ${monthName(cur)}`, sub: `Soll ${eur(so)} · Eingang ${eur(ei)} · offen ${eur(Math.max(0, so - ei))}`, to: '/berichte' }); }
    const unread = data.messages.filter((m) => m.sender === 'mieter' && !m.gelesen).length;
    if (unread) h.unshift({ tone: 'ac', text: `${unread} neue Nachricht${unread > 1 ? 'en' : ''} aus dem Mieterportal`, to: '/nachrichten' });
    return h;
  }, [data]);
}

/** Wiederkehrende Aufgabe anlegen, wenn fällig. Der Lauf wird vorher in der Datenbank reserviert, damit parallel angemeldete Nutzer keine Dubletten erzeugen. */
export function useRecurringTasks() {
  const { org, data, reload } = useApp();
  const done = useRef('');
  useEffect(() => {
    const a = get(data.automations, 'wiederkehrend');
    if (!org || !a?.enabled || !a.titel.trim() || done.current === org.id + todayISO()) return;
    const t = todayISO(), dueFrom = addMonths(t.slice(0, 7), -a.param) + t.slice(7);
    if (a.last_run && a.last_run > dueFrom) return;
    done.current = org.id + t;
    (async () => {
      let q = sb.from('automations').update({ last_run: t }).eq('org_id', org.id).eq('key', 'wiederkehrend');
      q = a.last_run ? q.eq('last_run', a.last_run) : q.is('last_run', null);
      const r = await q.select('key');
      if (!r.data?.length) return; // jemand anderes war schneller
      await sb.from('tasks').insert({ org_id: org.id, titel: a.titel.trim().slice(0, 200), typ: 'Wartung', prio: 'Mittel', faellig: addDays(t, 14), notiz: `Automatisch angelegt (alle ${a.param} Monate).` });
      reload();
    })();
  }, [org, data.automations, reload]);
}

export function Automations() {
  const { org, data, reload, toast } = useApp();
  const [vals, setVals] = useState<Record<string, { param: string; titel: string }>>({});
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const save = async (d: Def, patch: Partial<Automation>) => {
    const a = get(data.automations, d.key);
    const row = { org_id: org!.id, key: d.key, enabled: a?.enabled ?? false, param: a?.param ?? d.def, titel: a?.titel ?? '', ...patch, updated_at: new Date().toISOString() };
    if (patch.enabled !== undefined) setPending((o) => ({ ...o, [d.key]: patch.enabled! }));
    try { must(await sb.from('automations').upsert(row)); await reload(); setPending((o) => { const n = { ...o }; delete n[d.key]; return n; }); toast(patch.enabled === undefined ? 'Gespeichert' : patch.enabled ? `„${d.name}“ aktiviert` : `„${d.name}“ ausgeschaltet`); } catch (e: any) { setPending((o) => { const n = { ...o }; delete n[d.key]; return n; }); toast(e.message, 'err'); }
  };
  return (
    <>
      <PageHeader title="Automationen" sub={`${data.automations.filter((a) => a.enabled).length} von ${AUTOS.length} aktiv`} />
      <div className="mb-5 rounded-xl border-l-4 border-ac bg-rl px-4 py-3 text-sm">Automationen sind ausgeschaltet, bis du sie aktivierst. Sie erzeugen Hinweise im Dashboard und legen höchstens Vorgänge an. Es wird nichts versendet, nichts überwiesen und keine Erklärung abgegeben.</div>
      <div className="flex flex-col gap-3">
        {AUTOS.map((d) => {
          const a = get(data.automations, d.key), on = pending[d.key] ?? !!a?.enabled, v = vals[d.key] || { param: String(a?.param ?? d.def), titel: a?.titel ?? '' };
          const p = Math.round(Number(v.param)), bad = !Number.isFinite(p) || p < d.min || p > d.max;
          const dirty = String(a?.param ?? d.def) !== v.param || (d.titel && (a?.titel ?? '') !== v.titel);
          return (
            <section key={d.key} className="card p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="max-w-2xl"><div className="font-semibold">{d.name}</div><p className="text-sm text-mu">{d.text}</p></div>
                <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                  <input type="checkbox" className="h-5 w-5 accent-[rgb(var(--ac))]" checked={on} disabled={d.key in pending} onChange={(e) => { if (e.target.checked && d.titel && !v.titel.trim()) { toast('Bitte zuerst einen Titel für die Aufgabe eintragen.', 'err'); return; } save(d, { enabled: e.target.checked, param: bad ? d.def : p, titel: v.titel.trim() }); }} />
                  {on ? <Pill tone="ok">Aktiv</Pill> : <Pill>Aus</Pill>}
                </label>
              </div>
              <div className="mt-3 flex flex-wrap items-end gap-2">
                <Field label={`${d.param} (${d.min}–${d.max})`}><input className="inp w-40" inputMode="numeric" value={v.param} onChange={(e) => setVals((o) => ({ ...o, [d.key]: { ...v, param: e.target.value } }))} /></Field>
                {d.titel && <Field label="Titel der Aufgabe" className="min-w-[240px] flex-1"><input className="inp" value={v.titel} maxLength={200} placeholder="z. B. Rauchmelder prüfen" onChange={(e) => setVals((o) => ({ ...o, [d.key]: { ...v, titel: e.target.value } }))} /></Field>}
                {dirty && <button className="btn" disabled={bad} onClick={() => save(d, { param: p, titel: v.titel.trim() })}>Speichern</button>}
              </div>
              {bad && <p className="mt-1 text-sm text-ac">Bitte eine Zahl zwischen {d.min} und {d.max} eingeben.</p>}
              {d.key === 'wiederkehrend' && a?.last_run && <p className="mt-2 text-xs text-mu">Zuletzt angelegt am {de(a.last_run)}. Nächste Fälligkeit: {de(addMonths(a.last_run.slice(0, 7), a.param) + a.last_run.slice(7))}.</p>}
            </section>
          );
        })}
      </div>
    </>
  );
}
