import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { sb, type Lease } from '../lib/supabase';
import { must, useApp } from '../lib/store';
import { curMonth, de, eur, monthName, num, parseNum, todayISO } from '../lib/format';
import { DUE_DAY, dueDate, isActive, monthStatus, openItems, type MonthStatus } from '../lib/rent';
import { Empty, Field, Modal, PageHeader, Pill, Stat, Table } from '../components/ui';
import { useUnitLabel } from './Renters';

const TONE: Record<MonthStatus, 'ok' | 'wa' | 'ac' | 'mu'> = { bezahlt: 'ok', teilweise: 'wa', offen: 'wa', 'überfällig': 'ac', 'nicht fällig': 'mu' };

function PayForm({ l, mo, rest, onClose }: { l: Lease; mo: string; rest: number; onClose: () => void }) {
  const { org, reload, toast, data } = useApp();
  const [betrag, setBetrag] = useState(num(rest));
  const [datum, setDatum] = useState(todayISO());
  const [busy, setBusy] = useState(false);
  const renter = data.renters.find((r) => r.id === l.renter_id)?.name;
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const b = parseNum(betrag);
    if (!b || b <= 0) { toast('Bitte einen Betrag größer 0 eingeben.', 'err'); return; }
    setBusy(true);
    try { must(await sb.from('payments').insert({ org_id: org!.id, lease_id: l.id, monat: mo, betrag: b, datum, quelle: 'manuell' })); await reload(); toast('Zahlung erfasst'); onClose(); }
    catch (err: any) { toast('Speichern fehlgeschlagen: ' + err.message, 'err'); setBusy(false); }
  };
  return (
    <Modal title={`Zahlung erfassen: ${renter}`} onClose={onClose}>
      <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
        <div className="text-sm text-mu sm:col-span-2">für {monthName(mo)} · noch offen {eur(rest)}</div>
        <Field label="Betrag €"><input className="inp" inputMode="decimal" value={betrag} onChange={(e) => setBetrag(e.target.value)} /></Field>
        <Field label="Eingang am"><input className="inp" type="date" value={datum} onChange={(e) => setDatum(e.target.value)} /></Field>
        <div className="flex gap-2 sm:col-span-2"><button className="btn-p" disabled={busy}>Speichern</button><button type="button" className="btn" onClick={onClose}>Abbrechen</button></div>
      </form>
    </Modal>
  );
}

export function Tracker() {
  const { data, org, reload, toast } = useApp();
  const unitLabel = useUnitLabel();
  const [mo, setMo] = useState(curMonth());
  const [pf, setPf] = useState('');
  const [sf, setSf] = useState<'' | MonthStatus>('');
  const [q, setQ] = useState('');
  const [pay, setPay] = useState<{ l: Lease; rest: number } | null>(null);
  const [busyId, setBusyId] = useState('');

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return data.leases.filter((l) => isActive(l, mo)).map((l) => {
      const u = data.units.find((x) => x.id === l.unit_id);
      const r = data.renters.find((x) => x.id === l.renter_id);
      return { l, u, r, ...monthStatus(l, mo, data.payments, data.changes) };
    }).filter((x) => (!pf || x.u?.property_id === pf) && (!sf || x.status === sf) && (!s || ((x.r?.name || '') + ' ' + unitLabel(x.l.unit_id)).toLowerCase().includes(s)))
      .sort((a, b) => unitLabel(a.l.unit_id).localeCompare(unitLabel(b.l.unit_id), 'de', { numeric: true }));
  }, [data, mo, pf, sf, q, unitLabel]);

  const soll = rows.reduce((a, x) => a + x.soll, 0), ist = rows.reduce((a, x) => a + x.ist, 0);
  const rueck = data.leases.map((l) => ({ l, r: openItems(l, data.payments, data.changes) })).filter((x) => x.r.length).sort((a, b) => a.r[0].mo.localeCompare(b.r[0].mo));
  const due = dueDate(mo);

  const markPaid = async (l: Lease, rest: number) => {
    setBusyId(l.id);
    try { must(await sb.from('payments').insert({ org_id: org!.id, lease_id: l.id, monat: mo, betrag: +rest.toFixed(2), datum: todayISO(), quelle: 'manuell' })); await reload(); toast('Als bezahlt markiert'); }
    catch (e: any) { toast(e.message, 'err'); }
    setBusyId('');
  };
  const undo = async (l: Lease) => {
    const last = data.payments.filter((p) => p.lease_id === l.id && p.monat === mo).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    if (!last) return;
    setBusyId(l.id);
    try { must(await sb.from('payments').delete().eq('id', last.id)); await reload(); toast('Letzte Zahlung entfernt'); }
    catch (e: any) { toast(e.message, 'err'); }
    setBusyId('');
  };

  return (
    <>
      <PageHeader title="Miet-Tracker" sub={`Fälligkeit am ${DUE_DAY}. des Monats · ${monthName(mo)} fällig am ${de(due)}`}
        actions={<input className="inp w-auto" type="month" value={mo} onChange={(e) => setMo(e.target.value || curMonth())} aria-label="Monat" />} />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Soll" value={eur(soll)} hint={`${rows.length} Mietverträge`} />
        <Stat label="Eingegangen" value={eur(ist)} tone={ist >= soll - 0.005 ? 'ok' : undefined} />
        <Stat label="Offen" value={eur(Math.max(0, soll - ist))} tone={soll - ist > 0.005 ? 'wa' : 'ok'} />
        <Stat label="Überfällig" value={rows.filter((x) => x.status === 'überfällig').length} hint="Mieter ohne Zahlung" tone={rows.some((x) => x.status === 'überfällig') ? 'ac' : 'ok'} />
      </div>
      <div className="mb-3 flex flex-wrap gap-2">
        <input className="inp max-w-xs" placeholder="Mieter oder Einheit suchen" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Suchen" />
        <select className="inp w-auto" value={pf} onChange={(e) => setPf(e.target.value)} aria-label="Objekt"><option value="">Alle Objekte</option>{data.properties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        <select className="inp w-auto" value={sf} onChange={(e) => setSf(e.target.value as any)} aria-label="Status"><option value="">Alle Status</option>{(Object.keys(TONE) as MonthStatus[]).map((s) => <option key={s}>{s}</option>)}</select>
      </div>
      {rows.length === 0 ? <Empty title="Keine Mietverträge in diesem Monat" text="Für den gewählten Monat und Filter gibt es keine laufenden Mietverträge." /> : (
        <Table>
          <thead><tr><th>Mieter</th><th>Einheit</th><th className="text-right">Soll</th><th className="text-right">Eingang</th><th className="text-right">Offen</th><th>Status</th><th /></tr></thead>
          <tbody>{rows.map((x) => {
            const rest = Math.max(0, x.soll - x.ist);
            return (
              <tr key={x.l.id}>
                <td className="font-medium">{x.r?.name}</td>
                <td className="text-sm">{unitLabel(x.l.unit_id)}</td>
                <td className="num text-right">{eur(x.soll)}</td>
                <td className="num text-right">{eur(x.ist)}</td>
                <td className={`num text-right ${rest > 0.005 ? 'font-semibold' : 'text-mu'}`}>{rest > 0.005 ? eur(rest) : '–'}</td>
                <td><Pill tone={TONE[x.status]}>{x.status}</Pill></td>
                <td className="whitespace-nowrap text-right">
                  {rest > 0.005 && <><button className="btn-p btn-s" disabled={busyId === x.l.id} onClick={() => markPaid(x.l, rest)}>Bezahlt</button> <button className="btn btn-s" onClick={() => setPay({ l: x.l, rest })}>Teilzahlung</button></>}
                  {x.ist > 0 && <> <button className="btn btn-s" disabled={busyId === x.l.id} onClick={() => undo(x.l)} title="Letzte Zahlung dieses Monats entfernen">Rückgängig</button></>}
                </td>
              </tr>
            );
          })}</tbody>
        </Table>
      )}
      <h2 className="mb-2 mt-8 font-semibold">Alle Rückstände</h2>
      {rueck.length === 0 ? <p className="text-sm text-ok">Keine Rückstände. Alle fälligen Mieten sind eingegangen.</p> : (
        <Table>
          <thead><tr><th>Mieter</th><th>Einheit</th><th>Offene Monate</th><th className="text-right">Tage überfällig</th><th className="text-right">Summe</th></tr></thead>
          <tbody>{rueck.map(({ l, r }) => (
            <tr key={l.id}>
              <td className="font-medium">{data.renters.find((x) => x.id === l.renter_id)?.name}</td>
              <td className="text-sm">{unitLabel(l.unit_id)}</td>
              <td className="text-sm text-mu">{r.map((y) => monthName(y.mo)).join(', ')}</td>
              <td className="num text-right">{Math.max(0, Math.round((Date.parse(todayISO()) - Date.parse(dueDate(r[0].mo))) / 864e5))}</td>
              <td className="num text-right font-semibold text-ac">{eur(r.reduce((a, y) => a + y.offen, 0))}</td>
            </tr>
          ))}</tbody>
        </Table>
      )}
      <p className="mt-3 text-sm text-mu">Kontoauszüge abgleichen und Mahnungen erstellen: <Link className="font-medium text-ac hover:underline" to="/bank">Bankumsätze und Mahnwesen</Link></p>
      {pay && <PayForm l={pay.l} mo={mo} rest={pay.rest} onClose={() => setPay(null)} />}
    </>
  );
}
