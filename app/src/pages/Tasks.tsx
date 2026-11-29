import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Check, Plus, RotateCcw } from 'lucide-react';
import { sb, type Task } from '../lib/supabase';
import { must, useApp } from '../lib/store';
import { addDays, de, todayISO } from '../lib/format';
import { ConfirmButton, Empty, Field, Modal, PageHeader, Pill, Table } from '../components/ui';

const PR = { Hoch: 0, Mittel: 1, Niedrig: 2 } as const;

function TaskForm({ t, onClose }: { t?: Task; onClose: () => void }) {
  const { org, data, reload, toast } = useApp();
  const [f, setF] = useState({ titel: t?.titel || '', typ: t?.typ || 'Aufgabe', prio: t?.prio || 'Mittel', status: t?.status || 'Offen', property_id: t?.property_id || '', faellig: t?.faellig || addDays(todayISO(), 7), notiz: t?.notiz || '' });
  const set = (k: string, v: string) => setF((o) => ({ ...o, [k]: v }));
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); if (!org || !f.titel.trim()) return;
    const row = { ...f, titel: f.titel.trim(), property_id: f.property_id || null, faellig: f.faellig || null };
    try {
      if (t) must(await sb.from('tasks').update(row).eq('id', t.id)); else must(await sb.from('tasks').insert({ ...row, org_id: org.id }));
      await reload(); toast(t ? 'Vorgang gespeichert' : 'Vorgang angelegt'); onClose();
    } catch (err: any) { toast('Speichern fehlgeschlagen: ' + err.message, 'err'); }
  };
  const del = async () => { try { must(await sb.from('tasks').delete().eq('id', t!.id)); await reload(); toast('Vorgang gelöscht'); onClose(); } catch (err: any) { toast(err.message, 'err'); } };
  return (
    <Modal title={t ? 'Vorgang bearbeiten' : 'Vorgang erstellen'} onClose={onClose}>
      <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
        <Field label="Titel" className="sm:col-span-2"><input className="inp" value={f.titel} onChange={(e) => set('titel', e.target.value)} required placeholder="z. B. Heizung WE 3 prüfen" /></Field>
        <Field label="Art"><select className="inp" value={f.typ} onChange={(e) => set('typ', e.target.value)}><option>Aufgabe</option><option>Schaden</option><option>Wartung</option></select></Field>
        <Field label="Priorität"><select className="inp" value={f.prio} onChange={(e) => set('prio', e.target.value)}><option>Hoch</option><option>Mittel</option><option>Niedrig</option></select></Field>
        <Field label="Objekt"><select className="inp" value={f.property_id} onChange={(e) => set('property_id', e.target.value)}><option value="">ohne Objekt</option>{data.properties.filter((p) => !p.archived).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        <Field label="Fällig am"><input className="inp" type="date" value={f.faellig} onChange={(e) => set('faellig', e.target.value)} /></Field>
        <Field label="Status"><select className="inp" value={f.status} onChange={(e) => set('status', e.target.value)}><option>Offen</option><option>In Arbeit</option><option>Erledigt</option></select></Field>
        <Field label="Notiz" className="sm:col-span-2"><textarea className="inp" rows={4} value={f.notiz} onChange={(e) => set('notiz', e.target.value)} /></Field>
        <div className="flex gap-2 sm:col-span-2"><button className="btn-p">Speichern</button><button type="button" className="btn" onClick={onClose}>Abbrechen</button>{t && <ConfirmButton onConfirm={del} />}</div>
      </form>
    </Modal>
  );
}

export function Tasks() {
  const { data, reload, toast } = useApp();
  const [sp, setSp] = useSearchParams();
  const [edit, setEdit] = useState<Task | 'neu' | null>(null);
  const [st, setSt] = useState<'offen' | 'erledigt' | 'alle'>('offen');
  const [typ, setTyp] = useState('');
  const [pf, setPf] = useState('');
  const [q, setQ] = useState('');
  const today = todayISO();
  useEffect(() => {
    if (sp.get('neu')) { setEdit('neu'); sp.delete('neu'); setSp(sp, { replace: true }); }
    const id = sp.get('id'); if (id) { const t = data.tasks.find((x) => x.id === id); if (t) { setEdit(t); sp.delete('id'); setSp(sp, { replace: true }); } }
  }, [sp, setSp, data.tasks]);
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return data.tasks.filter((t) => (st === 'alle' || (st === 'offen' ? t.status !== 'Erledigt' : t.status === 'Erledigt')) && (!typ || t.typ === typ) && (!pf || t.property_id === pf) && (!s || (t.titel + ' ' + t.notiz).toLowerCase().includes(s)))
      .sort((a, b) => PR[a.prio] - PR[b.prio] || (a.faellig || '9').localeCompare(b.faellig || '9'));
  }, [data.tasks, st, typ, pf, q]);
  const toggle = async (t: Task) => {
    try { must(await sb.from('tasks').update({ status: t.status === 'Erledigt' ? 'Offen' : 'Erledigt' }).eq('id', t.id)); await reload(); toast(t.status === 'Erledigt' ? 'Wieder geöffnet' : 'Erledigt'); }
    catch (e: any) { toast(e.message, 'err'); }
  };
  return (
    <>
      <PageHeader title="Vorgänge" sub={`${data.tasks.filter((t) => t.status !== 'Erledigt').length} offen · ${data.tasks.filter((t) => t.status !== 'Erledigt' && t.faellig && t.faellig < today).length} überfällig`} actions={<button className="btn-p" onClick={() => setEdit('neu')}><Plus size={16} />Vorgang erstellen</button>} />
      <div className="mb-4 flex flex-wrap gap-2">
        <input className="inp max-w-xs" placeholder="Suchen" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Vorgänge durchsuchen" />
        <div className="flex rounded-xl border border-bd p-0.5">{(['offen', 'erledigt', 'alle'] as const).map((k) => <button key={k} className={`rounded-lg px-3 py-1.5 text-sm capitalize ${st === k ? 'bg-rl font-semibold text-ac' : 'text-mu'}`} onClick={() => setSt(k)}>{k}</button>)}</div>
        <select className="inp w-auto" value={typ} onChange={(e) => setTyp(e.target.value)} aria-label="Art"><option value="">Alle Arten</option><option>Aufgabe</option><option>Schaden</option><option>Wartung</option></select>
        <select className="inp w-auto" value={pf} onChange={(e) => setPf(e.target.value)} aria-label="Objekt"><option value="">Alle Objekte</option>{data.properties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
      </div>
      {rows.length === 0 ? <Empty title={st === 'offen' ? 'Keine offenen Vorgänge' : 'Keine Vorgänge gefunden'} /> : (
        <Table>
          <thead><tr><th /><th>Vorgang</th><th>Objekt</th><th>Art</th><th>Priorität</th><th>Fällig</th><th>Status</th></tr></thead>
          <tbody>{rows.map((t) => {
            const late = t.status !== 'Erledigt' && t.faellig && t.faellig < today;
            return (
              <tr key={t.id} className="cursor-pointer hover:bg-rl/40" onClick={() => setEdit(t)}>
                <td onClick={(e) => e.stopPropagation()}><button className="btn btn-s" onClick={() => toggle(t)} aria-label={t.status === 'Erledigt' ? 'Wieder öffnen' : 'Als erledigt markieren'}>{t.status === 'Erledigt' ? <RotateCcw size={14} /> : <Check size={14} />}</button></td>
                <td className={`font-medium ${t.status === 'Erledigt' ? 'text-mu line-through' : ''}`}>{t.titel}{t.notiz && <div className="max-w-md truncate text-xs font-normal text-mu">{t.notiz}</div>}</td>
                <td className="text-sm">{data.properties.find((p) => p.id === t.property_id)?.name || '–'}</td>
                <td><Pill tone={t.typ === 'Schaden' ? 'ac' : 'mu'}>{t.typ}</Pill></td>
                <td><Pill tone={t.prio === 'Hoch' ? 'ac' : t.prio === 'Mittel' ? 'wa' : 'mu'}>{t.prio}</Pill></td>
                <td className={`whitespace-nowrap ${late ? 'font-semibold text-ac' : ''}`}>{de(t.faellig)}</td>
                <td className="text-sm">{t.status}</td>
              </tr>
            );
          })}</tbody>
        </Table>
      )}
      {edit && <TaskForm t={edit === 'neu' ? undefined : edit} onClose={() => setEdit(null)} />}
    </>
  );
}
