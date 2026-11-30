import { useMemo, useState } from 'react';
import { FileText, Folder, Upload } from 'lucide-react';
import { sb, type Doc } from '../lib/supabase';
import { must, useApp } from '../lib/store';
import { de } from '../lib/format';
import { ConfirmButton, Empty, Field, Modal, PageHeader, Pill, Table } from '../components/ui';

export const KATEGORIEN = ['Mietvertrag', 'Rechnung', 'Nebenkostenabrechnung', 'Versicherung', 'Kaufvertrag', 'Schriftverkehr', 'Sonstiges'];
const size = (b: number) => (b > 1048576 ? (b / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');
const safe = (n: string) => n.normalize('NFKD').replace(/[^\w.\-]+/g, '_').slice(-120) || 'datei';

function DocForm({ d, onClose }: { d: Doc; onClose: () => void }) {
  const { data, reload, toast } = useApp();
  const ordner = [...new Set(data.docs.map((x) => x.ordner).filter(Boolean))].sort();
  const [f, setF] = useState({ name: d.name, kategorie: d.kategorie, ordner: d.ordner, property_id: d.property_id || '', renter_id: d.renter_id || '' });
  const set = (k: string, v: string) => setF((o) => ({ ...o, [k]: v }));
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    try { must(await sb.from('documents').update({ name: f.name.trim() || d.name, kategorie: f.kategorie, ordner: f.ordner.trim(), property_id: f.property_id || null, renter_id: f.renter_id || null }).eq('id', d.id)); await reload(); toast('Dokument gespeichert'); onClose(); }
    catch (err: any) { toast(err.message, 'err'); }
  };
  return (
    <Modal title="Dokument bearbeiten oder verschieben" onClose={onClose}>
      <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
        <Field label="Name" className="sm:col-span-2"><input className="inp" value={f.name} onChange={(e) => set('name', e.target.value)} /></Field>
        <Field label="Kategorie"><select className="inp" value={f.kategorie} onChange={(e) => set('kategorie', e.target.value)}>{KATEGORIEN.map((k) => <option key={k}>{k}</option>)}</select></Field>
        <Field label="Ordner"><input className="inp" list="ordner" value={f.ordner} onChange={(e) => set('ordner', e.target.value)} placeholder="z. B. 2026 / Versicherung" /></Field>
        <datalist id="ordner">{ordner.map((o) => <option key={o} value={o} />)}</datalist>
        <Field label="Objekt"><select className="inp" value={f.property_id} onChange={(e) => set('property_id', e.target.value)}><option value="">kein Objekt</option>{data.properties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        <Field label="Mieter"><select className="inp" value={f.renter_id} onChange={(e) => set('renter_id', e.target.value)}><option value="">kein Mieter</option>{data.renters.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></Field>
        <div className="flex gap-2 sm:col-span-2"><button className="btn-p">Speichern</button><button type="button" className="btn" onClick={onClose}>Abbrechen</button></div>
      </form>
    </Modal>
  );
}

export function Docs() {
  const { org, data, reload, toast, demo } = useApp();
  const [q, setQ] = useState(''); const [kat, setKat] = useState(''); const [pf, setPf] = useState(''); const [rf, setRf] = useState(''); const [of, setOf] = useState<string | null>(null);
  const [arch, setArch] = useState(false); const [edit, setEdit] = useState<Doc | null>(null); const [busy, setBusy] = useState('');
  const [up, setUp] = useState({ kategorie: 'Sonstiges', ordner: '', property_id: '', renter_id: '' });
  const ordner = [...new Set(data.docs.filter((d) => d.archived === arch).map((d) => d.ordner).filter(Boolean))].sort();
  const list = useMemo(() => data.docs.filter((d) => d.archived === arch && (!kat || d.kategorie === kat) && (!pf || d.property_id === pf) && (!rf || d.renter_id === rf) && (of === null || d.ordner === of) && (!q || d.name.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => b.created_at.localeCompare(a.created_at)), [data.docs, arch, kat, pf, rf, of, q]);

  const upload = async (files: FileList | null) => {
    if (!files?.length || !org) return;
    if (demo) { toast('Datei-Uploads sind in der Demo ausgeschaltet.', 'err'); return; }
    let n = 0;
    for (const f of Array.from(files)) {
      if (f.size > 25 * 1048576) { toast(`${f.name} ist größer als 25 MB.`, 'err'); continue; }
      setBusy(`Lade ${f.name} hoch …`);
      const path = `${org.id}/${crypto.randomUUID()}-${safe(f.name)}`;
      const r = await sb.storage.from('dokumente').upload(path, f, { contentType: f.type || 'application/octet-stream' });
      if (r.error) { toast(`${f.name}: Hochladen fehlgeschlagen (${r.error.message})`, 'err'); continue; }
      const ins = await sb.from('documents').insert({ org_id: org.id, name: f.name.slice(0, 200), path, groesse: f.size, mime: f.type, kategorie: up.kategorie, ordner: up.ordner.trim(), property_id: up.property_id || null, renter_id: up.renter_id || null });
      if (ins.error) { await sb.storage.from('dokumente').remove([path]); toast(`${f.name}: ${ins.error.message}`, 'err'); continue; }
      n++;
    }
    setBusy(''); await reload(); if (n) toast(`${n} Dokument${n > 1 ? 'e' : ''} hochgeladen`);
  };
  const open = async (d: Doc, download = false) => {
    const w = download ? null : window.open('', '_blank');
    const r = await sb.storage.from('dokumente').createSignedUrl(d.path, 120, download ? { download: d.name } : undefined);
    if (r.error || !r.data) { w?.close(); toast('Dokument konnte nicht geöffnet werden.', 'err'); return; }
    if (w) w.location.href = r.data.signedUrl; else location.href = r.data.signedUrl;
  };
  const del = async (d: Doc) => {
    const r = await sb.storage.from('dokumente').remove([d.path]);
    if (r.error) { toast('Löschen fehlgeschlagen: ' + r.error.message, 'err'); return; }
    try { must(await sb.from('documents').delete().eq('id', d.id)); await reload(); toast('Dokument gelöscht'); } catch (e: any) { toast(e.message, 'err'); }
  };
  const toggleArch = async (d: Doc) => { try { must(await sb.from('documents').update({ archived: !d.archived }).eq('id', d.id)); await reload(); toast(d.archived ? 'Wiederhergestellt' : 'Archiviert'); } catch (e: any) { toast(e.message, 'err'); } };

  return (
    <>
      <PageHeader title="Dokumente" sub={`${data.docs.filter((d) => !d.archived).length} Dokumente · nur für dein Team sichtbar`} />
      <section className="card mb-5 p-4">
        <div className="mb-3 font-semibold">Hochladen</div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Kategorie"><select className="inp" value={up.kategorie} onChange={(e) => setUp({ ...up, kategorie: e.target.value })}>{KATEGORIEN.map((k) => <option key={k}>{k}</option>)}</select></Field>
          <Field label="Ordner (optional)"><input className="inp" list="ordner-up" value={up.ordner} onChange={(e) => setUp({ ...up, ordner: e.target.value })} placeholder="z. B. Rechnungen 2026" /></Field>
          <datalist id="ordner-up">{ordner.map((o) => <option key={o} value={o} />)}</datalist>
          <Field label="Objekt"><select className="inp" value={up.property_id} onChange={(e) => setUp({ ...up, property_id: e.target.value })}><option value="">kein Objekt</option>{data.properties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
          <Field label="Mieter"><select className="inp" value={up.renter_id} onChange={(e) => setUp({ ...up, renter_id: e.target.value })}><option value="">kein Mieter</option>{data.renters.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></Field>
        </div>
        <label className="mt-3 flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-bd px-4 py-6 text-center text-sm text-mu hover:border-ac hover:text-ac"
          onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); upload(e.dataTransfer.files); }}>
          <Upload size={22} />{busy || 'Dateien hierher ziehen oder klicken (PDF, Bilder, Office, bis 25 MB)'}
          <input type="file" multiple className="sr-only" disabled={!!busy} onChange={(e) => { upload(e.target.files); e.target.value = ''; }} aria-label="Dateien hochladen" />
        </label>
      </section>

      <div className="mb-3 flex flex-wrap gap-2">
        <input className="inp max-w-xs" placeholder="Dokumente suchen" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Dokumente suchen" />
        <select className="inp w-auto" value={kat} onChange={(e) => setKat(e.target.value)} aria-label="Nach Kategorie filtern"><option value="">Alle Kategorien</option>{KATEGORIEN.map((k) => <option key={k}>{k}</option>)}</select>
        <select className="inp w-auto" value={pf} onChange={(e) => setPf(e.target.value)} aria-label="Nach Objekt filtern"><option value="">Alle Objekte</option>{data.properties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        <select className="inp w-auto" value={rf} onChange={(e) => setRf(e.target.value)} aria-label="Nach Mieter filtern"><option value="">Alle Mieter</option>{data.renters.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
        <label className="flex items-center gap-2 text-sm text-mu"><input type="checkbox" checked={arch} onChange={(e) => setArch(e.target.checked)} />Archiv</label>
      </div>
      {ordner.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-2">
          <button className={`btn btn-s ${of === null ? 'border-ac text-ac' : ''}`} onClick={() => setOf(null)}>Alle Ordner</button>
          <button className={`btn btn-s ${of === '' ? 'border-ac text-ac' : ''}`} onClick={() => setOf('')}>Ohne Ordner</button>
          {ordner.map((o) => <button key={o} className={`btn btn-s ${of === o ? 'border-ac text-ac' : ''}`} onClick={() => setOf(o)}><Folder size={13} />{o}</button>)}
        </div>
      )}
      {list.length === 0 ? <Empty title={arch ? 'Keine archivierten Dokumente' : 'Keine Dokumente'} text={q || kat || pf || rf || of !== null ? 'Passe Suche oder Filter an.' : 'Lade Mietverträge, Rechnungen oder Versicherungsunterlagen hoch.'} /> : (
        <Table>
          <thead><tr><th>Dokument</th><th>Kategorie</th><th>Objekt / Mieter</th><th>Datum</th><th /></tr></thead>
          <tbody>{list.map((d) => (
            <tr key={d.id}>
              <td><button className="flex items-center gap-2 text-left font-medium hover:text-ac" onClick={() => open(d)}><FileText size={16} className="shrink-0 text-mu" /><span className="break-all">{d.name}</span></button><div className="pl-6 text-xs text-mu">{d.ordner ? d.ordner + ' · ' : ''}{size(d.groesse)}</div></td>
              <td><Pill>{d.kategorie}</Pill></td>
              <td className="text-sm">{data.properties.find((p) => p.id === d.property_id)?.name || '–'}<div className="text-xs text-mu">{data.renters.find((r) => r.id === d.renter_id)?.name || ''}</div></td>
              <td className="whitespace-nowrap text-sm">{de(d.created_at)}</td>
              <td className="whitespace-nowrap text-right"><button className="btn btn-s" onClick={() => open(d, true)}>Herunterladen</button> <button className="btn btn-s" onClick={() => setEdit(d)}>Verschieben</button> <button className="btn btn-s" onClick={() => toggleArch(d)}>{d.archived ? 'Wiederherstellen' : 'Archivieren'}</button> <ConfirmButton className="btn btn-s btn-d" onConfirm={() => del(d)} /></td>
            </tr>
          ))}</tbody>
        </Table>
      )}
      {edit && <DocForm d={edit} onClose={() => setEdit(null)} />}
    </>
  );
}
