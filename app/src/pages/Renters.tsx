import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { sb, type Lease, type Renter } from '../lib/supabase';
import { must, useApp } from '../lib/store';
import { curMonth, de, eur, monthName, num, parseNum, todayISO } from '../lib/format';
import { isActive, openItems, rentAt, sollAt } from '../lib/rent';
import { ConfirmButton, Empty, Field, Modal, PageHeader, Pill, Table } from '../components/ui';

type Status = 'Vermietet' | 'Gekündigt' | 'Beendet' | 'Zukünftig' | 'Ohne Vertrag';
const statusOf = (l?: Lease): Status => {
  if (!l) return 'Ohne Vertrag';
  const t = todayISO();
  if (l.beginn > t) return 'Zukünftig';
  if (l.ende && l.ende < t) return 'Beendet';
  if (l.ende) return 'Gekündigt';
  return 'Vermietet';
};
const tone = (s: Status) => (s === 'Vermietet' ? 'ok' : s === 'Gekündigt' || s === 'Zukünftig' ? 'wa' : 'mu') as 'ok' | 'wa' | 'mu';

export function useUnitLabel() {
  const { data } = useApp();
  return (unitId: string) => {
    const u = data.units.find((x) => x.id === unitId);
    const p = u && data.properties.find((x) => x.id === u.property_id);
    return (p ? p.name + ' · ' : '') + (u?.name || '–');
  };
}

function RenterLeaseForm({ renter, lease, newLease, onClose }: { renter?: Renter; lease?: Lease; newLease?: boolean; onClose: () => void }) {
  const { org, data, reload, toast } = useApp();
  const unitLabel = useUnitLabel();
  const [f, setF] = useState({
    name: renter?.name || '', email: renter?.email || '', telefon: renter?.telefon || '', anschrift: renter?.anschrift || '', notiz: renter?.notiz || '',
    withLease: !renter || !!lease || !!newLease, unit_id: lease?.unit_id || '', beginn: lease?.beginn || todayISO(), ende: lease?.ende || '', vertrag_datum: lease?.vertrag_datum || '',
    kaltmiete: lease ? num(lease.kaltmiete) : '', nebenkosten: lease ? num(lease.nebenkosten) : '', kaution: lease ? num(lease.kaution) : '', vertragsart: lease?.vertragsart || 'Standard', personen: String(lease?.personen ?? 1),
  });
  const [busy, setBusy] = useState(false);
  const set = (k: string, v: any) => setF((o) => ({ ...o, [k]: v }));
  const cur = curMonth();
  const units = data.units.filter((u) => !data.properties.find((p) => p.id === u.property_id)?.archived)
    .map((u) => ({ u, busy: data.leases.some((l) => l.unit_id === u.id && l.id !== lease?.id && isActive(l, cur)) }))
    .sort((a, b) => unitLabel(a.u.id).localeCompare(unitLabel(b.u.id), 'de', { numeric: true }));
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!org || !f.name.trim()) return;
    if (f.withLease && !f.unit_id) { toast('Bitte eine Einheit wählen.', 'err'); return; }
    if (f.withLease && f.ende && f.ende < f.beginn) { toast('Das Mietende liegt vor dem Mietbeginn.', 'err'); return; }
    setBusy(true);
    try {
      const rrow = { name: f.name.trim(), email: f.email.trim().toLowerCase(), telefon: f.telefon.trim(), anschrift: f.anschrift.trim(), notiz: f.notiz };
      let rid = renter?.id;
      if (rid) must(await sb.from('renters').update(rrow).eq('id', rid));
      else rid = (must(await sb.from('renters').insert({ ...rrow, org_id: org.id }).select('id').single()) as any).id;
      if (f.withLease) {
        const lrow = { unit_id: f.unit_id, renter_id: rid, beginn: f.beginn, ende: f.ende || null, vertrag_datum: f.vertrag_datum || null,
          kaltmiete: parseNum(f.kaltmiete) || 0, nebenkosten: parseNum(f.nebenkosten) || 0, kaution: parseNum(f.kaution) || 0, vertragsart: f.vertragsart, personen: Math.max(0, Math.round(parseNum(f.personen) ?? 1)) };
        if (lease) must(await sb.from('leases').update(lrow).eq('id', lease.id));
        else must(await sb.from('leases').insert({ ...lrow, org_id: org.id }));
      }
      await reload(); toast(renter ? 'Gespeichert' : 'Mieter angelegt'); onClose();
    } catch (err: any) { toast('Speichern fehlgeschlagen: ' + err.message, 'err'); setBusy(false); }
  };
  return (
    <Modal title={renter ? 'Mieter und Vertrag bearbeiten' : 'Neuer Mieter mit Mietvertrag'} onClose={onClose} wide>
      <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
        <div className="text-sm font-semibold sm:col-span-2">Mieter</div>
        <Field label="Name" className="sm:col-span-2"><input className="inp" value={f.name} onChange={(e) => set('name', e.target.value)} required /></Field>
        <Field label="E-Mail (schaltet später das Mieterportal frei)"><input className="inp" type="email" value={f.email} onChange={(e) => set('email', e.target.value)} /></Field>
        <Field label="Telefon"><input className="inp" value={f.telefon} onChange={(e) => set('telefon', e.target.value)} /></Field>
        <Field label="Anschrift (falls abweichend)" className="sm:col-span-2"><input className="inp" value={f.anschrift} onChange={(e) => set('anschrift', e.target.value)} /></Field>
        {!lease && renter && <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={f.withLease} onChange={(e) => set('withLease', e.target.checked)} />Neuen Mietvertrag anlegen</label>}
        {f.withLease && <>
          <div className="mt-2 text-sm font-semibold sm:col-span-2">Mietvertrag</div>
          <Field label="Einheit" className="sm:col-span-2">
            <select className="inp" value={f.unit_id} onChange={(e) => set('unit_id', e.target.value)} required>
              <option value="">– Einheit wählen –</option>
              {units.map(({ u, busy }) => <option key={u.id} value={u.id}>{unitLabel(u.id)}{busy ? ' (derzeit vermietet)' : ''}</option>)}
            </select>
          </Field>
          <Field label="Mietbeginn"><input className="inp" type="date" value={f.beginn} onChange={(e) => set('beginn', e.target.value)} required /></Field>
          <Field label="Mietende (bei Kündigung oder Befristung)"><input className="inp" type="date" value={f.ende} onChange={(e) => set('ende', e.target.value)} /></Field>
          <Field label="Kaltmiete € (Ausgangsmiete)"><input className="inp" inputMode="decimal" value={f.kaltmiete} onChange={(e) => set('kaltmiete', e.target.value)} required /></Field>
          <Field label="Nebenkostenvorauszahlung €"><input className="inp" inputMode="decimal" value={f.nebenkosten} onChange={(e) => set('nebenkosten', e.target.value)} /></Field>
          <Field label="Kaution €"><input className="inp" inputMode="decimal" value={f.kaution} onChange={(e) => set('kaution', e.target.value)} /></Field>
          <Field label="Vertragsart"><select className="inp" value={f.vertragsart} onChange={(e) => set('vertragsart', e.target.value)}><option>Standard</option><option>Staffelmiete</option><option>Indexmiete</option></select></Field>
          <Field label="Mietvertrag vom"><input className="inp" type="date" value={f.vertrag_datum} onChange={(e) => set('vertrag_datum', e.target.value)} /></Field>
          <Field label="Personen im Haushalt (für Nebenkosten)"><input className="inp" inputMode="numeric" value={f.personen} onChange={(e) => set('personen', e.target.value)} /></Field>
          <div className="self-end text-sm text-mu">Warmmiete: <b className="num text-tx">{eur((parseNum(f.kaltmiete) || 0) + (parseNum(f.nebenkosten) || 0))}</b></div>
        </>}
        <Field label="Notiz" className="sm:col-span-2"><textarea className="inp" rows={2} value={f.notiz} onChange={(e) => set('notiz', e.target.value)} /></Field>
        <div className="flex gap-2 sm:col-span-2"><button className="btn-p" disabled={busy}>{busy ? 'Speichert …' : 'Speichern'}</button><button type="button" className="btn" onClick={onClose}>Abbrechen</button></div>
      </form>
    </Modal>
  );
}

function RenterDetail({ r, onClose }: { r: Renter; onClose: () => void }) {
  const { org, data, reload, toast } = useApp();
  const unitLabel = useUnitLabel();
  const [edit, setEdit] = useState<Lease | 'neu' | 'mieter' | null>(null);
  const [kuend, setKuend] = useState<{ l: Lease; d: string } | null>(null);
  const [erh, setErh] = useState<{ l: Lease; ab: string; v: string } | null>(null);
  const leases = data.leases.filter((l) => l.renter_id === r.id).sort((a, b) => b.beginn.localeCompare(a.beginn));
  const cur = curMonth();
  const run = async (fn: () => Promise<void>, ok: string) => { try { await fn(); await reload(); toast(ok); } catch (e: any) { toast(e.message, 'err'); } };
  return (
    <Modal title={r.name} onClose={onClose} wide>
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-mu">
        {r.email && <span className="select-all">{r.email}</span>}{r.telefon && <span className="select-all">{r.telefon}</span>}{r.anschrift && <span>{r.anschrift}</span>}
        <button className="btn btn-s" onClick={() => setEdit('mieter')}>Kontaktdaten bearbeiten</button>
        <button className="btn btn-s" onClick={() => run(async () => { must(await sb.from('renters').update({ archived: !r.archived }).eq('id', r.id)); }, r.archived ? 'Mieter wiederhergestellt' : 'Mieter archiviert')}>{r.archived ? 'Wiederherstellen' : 'Archivieren'}</button>
      </div>
      {leases.length === 0 && <p className="mb-3 text-sm text-mu">Kein Mietvertrag.</p>}
      <div className="flex flex-col gap-3">
        {leases.map((l) => {
          const st = statusOf(l), offen = openItems(l, data.payments, data.changes), ch = data.changes.filter((c) => c.lease_id === l.id).sort((a, b) => b.ab.localeCompare(a.ab));
          const pays = data.payments.filter((p) => p.lease_id === l.id).sort((a, b) => b.monat.localeCompare(a.monat) || b.datum.localeCompare(a.datum));
          return (
            <div key={l.id} className="rounded-xl border border-bd p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div><div className="font-semibold">{unitLabel(l.unit_id)}</div><div className="text-sm text-mu">{de(l.beginn)} bis {l.ende ? de(l.ende) : 'unbefristet'} · {l.vertragsart}{l.vertrag_datum ? ' · Vertrag vom ' + de(l.vertrag_datum) : ''}</div></div>
                <Pill tone={tone(st)}>{st}</Pill>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                <div><div className="text-xs text-mu">Kaltmiete aktuell</div><div className="num font-semibold">{eur(rentAt(l, cur, data.changes))}</div></div>
                <div><div className="text-xs text-mu">Nebenkosten</div><div className="num font-semibold">{eur(l.nebenkosten)}</div></div>
                <div><div className="text-xs text-mu">Warmmiete</div><div className="num font-semibold">{eur(sollAt(l, cur, data.changes))}</div></div>
                <div><div className="text-xs text-mu">Kaution</div><div className="num font-semibold">{eur(l.kaution)}</div></div>
              </div>
              {offen.length > 0 && <div className="mt-3 text-sm text-ac">Offen: {eur(offen.reduce((a, x) => a + x.offen, 0))} ({offen.map((x) => monthName(x.mo)).join(', ')})</div>}
              <div className="mt-3 flex flex-wrap gap-2">
                <button className="btn btn-s" onClick={() => setEdit(l)}>Vertrag bearbeiten</button>
                {!l.ende && <button className="btn btn-s" onClick={() => setKuend({ l, d: todayISO() })}>Kündigung eintragen</button>}
                <button className="btn btn-s" onClick={() => setErh({ l, ab: todayISO(), v: num(rentAt(l, cur, data.changes)) })}>Mietanpassung eintragen</button>
                {pays.length === 0 && <ConfirmButton className="btn btn-s btn-d" onConfirm={() => run(async () => { must(await sb.from('leases').delete().eq('id', l.id)); }, 'Vertrag gelöscht')}>Vertrag löschen</ConfirmButton>}
              </div>
              {kuend?.l.id === l.id && (
                <div className="mt-3 flex flex-wrap items-end gap-2 rounded-xl bg-rl/60 p-3">
                  <Field label="Mietende"><input className="inp" type="date" value={kuend.d} onChange={(e) => setKuend({ ...kuend, d: e.target.value })} /></Field>
                  <button className="btn-p btn-s" onClick={() => run(async () => { if (kuend.d < l.beginn) throw new Error('Das Mietende liegt vor dem Mietbeginn.'); must(await sb.from('leases').update({ ende: kuend.d }).eq('id', l.id)); setKuend(null); }, 'Kündigung eingetragen')}>Speichern</button>
                  <button className="btn btn-s" onClick={() => setKuend(null)}>Abbrechen</button>
                </div>
              )}
              {erh?.l.id === l.id && (
                <div className="mt-3 flex flex-wrap items-end gap-2 rounded-xl bg-rl/60 p-3">
                  <Field label="Neue Kaltmiete €"><input className="inp" inputMode="decimal" value={erh.v} onChange={(e) => setErh({ ...erh, v: e.target.value })} /></Field>
                  <Field label="Gültig ab"><input className="inp" type="date" value={erh.ab} onChange={(e) => setErh({ ...erh, ab: e.target.value })} /></Field>
                  <button className="btn-p btn-s" onClick={() => run(async () => { const v = parseNum(erh.v); if (!v || v <= 0) throw new Error('Bitte eine gültige Kaltmiete eingeben.'); must(await sb.from('rent_changes').insert({ org_id: org!.id, lease_id: l.id, ab: erh.ab, kaltmiete: v })); setErh(null); }, 'Mietanpassung eingetragen')}>Speichern</button>
                  <button className="btn btn-s" onClick={() => setErh(null)}>Abbrechen</button>
                </div>
              )}
              {ch.length > 0 && <div className="mt-3 text-xs text-mu">Mietanpassungen: {ch.map((c) => <span key={c.id} className="mr-3 inline-flex items-center gap-1">{eur(c.kaltmiete)} ab {de(c.ab)}<button className="text-ac hover:underline" onClick={() => run(async () => { must(await sb.from('rent_changes').delete().eq('id', c.id)); }, 'Mietanpassung entfernt')} aria-label="Mietanpassung entfernen">✕</button></span>)}</div>}
              {pays.length > 0 && (
                <details className="mt-3"><summary className="cursor-pointer text-sm text-mu">Zahlungshistorie ({pays.length})</summary>
                  <div className="mt-2 max-h-56 overflow-auto"><table className="tbl"><tbody>{pays.map((p) => <tr key={p.id}><td>{monthName(p.monat)}</td><td>{de(p.datum)}</td><td className="text-mu">{p.quelle}</td><td className="num text-right">{eur(p.betrag)}</td></tr>)}</tbody></table></div>
                </details>
              )}
            </div>
          );
        })}
      </div>
      <div className="mt-4"><button className="btn btn-s" onClick={() => setEdit('neu')}><Plus size={14} />Weiteren Mietvertrag</button></div>
      {edit && <RenterLeaseForm renter={r} lease={edit !== 'neu' && edit !== 'mieter' ? edit : undefined} newLease={edit === 'neu'} onClose={() => setEdit(null)} />}
    </Modal>
  );
}

export function Renters() {
  const { data } = useApp();
  const unitLabel = useUnitLabel();
  const [sp, setSp] = useSearchParams();
  const [q, setQ] = useState('');
  const [st, setSt] = useState<'' | Status>('');
  const [arch, setArch] = useState(false);
  const [neu, setNeu] = useState(false);
  const [sel, setSel] = useState<string | null>(sp.get('id'));
  useEffect(() => { const id = sp.get('id'); if (id) { setSel(id); sp.delete('id'); setSp(sp, { replace: true }); } }, [sp, setSp]);
  const cur = curMonth();

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return data.renters.filter((r) => r.archived === arch).map((r) => {
      const ls = data.leases.filter((l) => l.renter_id === r.id).sort((a, b) => b.beginn.localeCompare(a.beginn));
      const l = ls.find((x) => isActive(x, cur)) || ls[0];
      return { r, l, status: statusOf(l), offen: ls.reduce((a, x) => a + openItems(x, data.payments, data.changes).reduce((b, y) => b + y.offen, 0), 0) };
    }).filter((x) => (!st || x.status === st) && (!s || (x.r.name + ' ' + x.r.email + ' ' + x.r.telefon + ' ' + (x.l ? unitLabel(x.l.unit_id) : '')).toLowerCase().includes(s)))
      .sort((a, b) => a.r.name.localeCompare(b.r.name));
  }, [data, q, st, arch, cur, unitLabel]);
  const selected = data.renters.find((r) => r.id === sel);

  return (
    <>
      <PageHeader title="Mieter und Verträge" sub={`${data.leases.filter((l) => statusOf(l) === 'Vermietet' || statusOf(l) === 'Gekündigt').length} laufende Mietverhältnisse`} actions={<button className="btn-p" onClick={() => setNeu(true)} disabled={!data.units.length} title={data.units.length ? '' : 'Lege zuerst ein Objekt mit Einheiten an'}><Plus size={16} />Mieter anlegen</button>} />
      <div className="mb-4 flex flex-wrap gap-2">
        <input className="inp max-w-xs" placeholder="Suchen (Name, E-Mail, Einheit)" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Mieter durchsuchen" />
        <select className="inp w-auto" value={st} onChange={(e) => setSt(e.target.value as any)} aria-label="Status"><option value="">Alle Status</option>{(['Vermietet', 'Gekündigt', 'Zukünftig', 'Beendet', 'Ohne Vertrag'] as Status[]).map((s) => <option key={s}>{s}</option>)}</select>
        <label className="flex items-center gap-2 text-sm text-mu"><input type="checkbox" checked={arch} onChange={(e) => setArch(e.target.checked)} />Archiv</label>
      </div>
      {!data.units.length ? <Empty title="Noch keine Einheiten" text="Mietverträge gehören immer zu einer Einheit. Lege zuerst unter „Objekte“ ein Objekt mit Einheiten an." /> : rows.length === 0 ? <Empty title="Keine Mieter gefunden" text={q || st ? 'Passe Suche oder Filter an.' : 'Lege deinen ersten Mieter mit Mietvertrag an.'} /> : (
        <Table>
          <thead><tr><th>Mieter</th><th>Einheit</th><th>Status</th><th>Mietzeit</th><th className="text-right">Warmmiete</th><th className="text-right">Offen</th></tr></thead>
          <tbody>{rows.map(({ r, l, status, offen }) => (
            <tr key={r.id} className="cursor-pointer hover:bg-rl/40" onClick={() => setSel(r.id)}>
              <td><div className="font-medium">{r.name}</div><div className="text-xs text-mu">{r.email || r.telefon}</div></td>
              <td>{l ? unitLabel(l.unit_id) : '–'}</td>
              <td><Pill tone={tone(status)}>{status}</Pill>{l && l.vertragsart !== 'Standard' && <span className="ml-1"><Pill>{l.vertragsart}</Pill></span>}</td>
              <td className="whitespace-nowrap text-sm">{l ? `${de(l.beginn)} – ${l.ende ? de(l.ende) : 'offen'}` : ''}</td>
              <td className="num text-right">{l ? eur(sollAt(l, cur, data.changes)) : '–'}</td>
              <td className={`num text-right ${offen > 0.005 ? 'font-semibold text-ac' : 'text-mu'}`}>{offen > 0.005 ? eur(offen) : '–'}</td>
            </tr>
          ))}</tbody>
        </Table>
      )}
      {neu && <RenterLeaseForm onClose={() => setNeu(false)} />}
      {selected && <RenterDetail r={selected} onClose={() => setSel(null)} />}
    </>
  );
}
