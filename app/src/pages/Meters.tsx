import { useMemo, useState } from 'react';
import { Gauge, Plus } from 'lucide-react';
import { sb, type Meter } from '../lib/supabase';
import { must, useApp } from '../lib/store';
import { daysBetween, de, num, parseNum, todayISO } from '../lib/format';
import { ConfirmButton, Empty, Field, Modal, PageHeader, Pill } from '../components/ui';

const ARTEN: [string, string][] = [['Strom', 'kWh'], ['Wasser', 'm³'], ['Warmwasser', 'm³'], ['Gas', 'm³'], ['Heizung', 'kWh'], ['Sonstige', '']];

function MeterForm({ m, onClose, replace }: { m?: Meter; replace?: Meter; onClose: () => void }) {
  const { org, data, reload, toast } = useApp();
  const base = replace || m;
  const [f, setF] = useState({ property_id: base?.property_id || data.properties.find((p) => !p.archived)?.id || '', unit_id: base?.unit_id || '', art: base?.art || 'Strom', nummer: replace ? '' : m?.nummer || '', masseinheit: base?.masseinheit || 'kWh', notiz: replace ? '' : m?.notiz || '', datum: todayISO(), altStand: '', start: '' });
  const set = (k: string, v: string) => setF((o) => ({ ...o, [k]: v }));
  const units = data.units.filter((u) => u.property_id === f.property_id);
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); if (!org || !f.property_id) return;
    const row = { property_id: f.property_id, unit_id: f.unit_id || null, art: f.art, nummer: f.nummer.trim(), masseinheit: f.masseinheit.trim(), notiz: f.notiz };
    try {
      if (m && !replace) { must(await sb.from('meters').update(row).eq('id', m.id)); }
      else {
        if (replace) {
          const alt = parseNum(f.altStand);
          if (alt != null) must(await sb.from('meter_readings').insert({ org_id: org.id, meter_id: replace.id, datum: f.datum, stand: alt, notiz: 'Endstand bei Zählerwechsel' }));
          must(await sb.from('meters').update({ aktiv: false, ersetzt_am: f.datum }).eq('id', replace.id));
        }
        const nm = must(await sb.from('meters').insert({ ...row, org_id: org.id }).select('id').single()) as any;
        const st = parseNum(f.start);
        if (st != null) must(await sb.from('meter_readings').insert({ org_id: org.id, meter_id: nm.id, datum: f.datum, stand: st, notiz: replace ? 'Anfangsstand nach Zählerwechsel' : 'Anfangsstand' }));
      }
      await reload(); toast(replace ? 'Zählerwechsel dokumentiert' : m ? 'Zähler gespeichert' : 'Zähler angelegt'); onClose();
    } catch (err: any) { toast('Speichern fehlgeschlagen: ' + err.message, 'err'); }
  };
  const del = async () => { try { must(await sb.from('meters').delete().eq('id', m!.id)); await reload(); toast('Zähler gelöscht'); onClose(); } catch (err: any) { toast(err.message, 'err'); } };
  return (
    <Modal title={replace ? `Zählerwechsel: ${replace.art} ${replace.nummer}` : m ? 'Zähler bearbeiten' : 'Neuer Zähler'} onClose={onClose}>
      <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
        {!replace && <>
          <Field label="Objekt"><select className="inp" value={f.property_id} onChange={(e) => { set('property_id', e.target.value); set('unit_id', ''); }} required>{data.properties.filter((p) => !p.archived).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
          <Field label="Einheit (leer = Hauszähler)"><select className="inp" value={f.unit_id} onChange={(e) => set('unit_id', e.target.value)}><option value="">Hauszähler / Allgemein</option>{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></Field>
          <Field label="Art"><select className="inp" value={f.art} onChange={(e) => { set('art', e.target.value); const d = ARTEN.find((a) => a[0] === e.target.value); if (d && d[1]) set('masseinheit', d[1]); }}>{ARTEN.map(([a]) => <option key={a}>{a}</option>)}</select></Field>
          <Field label="Maßeinheit"><input className="inp" value={f.masseinheit} onChange={(e) => set('masseinheit', e.target.value)} /></Field>
        </>}
        {replace && <>
          <Field label="Datum des Wechsels"><input className="inp" type="date" value={f.datum} onChange={(e) => set('datum', e.target.value)} required /></Field>
          <Field label={`Endstand alter Zähler (${replace.masseinheit})`}><input className="inp" inputMode="decimal" value={f.altStand} onChange={(e) => set('altStand', e.target.value)} /></Field>
        </>}
        <Field label={replace ? 'Nummer neuer Zähler' : 'Zählernummer'}><input className="inp" value={f.nummer} onChange={(e) => set('nummer', e.target.value)} required /></Field>
        {(!m || replace) && <Field label={replace ? `Anfangsstand neuer Zähler (${f.masseinheit})` : 'Anfangsstand (optional)'}><input className="inp" inputMode="decimal" value={f.start} onChange={(e) => set('start', e.target.value)} /></Field>}
        {!m && !replace && <Field label="Datum Anfangsstand"><input className="inp" type="date" value={f.datum} onChange={(e) => set('datum', e.target.value)} /></Field>}
        <Field label="Notiz" className="sm:col-span-2"><input className="inp" value={f.notiz} onChange={(e) => set('notiz', e.target.value)} placeholder="z. B. Keller, Hauptverteilung" /></Field>
        <div className="flex flex-wrap gap-2 sm:col-span-2"><button className="btn-p">Speichern</button><button type="button" className="btn" onClick={onClose}>Abbrechen</button>{m && !replace && <ConfirmButton onConfirm={del} />}</div>
      </form>
    </Modal>
  );
}

function ReadingForm({ m, onClose }: { m: Meter; onClose: () => void }) {
  const { org, data, reload, toast } = useApp();
  const last = data.readings.filter((r) => r.meter_id === m.id).sort((a, b) => b.datum.localeCompare(a.datum))[0];
  const [datum, setDatum] = useState(todayISO()); const [stand, setStand] = useState(''); const [notiz, setNotiz] = useState('');
  const v = parseNum(stand), lower = v != null && last && datum >= last.datum && v < last.stand;
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); if (v == null) return;
    try { must(await sb.from('meter_readings').insert({ org_id: org!.id, meter_id: m.id, datum, stand: v, notiz })); await reload(); toast('Zählerstand erfasst'); onClose(); }
    catch (err: any) { toast(err.message, 'err'); }
  };
  return (
    <Modal title={`Ablesung: ${m.art} ${m.nummer}`} onClose={onClose}>
      <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
        {last && <div className="text-sm text-mu sm:col-span-2">Letzter Stand: {num(last.stand, 3)} {m.masseinheit} am {de(last.datum)}</div>}
        <Field label="Datum"><input className="inp" type="date" value={datum} onChange={(e) => setDatum(e.target.value)} required /></Field>
        <Field label={`Zählerstand (${m.masseinheit})`}><input className="inp" inputMode="decimal" value={stand} onChange={(e) => setStand(e.target.value)} required /></Field>
        <Field label="Notiz" className="sm:col-span-2"><input className="inp" value={notiz} onChange={(e) => setNotiz(e.target.value)} placeholder="z. B. Mieterwechsel, Jahresablesung" /></Field>
        {lower && <p className="text-sm text-wa sm:col-span-2">Der Stand ist kleiner als der letzte. Wurde der Zähler getauscht? Dann nutze „Zählerwechsel“.</p>}
        <div className="flex gap-2 sm:col-span-2"><button className="btn-p">Speichern</button><button type="button" className="btn" onClick={onClose}>Abbrechen</button></div>
      </form>
    </Modal>
  );
}

export function Meters() {
  const { data, reload, toast } = useApp();
  const [pf, setPf] = useState('');
  const [showOld, setShowOld] = useState(false);
  const [edit, setEdit] = useState<Meter | 'neu' | null>(null);
  const [repl, setRepl] = useState<Meter | null>(null);
  const [read, setRead] = useState<Meter | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const today = todayISO();
  const list = useMemo(() => data.meters.filter((m) => (showOld || m.aktiv) && (!pf || m.property_id === pf)).map((m) => {
    const rs = data.readings.filter((r) => r.meter_id === m.id).sort((a, b) => a.datum.localeCompare(b.datum));
    const last = rs[rs.length - 1], prev = rs[rs.length - 2];
    const unit = data.units.find((u) => u.id === m.unit_id), prop = data.properties.find((p) => p.id === m.property_id);
    return { m, rs, last, prev, label: `${prop?.name || ''} · ${unit ? unit.name : 'Hauszähler'}`, alt: !last || daysBetween(last.datum, today) > 365 };
  }).sort((a, b) => a.label.localeCompare(b.label, 'de', { numeric: true }) || a.m.art.localeCompare(b.m.art)), [data, pf, showOld, today]);
  const delReading = async (id: string) => { try { must(await sb.from('meter_readings').delete().eq('id', id)); await reload(); toast('Ablesung gelöscht'); } catch (e: any) { toast(e.message, 'err'); } };

  return (
    <>
      <PageHeader title="Zähler" sub={`${data.meters.filter((m) => m.aktiv).length} aktive Zähler · ${list.filter((x) => x.m.aktiv && x.alt).length} ohne Ablesung in den letzten 12 Monaten`}
        actions={<button className="btn-p" onClick={() => setEdit('neu')} disabled={!data.properties.length}><Plus size={16} />Zähler anlegen</button>} />
      <div className="mb-4 flex flex-wrap gap-2">
        <select className="inp w-auto" value={pf} onChange={(e) => setPf(e.target.value)} aria-label="Objekt"><option value="">Alle Objekte</option>{data.properties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        <label className="flex items-center gap-2 text-sm text-mu"><input type="checkbox" checked={showOld} onChange={(e) => setShowOld(e.target.checked)} />Ausgetauschte Zähler anzeigen</label>
      </div>
      {list.length === 0 ? <Empty title="Noch keine Zähler" text="Lege Strom-, Wasser-, Gas- oder Heizungszähler für ein Objekt oder eine Einheit an." /> : (
        <div className="flex flex-col gap-2">
          {list.map(({ m, rs, last, prev, label, alt }) => (
            <div key={m.id} className="card p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-rl text-ac"><Gauge size={18} /></div>
                  <div className="min-w-0"><div className="font-semibold">{m.art} · {m.nummer}{!m.aktiv && <span className="ml-2"><Pill>ausgetauscht {de(m.ersetzt_am)}</Pill></span>}</div><div className="text-sm text-mu">{label}{m.notiz ? ' · ' + m.notiz : ''}</div></div>
                </div>
                <div className="text-right text-sm">
                  {last ? <><div className="num font-semibold">{num(last.stand, 3)} {m.masseinheit}</div><div className="text-xs text-mu">am {de(last.datum)}</div></> : <span className="text-mu">noch keine Ablesung</span>}
                  {prev && last && <div className="num text-xs text-mu">Verbrauch seit {de(prev.datum)}: <b className="text-tx">{num(last.stand - prev.stand, 3)} {m.masseinheit}</b>{daysBetween(prev.datum, last.datum) > 0 && <> ({num(((last.stand - prev.stand) / daysBetween(prev.datum, last.datum)) * 365, 0)} pro Jahr)</>}</div>}
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {m.aktiv && <button className="btn-p btn-s" onClick={() => setRead(m)}>Ablesung erfassen</button>}
                {m.aktiv && <button className="btn btn-s" onClick={() => setRepl(m)}>Zählerwechsel</button>}
                <button className="btn btn-s" onClick={() => setEdit(m)}>Bearbeiten</button>
                {rs.length > 0 && <button className="btn btn-s" onClick={() => setOpen(open === m.id ? null : m.id)}>Verlauf ({rs.length})</button>}
                {m.aktiv && alt && <Pill tone="wa">Ablesung fällig</Pill>}
              </div>
              {open === m.id && (
                <table className="tbl mt-3"><thead><tr><th>Datum</th><th className="text-right">Stand</th><th className="text-right">Verbrauch</th><th>Notiz</th><th /></tr></thead>
                  <tbody>{[...rs].reverse().map((r, i, arr) => { const p = arr[i + 1]; return <tr key={r.id}><td>{de(r.datum)}</td><td className="num text-right">{num(r.stand, 3)}</td><td className="num text-right">{p ? num(r.stand - p.stand, 3) : '–'}</td><td className="text-sm text-mu">{r.notiz}</td><td className="text-right"><ConfirmButton className="btn btn-s btn-d" onConfirm={() => delReading(r.id)}>✕</ConfirmButton></td></tr>; })}</tbody>
                </table>
              )}
            </div>
          ))}
        </div>
      )}
      {edit && <MeterForm m={edit === 'neu' ? undefined : edit} onClose={() => setEdit(null)} />}
      {repl && <MeterForm replace={repl} onClose={() => setRepl(null)} />}
      {read && <ReadingForm m={read} onClose={() => setRead(null)} />}
    </>
  );
}
