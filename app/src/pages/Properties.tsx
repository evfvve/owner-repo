import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Building2, Plus } from 'lucide-react';
import { sb, type Property, type Unit } from '../lib/supabase';
import { must, useApp } from '../lib/store';
import { curMonth, de, eur, num, parseNum } from '../lib/format';
import { isActive, sollAt } from '../lib/rent';
import { ConfirmButton, Empty, Field, Modal, PageHeader, Pill, Table } from '../components/ui';

export const TYPEN = ['Mehrfamilienhaus', 'Einfamilienhaus', 'Eigentumswohnung', 'Gewerbeimmobilie', 'Garage', 'Stellplatz', 'Sonstige Immobilie'];
export const LAENDER = ['Baden-Württemberg', 'Bayern', 'Berlin', 'Brandenburg', 'Bremen', 'Hamburg', 'Hessen', 'Mecklenburg-Vorpommern', 'Niedersachsen', 'Nordrhein-Westfalen', 'Rheinland-Pfalz', 'Saarland', 'Sachsen', 'Sachsen-Anhalt', 'Schleswig-Holstein', 'Thüringen'];

export function PropertyForm({ p, onClose }: { p?: Property; onClose: () => void }) {
  const { org, reload, toast } = useApp();
  const nav = useNavigate();
  const [f, setF] = useState({
    name: p?.name || '', typ: p?.typ || 'Mehrfamilienhaus', strasse: p?.strasse || '', plz: p?.plz || '', ort: p?.ort || '', bundesland: p?.bundesland || '',
    baujahr: p?.baujahr?.toString() || '', kaufpreis: p?.kaufpreis != null ? num(p.kaufpreis) : '', wert: p?.wert != null ? num(p.wert) : '',
    vergleichsmiete: p?.vergleichsmiete != null ? num(p.vergleichsmiete) : '', angespannt: p?.angespannt || false, notiz: p?.notiz || '',
  });
  const [busy, setBusy] = useState(false);
  const set = (k: string, v: any) => setF((o) => ({ ...o, [k]: v }));
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!org || !f.name.trim()) return;
    setBusy(true);
    const row = { name: f.name.trim(), typ: f.typ, strasse: f.strasse.trim(), plz: f.plz.trim(), ort: f.ort.trim(), bundesland: f.bundesland,
      baujahr: parseNum(f.baujahr) ? Math.round(parseNum(f.baujahr)!) : null, kaufpreis: parseNum(f.kaufpreis), wert: parseNum(f.wert),
      vergleichsmiete: parseNum(f.vergleichsmiete), angespannt: f.angespannt, notiz: f.notiz };
    try {
      if (p) must(await sb.from('properties').update(row).eq('id', p.id));
      else { const r = must(await sb.from('properties').insert({ ...row, org_id: org.id }).select('id').single()); await reload(); toast('Objekt angelegt'); onClose(); nav('/objekte/' + (r as any).id); return; }
      await reload(); toast('Objekt gespeichert'); onClose();
    } catch (err: any) { toast('Speichern fehlgeschlagen: ' + err.message, 'err'); }
    setBusy(false);
  };
  return (
    <Modal title={p ? 'Objekt bearbeiten' : 'Neues Objekt'} onClose={onClose} wide>
      <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
        <Field label="Bezeichnung" className="sm:col-span-2"><input className="inp" value={f.name} onChange={(e) => set('name', e.target.value)} required placeholder="z. B. Lange Straße 11" /></Field>
        <Field label="Objektart"><select className="inp" value={f.typ} onChange={(e) => set('typ', e.target.value)}>{TYPEN.map((t) => <option key={t}>{t}</option>)}</select></Field>
        <Field label="Baujahr"><input className="inp" inputMode="numeric" value={f.baujahr} onChange={(e) => set('baujahr', e.target.value)} /></Field>
        <Field label="Straße und Hausnummer" className="sm:col-span-2"><input className="inp" value={f.strasse} onChange={(e) => set('strasse', e.target.value)} /></Field>
        <Field label="PLZ"><input className="inp" inputMode="numeric" value={f.plz} onChange={(e) => set('plz', e.target.value)} /></Field>
        <Field label="Ort"><input className="inp" value={f.ort} onChange={(e) => set('ort', e.target.value)} /></Field>
        <Field label="Bundesland"><select className="inp" value={f.bundesland} onChange={(e) => set('bundesland', e.target.value)}><option value="">–</option>{LAENDER.map((t) => <option key={t}>{t}</option>)}</select></Field>
        <Field label="Vergleichsmiete €/m² (optional)"><input className="inp" inputMode="decimal" value={f.vergleichsmiete} onChange={(e) => set('vergleichsmiete', e.target.value)} /></Field>
        <Field label="Kaufpreis €"><input className="inp" inputMode="decimal" value={f.kaufpreis} onChange={(e) => set('kaufpreis', e.target.value)} /></Field>
        <Field label="Aktueller Wert €"><input className="inp" inputMode="decimal" value={f.wert} onChange={(e) => set('wert', e.target.value)} /></Field>
        <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={f.angespannt} onChange={(e) => set('angespannt', e.target.checked)} /> Angespannter Wohnungsmarkt laut Landesverordnung (Kappungsgrenze 15 %)</label>
        <Field label="Notiz" className="sm:col-span-2"><textarea className="inp" rows={3} value={f.notiz} onChange={(e) => set('notiz', e.target.value)} /></Field>
        <div className="flex gap-2 sm:col-span-2"><button className="btn-p" disabled={busy}>{busy ? 'Speichert …' : 'Speichern'}</button><button type="button" className="btn" onClick={onClose}>Abbrechen</button></div>
      </form>
    </Modal>
  );
}

export function Properties() {
  const { data } = useApp();
  const [sp, setSp] = useSearchParams();
  const [q, setQ] = useState('');
  const [typ, setTyp] = useState('');
  const [arch, setArch] = useState(false);
  const [sort, setSort] = useState<'name' | 'ort' | 'einheiten' | 'miete'>('name');
  const [view, setView] = useState<'karten' | 'tabelle'>('karten');
  const [neu, setNeu] = useState(sp.get('neu') === '1');
  const cur = curMonth();
  useEffect(() => { if (sp.get('neu')) { sp.delete('neu'); setSp(sp, { replace: true }); } }, [sp, setSp]);

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return data.properties.filter((p) => p.archived === arch && (!typ || p.typ === typ) && (!s || (p.name + ' ' + p.strasse + ' ' + p.ort + ' ' + p.plz).toLowerCase().includes(s)))
      .map((p) => {
        const us = data.units.filter((u) => u.property_id === p.id);
        const act = data.leases.filter((l) => us.some((u) => u.id === l.unit_id) && isActive(l, cur));
        return { p, us, vermietet: new Set(act.map((l) => l.unit_id)).size, miete: act.reduce((a, l) => a + sollAt(l, cur, data.changes), 0), flaeche: us.reduce((a, u) => a + (u.flaeche || 0), 0) };
      })
      .sort((a, b) => sort === 'name' ? a.p.name.localeCompare(b.p.name) : sort === 'ort' ? a.p.ort.localeCompare(b.p.ort) : sort === 'einheiten' ? b.us.length - a.us.length : b.miete - a.miete);
  }, [data, q, typ, arch, sort, cur]);

  return (
    <>
      <PageHeader title="Objekte" sub={`${data.properties.filter((p) => !p.archived).length} Objekte · ${data.units.length} Einheiten`} actions={<button className="btn-p" onClick={() => setNeu(true)}><Plus size={16} />Objekt anlegen</button>} />
      <div className="mb-4 flex flex-wrap gap-2">
        <input className="inp max-w-xs" placeholder="Suchen (Name, Straße, Ort)" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Objekte durchsuchen" />
        <select className="inp w-auto" value={typ} onChange={(e) => setTyp(e.target.value)} aria-label="Objektart"><option value="">Alle Objektarten</option>{TYPEN.map((t) => <option key={t}>{t}</option>)}</select>
        <select className="inp w-auto" value={sort} onChange={(e) => setSort(e.target.value as any)} aria-label="Sortierung"><option value="name">Nach Name</option><option value="ort">Nach Ort</option><option value="einheiten">Nach Einheiten</option><option value="miete">Nach Soll-Miete</option></select>
        <div className="flex rounded-xl border border-bd p-0.5">{(['karten', 'tabelle'] as const).map((k) => <button key={k} className={`rounded-lg px-3 py-1.5 text-sm ${view === k ? 'bg-rl font-semibold text-ac' : 'text-mu'}`} onClick={() => setView(k)}>{k === 'karten' ? 'Karten' : 'Tabelle'}</button>)}</div>
        <label className="flex items-center gap-2 text-sm text-mu"><input type="checkbox" checked={arch} onChange={(e) => setArch(e.target.checked)} />Archiv</label>
      </div>
      {rows.length === 0 ? <Empty title={arch ? 'Keine archivierten Objekte' : 'Keine Objekte gefunden'} text={q || typ ? 'Passe Suche oder Filter an.' : 'Lege dein erstes Objekt an.'} /> : view === 'karten' ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map(({ p, us, vermietet, miete }) => (
            <Link key={p.id} to={'/objekte/' + p.id} className="card group flex flex-col gap-3 p-4 transition hover:shadow-lift">
              <div className="flex items-start gap-3">
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-rl text-ac"><Building2 size={20} /></div>
                <div className="min-w-0"><div className="truncate font-semibold group-hover:text-ac">{p.name}</div><div className="truncate text-sm text-mu">{[p.strasse, [p.plz, p.ort].filter(Boolean).join(' ')].filter(Boolean).join(', ') || 'ohne Adresse'}</div></div>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs"><Pill>{p.typ}</Pill>{p.baujahr && <Pill>Baujahr {p.baujahr}</Pill>}{p.angespannt && <Pill tone="wa">angespannter Markt</Pill>}</div>
              <div className="grid grid-cols-3 gap-2 border-t border-bd pt-3 text-sm">
                <div><div className="text-xs text-mu">Einheiten</div><div className="num font-semibold">{us.length}</div></div>
                <div><div className="text-xs text-mu">Vermietet</div><div className={`num font-semibold ${vermietet < us.length ? 'text-wa' : 'text-ok'}`}>{vermietet}/{us.length}</div></div>
                <div><div className="text-xs text-mu">Soll/Monat</div><div className="num font-semibold">{eur(miete)}</div></div>
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <Table>
          <thead><tr><th>Objekt</th><th>Art</th><th>Ort</th><th className="text-right">Einheiten</th><th className="text-right">Fläche</th><th className="text-right">Vermietet</th><th className="text-right">Soll/Monat</th></tr></thead>
          <tbody>{rows.map(({ p, us, vermietet, miete, flaeche }) => (
            <tr key={p.id}><td><Link className="font-medium hover:text-ac" to={'/objekte/' + p.id}>{p.name}</Link></td><td>{p.typ}</td><td>{p.ort}</td><td className="num text-right">{us.length}</td><td className="num text-right">{num(flaeche, 0)} m²</td><td className="num text-right">{vermietet}/{us.length}</td><td className="num text-right">{eur(miete)}</td></tr>
          ))}</tbody>
        </Table>
      )}
      {neu && <PropertyForm onClose={() => setNeu(false)} />}
    </>
  );
}

function UnitForm({ u, propertyId, onClose }: { u?: Unit; propertyId: string; onClose: () => void }) {
  const { org, reload, toast, data } = useApp();
  const [f, setF] = useState({ name: u?.name || '', flaeche: u?.flaeche != null ? num(u.flaeche) : '', zimmer: u?.zimmer != null ? String(u.zimmer).replace('.', ',') : '', ausstattung: u?.ausstattung || 'mittel', merkmale: u?.merkmale || '' });
  const set = (k: string, v: string) => setF((o) => ({ ...o, [k]: v }));
  const used = u ? data.leases.some((l) => l.unit_id === u.id) : false;
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); if (!org || !f.name.trim()) return;
    const row = { name: f.name.trim(), flaeche: parseNum(f.flaeche), zimmer: parseNum(f.zimmer), ausstattung: f.ausstattung, merkmale: f.merkmale };
    try {
      if (u) must(await sb.from('units').update(row).eq('id', u.id));
      else must(await sb.from('units').insert({ ...row, org_id: org.id, property_id: propertyId }));
      await reload(); toast(u ? 'Einheit gespeichert' : 'Einheit angelegt'); onClose();
    } catch (err: any) { toast('Speichern fehlgeschlagen: ' + err.message, 'err'); }
  };
  const del = async () => {
    try { must(await sb.from('units').delete().eq('id', u!.id)); await reload(); toast('Einheit gelöscht'); onClose(); }
    catch (err: any) { toast('Löschen fehlgeschlagen: ' + err.message, 'err'); }
  };
  return (
    <Modal title={u ? 'Einheit bearbeiten' : 'Neue Einheit'} onClose={onClose}>
      <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
        <Field label="Bezeichnung" className="sm:col-span-2"><input className="inp" value={f.name} onChange={(e) => set('name', e.target.value)} required placeholder="z. B. WE 1, 2. OG links" /></Field>
        <Field label="Wohnfläche m²"><input className="inp" inputMode="decimal" value={f.flaeche} onChange={(e) => set('flaeche', e.target.value)} /></Field>
        <Field label="Zimmer"><input className="inp" inputMode="decimal" value={f.zimmer} onChange={(e) => set('zimmer', e.target.value)} /></Field>
        <Field label="Ausstattung"><select className="inp" value={f.ausstattung} onChange={(e) => set('ausstattung', e.target.value)}><option>einfach</option><option>mittel</option><option>gehoben</option></select></Field>
        <Field label="Merkmale"><input className="inp" value={f.merkmale} onChange={(e) => set('merkmale', e.target.value)} placeholder="Balkon, Aufzug, Stellplatz …" /></Field>
        <div className="flex flex-wrap gap-2 sm:col-span-2"><button className="btn-p">Speichern</button><button type="button" className="btn" onClick={onClose}>Abbrechen</button>
          {u && (used ? <span className="self-center text-xs text-mu">Einheiten mit Mietvertrag können nicht gelöscht werden.</span> : <ConfirmButton onConfirm={del} />)}</div>
      </form>
    </Modal>
  );
}

export function PropertyDetail() {
  const { id } = useParams();
  const { data, reload, toast } = useApp();
  const nav = useNavigate();
  const [edit, setEdit] = useState(false);
  const [unit, setUnit] = useState<Unit | 'neu' | null>(null);
  const p = data.properties.find((x) => x.id === id);
  const cur = curMonth();
  if (!p) return <Empty title="Objekt nicht gefunden" action={<Link className="btn" to="/objekte">Zur Übersicht</Link>} />;
  const us = data.units.filter((u) => u.property_id === p.id).sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true }));
  const usedLeases = data.leases.filter((l) => us.some((u) => u.id === l.unit_id));
  const archive = async () => {
    try { must(await sb.from('properties').update({ archived: !p.archived }).eq('id', p.id)); await reload(); toast(p.archived ? 'Objekt wiederhergestellt' : 'Objekt archiviert'); }
    catch (err: any) { toast(err.message, 'err'); }
  };
  const del = async () => {
    try { must(await sb.from('properties').delete().eq('id', p.id)); await reload(); toast('Objekt gelöscht'); nav('/objekte'); }
    catch (err: any) { toast('Löschen fehlgeschlagen: ' + err.message, 'err'); }
  };
  const flaeche = us.reduce((a, u) => a + (u.flaeche || 0), 0);
  return (
    <>
      <div className="mb-2 text-sm"><Link to="/objekte" className="text-mu hover:text-ac">← Objekte</Link></div>
      <PageHeader title={p.name} sub={<>{[p.typ, [p.strasse, [p.plz, p.ort].filter(Boolean).join(' ')].filter(Boolean).join(', '), p.bundesland, p.baujahr && 'Baujahr ' + p.baujahr].filter(Boolean).join(' · ')}{p.archived && <> · <Pill tone="wa">archiviert</Pill></>}</>}
        actions={<><button className="btn" onClick={() => setEdit(true)}>Bearbeiten</button><button className="btn" onClick={archive}>{p.archived ? 'Wiederherstellen' : 'Archivieren'}</button>{usedLeases.length === 0 && <ConfirmButton onConfirm={del} />}</>} />
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="card p-4"><div className="text-xs text-mu">Einheiten</div><div className="num text-xl font-bold">{us.length}</div></div>
        <div className="card p-4"><div className="text-xs text-mu">Wohnfläche</div><div className="num text-xl font-bold">{num(flaeche, 0)} m²</div></div>
        <div className="card p-4"><div className="text-xs text-mu">Kaufpreis / Wert</div><div className="num text-xl font-bold">{p.kaufpreis ? eur(p.kaufpreis) : '–'}</div><div className="num text-xs text-mu">{p.wert ? 'Wert ' + eur(p.wert) : ''}</div></div>
        <div className="card p-4"><div className="text-xs text-mu">Vergleichsmiete</div><div className="num text-xl font-bold">{p.vergleichsmiete ? num(p.vergleichsmiete) + ' €/m²' : '–'}</div></div>
      </div>
      <div className="mb-2 flex items-center justify-between"><h2 className="font-semibold">Einheiten</h2><button className="btn-p btn-s" onClick={() => setUnit('neu')}><Plus size={14} />Einheit</button></div>
      {us.length === 0 ? <Empty title="Noch keine Einheiten" text="Lege die Wohnungen, Gewerbeflächen oder Stellplätze dieses Objekts an." /> : (
        <Table>
          <thead><tr><th>Einheit</th><th className="text-right">Fläche</th><th className="text-right">Zimmer</th><th>Mieter</th><th className="text-right">Kaltmiete</th><th className="text-right">€/m²</th><th>seit</th><th /></tr></thead>
          <tbody>{us.map((u) => {
            const l = data.leases.find((x) => x.unit_id === u.id && isActive(x, cur));
            const r = l && data.renters.find((x) => x.id === l.renter_id);
            const kalt = l ? sollAt(l, cur, data.changes) - l.nebenkosten : 0;
            return (
              <tr key={u.id}>
                <td className="font-medium">{u.name}<div className="text-xs text-mu">{[u.ausstattung !== 'mittel' && u.ausstattung, u.merkmale].filter(Boolean).join(' · ')}</div></td>
                <td className="num text-right">{u.flaeche ? num(u.flaeche, 1) + ' m²' : '–'}</td>
                <td className="num text-right">{u.zimmer ?? '–'}</td>
                <td>{r ? <Link className="hover:text-ac" to={'/mieter?id=' + r.id}>{r.name}</Link> : <Pill tone="wa">Leerstand</Pill>}</td>
                <td className="num text-right">{l ? eur(kalt) : '–'}</td>
                <td className="num text-right">{l && u.flaeche ? num(kalt / u.flaeche) : '–'}</td>
                <td>{l ? de(l.beginn) : ''}</td>
                <td className="text-right"><button className="btn btn-s" onClick={() => setUnit(u)}>Bearbeiten</button></td>
              </tr>
            );
          })}</tbody>
        </Table>
      )}
      {p.notiz && <div className="card mt-4 whitespace-pre-wrap p-4 text-sm"><div className="mb-1 text-xs font-semibold text-mu">Notiz</div>{p.notiz}</div>}
      {edit && <PropertyForm p={p} onClose={() => setEdit(false)} />}
      {unit && <UnitForm u={unit === 'neu' ? undefined : unit} propertyId={p.id} onClose={() => setUnit(null)} />}
    </>
  );
}
