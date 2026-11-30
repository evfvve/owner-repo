import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { sb, type MarketData } from '../lib/supabase';
import { must, useApp } from '../lib/store';
import { curMonth, de, eur, num, parseNum, todayISO } from '../lib/format';
import { isActive } from '../lib/rent';
import { analyse, isOld, quality, statusOf, type Analysis } from '../lib/radar';
import { escHtml, letterFoot, printDocs } from '../lib/print';
import { downloadCsv } from '../lib/csv';
import { ConfirmButton, Empty, Field, Modal, PageHeader, Pill, Stat, Table } from '../components/ui';

export function useRadar() {
  const { data, org } = useApp();
  return useMemo(() => {
    if (!org) return [] as Analysis[];
    const cur = curMonth();
    return data.leases.filter((l) => isActive(l, cur)).map((l) => {
      const u = data.units.find((x) => x.id === l.unit_id), p = u && data.properties.find((x) => x.id === u.property_id);
      return u && p && !p.archived ? analyse(l, u, p, org, data.market, data.changes) : null;
    }).filter(Boolean) as Analysis[];
  }, [data, org]);
}

const TYPEN = ['Mietspiegel', 'Bestandsmieten', 'Neuvertragsmieten', 'Angebotsmieten', 'Durchschnitt'] as const;
const QTONE = { hoch: 'ok', mittel: 'wa', gering: 'ac', Eigenangabe: 'wa', veraltet: 'ac' } as const;

function MarketForm({ m, orte, onClose }: { m?: MarketData; orte: string[]; onClose: () => void }) {
  const { org, reload, toast } = useApp();
  const [f, setF] = useState({ ort: m?.ort || orte[0] || '', typ: m?.typ || 'Mietspiegel', wert: m ? num(m.wert) : '', unten: m?.unten ? num(m.unten) : '', oben: m?.oben ? num(m.oben) : '', stand: m?.stand || todayISO(), gueltig_bis: m?.gueltig_bis || '', anzahl: m ? String(m.anzahl) : '0', quelle: m?.quelle || '', url: m?.url || '', notiz: m?.notiz || '' });
  const set = (k: string, v: string) => setF((o) => ({ ...o, [k]: v }));
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); const w = parseNum(f.wert); if (!w || w <= 0 || w >= 100) { toast('Bitte einen Wert zwischen 0 und 100 €/m² eingeben.', 'err'); return; }
    if (f.url && !/^https:\/\//.test(f.url)) { toast('Der Link muss mit https:// beginnen.', 'err'); return; }
    const row = { ort: f.ort.trim(), typ: f.typ, wert: w, unten: parseNum(f.unten), oben: parseNum(f.oben), stand: f.stand, gueltig_bis: f.gueltig_bis || null, anzahl: Math.max(0, Math.round(parseNum(f.anzahl) ?? 0)), quelle: f.quelle.trim(), url: f.url.trim(), notiz: f.notiz };
    try { if (m) must(await sb.from('market_data').update(row).eq('id', m.id)); else must(await sb.from('market_data').insert({ ...row, org_id: org!.id })); await reload(); toast('Marktdaten gespeichert'); onClose(); }
    catch (err: any) { toast(err.message, 'err'); }
  };
  const del = async () => { try { must(await sb.from('market_data').delete().eq('id', m!.id)); await reload(); toast('Marktdaten gelöscht'); onClose(); } catch (err: any) { toast(err.message, 'err'); } };
  return (
    <Modal title={m ? 'Marktdaten bearbeiten' : 'Marktdaten eintragen'} onClose={onClose} wide>
      <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
        <Field label="Ort (wie beim Objekt)"><input className="inp" list="orte" value={f.ort} onChange={(e) => set('ort', e.target.value)} required /></Field>
        <datalist id="orte">{orte.map((o) => <option key={o} value={o} />)}</datalist>
        <Field label="Art der Daten"><select className="inp" value={f.typ} onChange={(e) => set('typ', e.target.value)}>{TYPEN.map((t) => <option key={t}>{t}</option>)}</select></Field>
        <Field label="Mittelwert Nettokaltmiete €/m²"><input className="inp" inputMode="decimal" value={f.wert} onChange={(e) => set('wert', e.target.value)} required /></Field>
        <div className="grid grid-cols-2 gap-2"><Field label="Spanne von €/m²"><input className="inp" inputMode="decimal" value={f.unten} onChange={(e) => set('unten', e.target.value)} /></Field><Field label="bis €/m²"><input className="inp" inputMode="decimal" value={f.oben} onChange={(e) => set('oben', e.target.value)} /></Field></div>
        <Field label="Veröffentlicht bzw. Stand"><input className="inp" type="date" value={f.stand} onChange={(e) => set('stand', e.target.value)} required /></Field>
        <Field label="Gültig bis (bei Mietspiegeln)"><input className="inp" type="date" value={f.gueltig_bis} onChange={(e) => set('gueltig_bis', e.target.value)} /></Field>
        <Field label="Anzahl Datensätze (0 = unbekannt)"><input className="inp" inputMode="numeric" value={f.anzahl} onChange={(e) => set('anzahl', e.target.value)} /></Field>
        <Field label="Quelle"><input className="inp" value={f.quelle} onChange={(e) => set('quelle', e.target.value)} placeholder="z. B. Qualifizierter Mietspiegel Stadt …" /></Field>
        <Field label="Link (https://…)" className="sm:col-span-2"><input className="inp" value={f.url} onChange={(e) => set('url', e.target.value)} /></Field>
        <Field label="Notiz (z. B. Baujahresklasse, Wohnungsgröße)" className="sm:col-span-2"><input className="inp" value={f.notiz} onChange={(e) => set('notiz', e.target.value)} /></Field>
        <div className="flex gap-2 sm:col-span-2"><button className="btn-p">Speichern</button><button type="button" className="btn" onClick={onClose}>Abbrechen</button>{m && <ConfirmButton onConfirm={del} />}</div>
      </form>
    </Modal>
  );
}

export function Radar() {
  const { org, data, reload, reloadOrgs, toast } = useApp();
  const rows = useRadar();
  const [q, setQ] = useState(''); const [city, setCity] = useState(''); const [st, setSt] = useState(''); const [ql, setQl] = useState('');
  const [sort, setSort] = useState<{ k: string; d: number }>({ k: 'abw', d: -1 });
  const [edit, setEdit] = useState<MarketData | 'neu' | null>(null);
  const [per, setPer] = useState<'m' | 'q' | 'j'>('m');
  const [th, setTh] = useState({ a: '', b: '', c: '' });
  useEffect(() => { if (org) setTh({ a: num(org.radar_leicht, 1), b: num(org.radar_erhoeht, 1), c: num(org.radar_hoch, 1) }); }, [org?.id, org?.radar_leicht, org?.radar_erhoeht, org?.radar_hoch]);
  const ok = rows.filter((r) => r.ref);
  const fl = ok.reduce((a, r) => a + (r.u.flaeche || 0), 0) || 1;
  const k = { ist: ok.reduce((a, r) => a + r.akt, 0) / fl, vgl: ok.reduce((a, r) => a + r.ziel, 0) / fl, n: ok.filter((r) => r.abw >= org!.radar_leicht).length, avg: ok.length ? ok.reduce((a, r) => a + r.abw, 0) / ok.length : 0, luecke: ok.reduce((a, r) => a + r.luecke, 0), ms: ok.filter((r) => r.ref!.mietspiegel).reduce((a, r) => a + r.luecke, 0), er: ok.reduce((a, r) => a + r.erreichbar, 0) };

  // Pro Tag einen Stand für den Verlauf speichern; ändern sich die Werte am selben Tag, wird er aktualisiert
  const snap = { einheiten: ok.length, ist: +k.ist.toFixed(2), vergleich: +k.vgl.toFixed(2), luecke: +k.luecke.toFixed(2), erreichbar: +k.er.toFixed(2) };
  const snapKey = JSON.stringify(snap);
  useEffect(() => {
    if (!org || !ok.length) return;
    const t = data.snapshots.find((s) => s.datum === todayISO());
    if (t && t.einheiten === snap.einheiten && t.ist === snap.ist && t.vergleich === snap.vergleich && t.luecke === snap.luecke && t.erreichbar === snap.erreichbar) return;
    sb.from('radar_snapshots').upsert({ org_id: org.id, datum: todayISO(), ...snap }).then(({ error }) => { if (!error) reload(); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [org?.id, snapKey, data.snapshots]);

  const cities = [...new Set(data.properties.map((p) => p.ort.trim()).filter(Boolean))].sort();
  const list = ok.filter((r) => (!city || r.p.ort.trim() === city) && (!st || statusOf(r.abw, org!)[0] === st) && (!ql || r.ref!.q === ql) &&
    (!q || (r.p.name + ' ' + r.u.name + ' ' + (data.renters.find((x) => x.id === r.l.renter_id)?.name || '') + ' ' + r.p.ort).toLowerCase().includes(q.toLowerCase())));
  const sk: Record<string, (r: Analysis) => number | string> = { o: (r) => r.p.name + r.u.name, c: (r) => r.p.ort, fl: (r) => r.u.flaeche || 0, ist: (r) => r.ist, vgl: (r) => r.ref!.v, abw: (r) => r.abw, pot: (r) => r.luecke, q: (r) => ['hoch', 'mittel', 'Eigenangabe', 'gering'].indexOf(r.ref!.q) };
  list.sort((a, b) => { const x = sk[sort.k](a), y = sk[sort.k](b); return (typeof x === 'string' ? x.localeCompare(y as string) : (x as number) - (y as number)) * sort.d; });
  const TH = ({ id, children, right }: { id: string; children: string; right?: boolean }) => (
    <th className={`cursor-pointer select-none hover:text-ac ${right ? 'text-right' : ''}`} tabIndex={0} aria-sort={sort.k === id ? (sort.d > 0 ? 'ascending' : 'descending') : 'none'}
      onClick={() => setSort((s) => ({ k: id, d: s.k === id ? -s.d : id === 'o' || id === 'c' ? 1 : -1 }))} onKeyDown={(e) => { if (e.key === 'Enter') setSort((s) => ({ k: id, d: s.k === id ? -s.d : -1 })); }}>{children}{sort.k === id ? (sort.d > 0 ? ' ▲' : ' ▼') : ''}</th>);

  const empf = (r: Analysis) => {
    if (r.vertrag) return `${r.vertrag}: Anpassung nur nach Vertragsklausel`;
    if (r.abw < 0) return 'Über Vergleichsniveau, bei Neuvermietung Mietpreisbremse beachten';
    if (r.abw < org!.radar_leicht) return 'Keine Maßnahme nötig';
    if (r.erreichbar >= 1 && r.wartefrist) return `Vormerken: Wartefrist bis ${de(r.ab)}`;
    if (r.erreichbar >= 1) return `Rechtlich prüfen: ab ${de(r.ab)} bis +${eur(r.erreichbar)}/Monat`;
    return 'Kappungsgrenze ausgeschöpft, später erneut prüfen';
  };
  const renter = (r: Analysis) => data.renters.find((x) => x.id === r.l.renter_id)?.name || '';

  // Hinweise
  const hinweise: [string, 'ac' | 'wa' | 'ok'][] = [];
  cities.forEach((c) => {
    const p = data.properties.find((x) => x.ort.trim() === c)!;
    const any = data.market.filter((m) => m.ort.trim().toLowerCase() === c.toLowerCase());
    if (!any.length && !p.vergleichsmiete) hinweise.push([`Für ${c} sind keine Vergleichsdaten hinterlegt. Trage unten einen Mietspiegel oder Marktdaten ein.`, 'wa']);
    else if (any.length && any.every(isOld)) hinweise.push([`Die Vergleichsdaten für ${c} sind veraltet und werden nicht mehr verwendet.`, 'ac']);
    else if (any.length && !any.some((m) => m.typ === 'Mietspiegel' && !isOld(m))) hinweise.push([`Für ${c} liegt kein gültiger Mietspiegel vor. Verglichen wird mit Marktdaten. Für eine Mieterhöhung brauchst du dann drei Vergleichswohnungen oder ein Gutachten.`, 'wa']);
  });
  ok.filter((r) => r.abw >= org!.radar_hoch).forEach((r) => hinweise.push([`Mietpotenzial erkannt: ${r.p.name} · ${r.u.name} wird für ${num(r.ist)} €/m² vermietet. Die Vergleichsmiete liegt bei ${num(r.ref!.v)} €/m², eine rechnerische Abweichung von ${num(r.abw, 1)} %. Prüfe, ob eine rechtlich zulässige Mietanpassung möglich ist.`, 'ac']));
  const snaps = [...data.snapshots].sort((a, b) => a.datum.localeCompare(b.datum));
  if (snaps.length > 1) { const a = snaps[snaps.length - 2], b = snaps[snaps.length - 1]; if (b.vergleich > a.vergleich) hinweise.push([`Vergleichsmieten sind gestiegen: Ø ${num(a.vergleich)} → ${num(b.vergleich)} €/m² seit ${de(a.datum)}.`, 'wa']); }
  rows.filter((r) => !r.ref).length && hinweise.push([`${rows.filter((r) => !r.ref).length} Wohnung(en) ohne Vergleichswert.`, 'wa']);

  const saveTh = async () => {
    const a = parseNum(th.a), b = parseNum(th.b), c = parseNum(th.c);
    if (a == null || b == null || c == null || !(a < b && b < c)) { toast('Die Schwellen müssen aufsteigend sein, z. B. 3 / 8 / 15.', 'err'); return; }
    try { must(await sb.from('organizations').update({ radar_leicht: a, radar_erhoeht: b, radar_hoch: c }).eq('id', org!.id)); await reloadOrgs(); toast('Schwellen gespeichert'); } catch (e: any) { toast(e.message, 'err'); }
  };
  const csv = () => downloadCsv(`MietRadar-${todayISO()}.csv`, [['Objekt', 'Einheit', 'Mieter', 'Stadt', 'Fläche m²', 'Ist €/m²', 'Vergleich €/m²', 'Abweichung %', 'Potenzial €/Monat', 'Potenzial €/Jahr', 'rechtlich erreichbar €/Monat', 'frühestens ab', 'Datenqualität', 'Quelle'],
    ...list.map((r) => [r.p.name, r.u.name, renter(r), r.p.ort, num(r.u.flaeche), num(r.ist), num(r.ref!.v), num(r.abw, 1), num(r.luecke), num(r.luecke * 12), num(r.erreichbar), r.vertrag ? '–' : de(r.ab), r.ref!.q, r.ref!.src])]);
  const bericht = () => {
    const html = `<div class="kopf"><div><h2 style="margin:0;color:#C8102E">MietRadar-Bericht</h2><div class="hint">${escHtml(org!.name)} · Stand ${de(todayISO())}</div></div><img src="${new URL('./logo.png', location.href).href}" alt=""></div>
      <table><tr><td>Ø Ist-Miete</td><td class="n">${num(k.ist)} €/m²</td></tr><tr><td>Ø Vergleichsmiete</td><td class="n">${num(k.vgl)} €/m²</td></tr><tr><td>Rechnerisches Potenzial</td><td class="n">${eur(k.luecke * 12)} / Jahr</td></tr><tr><td>davon mit Mietspiegel</td><td class="n">${eur(k.ms * 12)} / Jahr</td></tr><tr><td>Rechtlich möglicherweise zulässig</td><td class="n">${eur(k.er * 12)} / Jahr</td></tr></table>
      <table style="font-size:9pt"><tr><th>Objekt / Einheit</th><th class="n">m²</th><th class="n">Ist</th><th class="n">Vergleich</th><th class="n">Abw.</th><th class="n">Potenzial/Jahr</th><th>Quelle</th></tr>${list.map((r) => `<tr><td>${escHtml(r.p.name)} · ${escHtml(r.u.name)}</td><td class="n">${num(r.u.flaeche, 1)}</td><td class="n">${num(r.ist)}</td><td class="n">${num(r.ref!.v)}</td><td class="n">${num(r.abw, 1)} %</td><td class="n">${eur(r.luecke * 12)}</td><td>${escHtml(r.ref!.src)}</td></tr>`).join('')}</table>
      <p style="background:#FFF0F2;border-left:3pt solid #C8102E;padding:3mm">Diese Analyse dient der wirtschaftlichen Orientierung. Eine Mietanpassung muss vor ihrer Umsetzung individuell rechtlich geprüft werden.</p>` + letterFoot(org!);
    if (!printDocs('MietRadar-Bericht', [html])) toast('Das Druckfenster wurde blockiert. Erlaube Pop-ups für diese Seite.', 'err');
  };

  // Verlauf
  const pk = (d: string) => per === 'm' ? d.slice(0, 7) : per === 'q' ? `${d.slice(0, 4)} Q${Math.floor((+d.slice(5, 7) - 1) / 3) + 1}` : d.slice(0, 4);
  const pts = Object.entries(snaps.reduce((a, s) => { a[pk(s.datum)] = s; return a; }, {} as Record<string, typeof snaps[number]>)).slice(-12);

  if (!org) return null;
  return (
    <>
      <PageHeader title="MietRadar" sub="Vergleich der Bestandsmieten mit regionalen Vergleichsmieten · Nettokaltmiete pro m²"
        actions={<><button className="btn" onClick={csv} disabled={!list.length}>Excel (CSV)</button><button className="btn" onClick={bericht} disabled={!list.length}>Portfolio-Bericht (PDF)</button></>} />
      <div className="mb-4 rounded-xl border-l-4 border-ac bg-rl px-4 py-3 text-sm"><b>Hinweis:</b> Diese Analyse dient der wirtschaftlichen Orientierung. Eine Mietanpassung muss vor ihrer Umsetzung individuell rechtlich geprüft werden.</div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Ø Ist-Kaltmiete" value={`${num(k.ist)} €/m²`} hint={`${ok.length} von ${rows.length} Wohnungen ausgewertet`} />
        <Stat label="Ø Vergleichsmiete" value={`${num(k.vgl)} €/m²`} />
        <Stat label="Mit Potenzial" value={k.n} hint={`ab ${num(org.radar_leicht, 1)} % unter Vergleich`} tone={k.n ? 'ac' : 'ok'} />
        <Stat label="Ø Abweichung" value={`${k.avg > 0 ? '−' : '+'}${num(Math.abs(k.avg), 1)} %`} />
        <Stat label="Rechnerisches Potenzial" value={eur(k.luecke * 12)} hint="pro Jahr" />
      </div>
      <div className="mt-3 grid gap-3 md:grid-cols-3">
        <div className="card p-4"><div className="text-xs text-mu">1. Rechnerisch</div><div className="num text-xl font-bold">{eur(k.luecke * 12)}</div><div className="text-xs text-mu">Lücke zur Vergleichsmiete aus allen Quellen, pro Jahr</div></div>
        <div className="card p-4"><div className="text-xs text-mu">2. Mietspiegelbezogen</div><div className="num text-xl font-bold">{eur(k.ms * 12)}</div><div className="text-xs text-mu">nur Wohnungen mit gültigem Mietspiegel</div></div>
        <div className="card p-4"><div className="text-xs text-mu">3. Rechtlich möglicherweise zulässig</div><div className="num text-xl font-bold text-ok">{eur(k.er * 12)}</div><div className="text-xs text-mu">nach Kappungsgrenze, Wartefrist und Vertragsart. Keine Garantie. <Link to="/mietanpassungen" className="text-ac hover:underline">Zu den Mietanpassungen</Link></div></div>
      </div>

      <h2 className="mb-2 mt-6 text-lg font-semibold">Benachrichtigungen</h2>
      {hinweise.length === 0 ? <p className="text-sm text-mu">Keine Auffälligkeiten.</p> : <div className="flex flex-col gap-2">{hinweise.map(([t, tone], i) => <div key={i} className="card flex gap-3 p-3 text-sm"><span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${tone === 'ac' ? 'bg-ac' : tone === 'wa' ? 'bg-wa' : 'bg-ok'}`} />{t}</div>)}</div>}

      <h2 className="mb-2 mt-6 text-lg font-semibold">Alle Wohneinheiten</h2>
      <div className="mb-3 flex flex-wrap gap-2">
        <input className="inp max-w-xs" placeholder="Suchen (Objekt, Mieter, Stadt)" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Suchen" />
        <select className="inp w-auto" value={city} onChange={(e) => setCity(e.target.value)} aria-label="Stadt"><option value="">Alle Städte</option>{cities.map((c) => <option key={c}>{c}</option>)}</select>
        <select className="inp w-auto" value={st} onChange={(e) => setSt(e.target.value)} aria-label="Abweichung"><option value="">Alle Abweichungen</option>{['hohes Potenzial', 'erhöhtes Potenzial', 'leichtes Potenzial', 'marktgerecht', 'über Vergleich'].map((x) => <option key={x}>{x}</option>)}</select>
        <select className="inp w-auto" value={ql} onChange={(e) => setQl(e.target.value)} aria-label="Datenqualität"><option value="">Jede Datenqualität</option>{['hoch', 'mittel', 'gering', 'Eigenangabe'].map((x) => <option key={x}>{x}</option>)}</select>
      </div>
      {list.length === 0 ? <Empty title="Keine Wohnungen mit Vergleichswert" text="Trage bei den Einheiten die Wohnfläche ein und hinterlege unten Vergleichsdaten für die Orte deiner Objekte." /> : (
        <Table>
          <thead><tr><TH id="o">Objekt / Einheit</TH><TH id="c">Stadt</TH><TH id="fl" right>Fläche</TH><TH id="ist" right>Ist €/m²</TH><TH id="vgl" right>Vergleich €/m²</TH><TH id="abw" right>Abweichung</TH><TH id="pot" right>Potenzial</TH><TH id="q">Datenqualität</TH><th>Rechtlicher Vorcheck</th><th>Empfehlung</th></tr></thead>
          <tbody>{list.map((r) => { const [s, tone] = statusOf(r.abw, org); return (
            <tr key={r.l.id}>
              <td><div className="font-medium">{r.p.name}</div><div className="text-xs text-mu">{r.u.name} · {renter(r)}</div></td>
              <td>{r.p.ort}</td>
              <td className="num text-right">{num(r.u.flaeche, 1)} m²</td>
              <td className="num text-right">{num(r.ist)}</td>
              <td className="num text-right">{num(r.ref!.v)}{r.ref!.hi > r.ref!.lo && <div className="text-xs text-mu">{num(r.ref!.lo)}–{num(r.ref!.hi)}</div>}</td>
              <td className="num text-right"><Pill tone={tone}>{r.abw < 0 ? '+' + num(-r.abw, 1) : '−' + num(r.abw, 1)} %</Pill><div className="text-xs text-mu">{s}</div></td>
              <td className="num text-right">{eur(r.luecke)}<div className="text-xs text-mu">{eur(r.luecke * 12)}/Jahr</div></td>
              <td><Pill tone={QTONE[r.ref!.q]}>{r.ref!.q}</Pill><div className="max-w-[180px] truncate text-xs text-mu" title={r.ref!.src}>{r.ref!.src}</div></td>
              <td className="text-xs text-mu">{r.vertrag ? `${r.vertrag}: § 558 BGB nicht anwendbar` : <>{r.wartefrist ? 'Wartefrist bis ' : 'frühestens ab '}{de(r.ab)}{r.ziel > r.cap && <><br />Kappung {num(r.kappung, 0)} % → max. {eur(r.cap)}</>}{!r.ref!.mietspiegel && <><br />Begründung: 3 Vergleichswohnungen oder Gutachten</>}</>}</td>
              <td className="text-sm">{empf(r)}</td>
            </tr>); })}</tbody>
        </Table>
      )}
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <Field label="Leichtes Potenzial ab %"><input className="inp w-28" inputMode="decimal" value={th.a} onChange={(e) => setTh({ ...th, a: e.target.value })} /></Field>
        <Field label="Erhöhtes ab %"><input className="inp w-28" inputMode="decimal" value={th.b} onChange={(e) => setTh({ ...th, b: e.target.value })} /></Field>
        <Field label="Hohes ab %"><input className="inp w-28" inputMode="decimal" value={th.c} onChange={(e) => setTh({ ...th, c: e.target.value })} /></Field>
        <button className="btn" onClick={saveTh}>Schwellen speichern</button>
      </div>

      <h2 className="mb-2 mt-8 text-lg font-semibold">Gesamtportfolio nach Stadt</h2>
      <Table>
        <thead><tr><th>Stadt</th><th className="text-right">Wohnungen</th><th className="text-right">unter Vergleich</th><th className="text-right">Ist €/m²</th><th className="text-right">Vergleich €/m²</th><th className="text-right">Potenzial / Jahr</th></tr></thead>
        <tbody>{cities.map((c) => { const g = ok.filter((r) => r.p.ort.trim() === c); if (!g.length) return null; const f2 = g.reduce((a, r) => a + (r.u.flaeche || 0), 0); return <tr key={c}><td>{c}</td><td className="num text-right">{g.length}</td><td className="num text-right">{g.filter((r) => r.abw >= org.radar_leicht).length}</td><td className="num text-right">{num(g.reduce((a, r) => a + r.akt, 0) / f2)}</td><td className="num text-right">{num(g.reduce((a, r) => a + r.ziel, 0) / f2)}</td><td className="num text-right">{eur(g.reduce((a, r) => a + r.luecke, 0) * 12)}</td></tr>; })}</tbody>
      </Table>

      <div className="mb-2 mt-8 flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">Entwicklung</h2><div className="flex rounded-xl border border-bd p-0.5">{([['m', 'Monatlich'], ['q', 'Quartalsweise'], ['j', 'Jährlich']] as const).map(([k2, l]) => <button key={k2} className={`rounded-lg px-3 py-1.5 text-sm ${per === k2 ? 'bg-rl font-semibold text-ac' : 'text-mu'}`} onClick={() => setPer(k2)}>{l}</button>)}</div></div>
      <div className="card p-4">{pts.length < 2 ? <p className="text-sm text-mu">Der Verlauf entsteht, sobald an mindestens zwei Tagen ausgewertet wurde. ProMieter speichert beim Öffnen des MietRadars einen Stand pro Tag.</p> : (() => {
        const vs = pts.flatMap(([, s]) => [s.ist, s.vergleich]), mn = Math.floor(Math.min(...vs)) - 0.5, mx = Math.ceil(Math.max(...vs)) + 0.5, X = (i: number) => 50 + (530 * i) / (pts.length - 1), Y = (v: number) => 14 + ((mx - v) / (mx - mn)) * 130;
        const line = (k2: 'ist' | 'vergleich') => pts.map(([, s], i) => `${X(i).toFixed(1)},${Y(s[k2]).toFixed(1)}`).join(' ');
        return <><svg viewBox="0 0 600 180" className="w-full" role="img" aria-label="Verlauf Ist- und Vergleichsmiete">{[mn, (mn + mx) / 2, mx].map((v) => <g key={v}><line x1="50" x2="580" y1={Y(v)} y2={Y(v)} stroke="rgb(var(--bd))" /><text x="44" y={Y(v) + 4} textAnchor="end" fontSize="11" fill="rgb(var(--mu))">{num(v)}</text></g>)}<polyline points={line('vergleich')} fill="none" stroke="rgb(var(--mu))" strokeWidth="2.5" strokeDasharray="6 4" /><polyline points={line('ist')} fill="none" stroke="rgb(var(--ac))" strokeWidth="2.5" />{pts.map(([lab], i) => <text key={lab} x={X(i)} y="172" textAnchor="middle" fontSize="10" fill="rgb(var(--mu))">{lab}</text>)}</svg>
          <div className="flex gap-4 text-xs text-mu"><span className="inline-flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-sm bg-ac" />Ist-Miete €/m²</span><span className="inline-flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-sm bg-mu" />Vergleichsmiete €/m²</span></div></>;
      })()}</div>

      <div className="mb-2 mt-8 flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">Marktdaten und Quellen</h2><button className="btn-p btn-s" onClick={() => setEdit('neu')}><Plus size={14} />Marktdaten eintragen</button></div>
      <p className="mb-3 max-w-3xl text-sm text-mu">Offizielle Mietspiegel haben Vorrang. Angebotsmieten aus Portalen sind nur ein Marktindikator und kein Mietspiegel. Daten mit abgelaufener Gültigkeit werden nicht gerechnet; ohne Gültigkeitsdatum gelten Mietspiegel 24 Monate, andere Daten 12 Monate.</p>
      {data.market.length === 0 ? <Empty title="Noch keine Marktdaten" text="Trage zum Beispiel den Mittelwert und die Spanne aus dem Mietspiegel deiner Stadt ein." /> : (
        <Table>
          <thead><tr><th>Ort</th><th>Art</th><th className="text-right">€/m²</th><th>Stand</th><th>Gültig bis</th><th>Qualität</th><th>Quelle</th></tr></thead>
          <tbody>{[...data.market].sort((a, b) => a.ort.localeCompare(b.ort) || b.stand.localeCompare(a.stand)).map((m) => { const qq = quality(m); return (
            <tr key={m.id} className="cursor-pointer hover:bg-rl/40" onClick={() => setEdit(m)}><td>{m.ort}</td><td>{m.typ}</td><td className="num text-right">{num(m.wert)}{m.unten && m.oben ? <div className="text-xs text-mu">{num(m.unten)}–{num(m.oben)}</div> : null}</td><td>{de(m.stand)}</td><td>{de(m.gueltig_bis)}</td><td><Pill tone={QTONE[qq]}>{qq}</Pill></td><td className="text-sm">{m.url ? <a href={m.url} target="_blank" rel="noopener noreferrer" className="text-ac hover:underline" onClick={(e) => e.stopPropagation()}>{m.quelle || 'Link'}</a> : m.quelle}{m.anzahl > 0 && <span className="text-xs text-mu"> · {m.anzahl} Datensätze</span>}</td></tr>); })}</tbody>
        </Table>
      )}
      {edit && <MarketForm m={edit === 'neu' ? undefined : edit} orte={cities} onClose={() => setEdit(null)} />}
    </>
  );
}
