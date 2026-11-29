import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Upload } from 'lucide-react';
import { sb, type BankTx, type Lease, type Payment } from '../lib/supabase';
import { must, useApp } from '../lib/store';
import { addDays, curMonth, daysBetween, de, eur, monthName, todayISO } from '../lib/format';
import { allocate, dueDate, openItems, sollAt } from '../lib/rent';
import { parseBankFile, suggest } from '../lib/bankcsv';
import { escHtml, letterFoot, letterHead, printDocs } from '../lib/print';
import { Empty, PageHeader, Pill, Stat, Table } from '../components/ui';
import { useUnitLabel } from './Renters';

export const STUFE = ['Keine', 'Zahlungserinnerung', '1. Mahnung', '2. Mahnung'];

export function Bank() {
  const { org, data, reload, toast } = useApp();
  const unitLabel = useUnitLabel();
  const [busy, setBusy] = useState('');
  const [showIgn, setShowIgn] = useState(false);
  const cur = curMonth(), today = todayISO();
  const renter = (l?: Lease | null) => (l ? data.renters.find((r) => r.id === l.renter_id)?.name || '–' : '–');
  const leaseOf = (id: string | null) => data.leases.find((l) => l.id === id) || null;
  const lastImport = [...data.imports].sort((a, b) => (b.bis || '').localeCompare(a.bis || ''))[0];
  const stichtag = lastImport?.bis && lastImport.bis < today ? lastImport.bis : today;

  // ---------- Import ----------
  const onFile = async (f: File) => {
    if (!org) return;
    setBusy('Datei wird gelesen …');
    try {
      const res = await parseBankFile(f);
      const cands = data.leases.filter((l) => !l.ende || l.ende >= addDays(today, -365)).map((l) => ({ leaseId: l.id, name: renter(l), soll: sollAt(l, cur, data.changes) }));
      const imp = must(await sb.from('bank_imports').insert({ org_id: org.id, dateiname: f.name.slice(0, 200), von: res.von || null, bis: res.bis || null }).select('id').single()) as any;
      let neu = 0;
      for (let i = 0; i < res.rows.length; i += 300) {
        const chunk = res.rows.slice(i, i + 300).map((r) => {
          const lid = suggest(r.text, r.betrag, cands); const l = leaseOf(lid);
          const firstOpen = l ? openItems(l, data.payments, data.changes, r.datum)[0]?.mo : null;
          return { org_id: org.id, import_id: imp.id, dedup_key: r.dedup_key, datum: r.datum, betrag: r.betrag, name: r.name, zweck: r.zweck, lease_id: lid, vorschlag: !!lid, monat: firstOpen || r.datum.slice(0, 7) };
        });
        const ins = must(await sb.from('bank_transactions').upsert(chunk, { onConflict: 'org_id,dedup_key', ignoreDuplicates: true }).select('id')) as any[];
        neu += ins.length;
      }
      must(await sb.from('bank_imports').update({ neu, doppelt: res.rows.length - neu }).eq('id', imp.id));
      await reload();
      toast(`${neu} Geldeingänge importiert${res.rows.length - neu ? `, ${res.rows.length - neu} schon vorhanden` : ''}${res.ausgaben ? `, ${res.ausgaben} Ausgaben übersprungen` : ''}`);
    } catch (e: any) { toast(e.message, 'err'); }
    setBusy('');
  };

  // ---------- Verbuchen ----------
  /** pays: aktueller Zahlungsstand; bei Sammelbuchung wird er fortgeschrieben, damit jede Zahlung den nächsten offenen Monat trifft */
  const book = async (tx: BankTx, silent = false, pays: Payment[] = [...data.payments]) => {
    const l = leaseOf(tx.lease_id); if (!l || !org) return false;
    const parts = allocate(l, tx.betrag, tx.monat || tx.datum.slice(0, 7), pays, data.changes);
    const rows = parts.map((p) => ({ org_id: org.id, lease_id: l.id, monat: p.monat, betrag: p.betrag, datum: tx.datum, quelle: 'Kontoauszug', bank_tx_id: tx.id }));
    must(await sb.from('payments').insert(rows));
    pays.push(...rows.map((r) => ({ ...r, id: '', created_at: '' })));
    must(await sb.from('bank_transactions').update({ status: 'verbucht' }).eq('id', tx.id));
    if (!silent) { await reload(); toast(`${eur(tx.betrag)} für ${renter(l)} verbucht`); }
    return true;
  };
  const setTx = async (tx: BankTx, patch: Partial<BankTx>) => { try { must(await sb.from('bank_transactions').update(patch).eq('id', tx.id)); await reload(); } catch (e: any) { toast(e.message, 'err'); } };
  const bookAll = async () => {
    const list = open.filter((t) => t.lease_id).sort((a, b) => a.datum.localeCompare(b.datum));
    setBusy('Verbuche …');
    const pays = [...data.payments];
    try { for (const t of list) await book(t, true, pays); await reload(); toast(`${list.length} Zahlungen verbucht`); } catch (e: any) { toast(e.message, 'err'); await reload(); }
    setBusy('');
  };
  const undo = async (tx: BankTx) => {
    try { must(await sb.from('payments').delete().eq('bank_tx_id', tx.id)); must(await sb.from('bank_transactions').update({ status: 'offen' }).eq('id', tx.id)); await reload(); toast('Verbuchung zurückgenommen'); }
    catch (e: any) { toast(e.message, 'err'); }
  };

  const open = data.bankTx.filter((t) => t.status === 'offen').sort((a, b) => b.datum.localeCompare(a.datum));
  const ign = data.bankTx.filter((t) => t.status === 'ignoriert');
  const done = data.bankTx.filter((t) => t.status === 'verbucht').sort((a, b) => b.datum.localeCompare(a.datum)).slice(0, 15);
  const leaseOptions = useMemo(() => data.leases.map((l) => ({ id: l.id, label: `${renter(l)} · ${unitLabel(l.unit_id)}${l.ende && l.ende < today ? ' (beendet)' : ''}` })).sort((a, b) => a.label.localeCompare(b.label)), [data.leases, data.renters, unitLabel]);

  // ---------- Mahnwesen ----------
  const ziel = org?.zahlungsziel_tage || 14;
  const dunning = data.leases.map((l) => {
    const r = openItems(l, data.payments, data.changes, stichtag);
    if (!r.length) return null;
    const pend = open.filter((t) => t.lease_id === l.id);
    const wait = !!(l.mahn_datum && daysBetween(l.mahn_datum, today) < ziel);
    const stufe = Math.min(3, (l.mahnstufe || 0) + 1);
    return { l, r, sum: r.reduce((a, x) => a + x.offen, 0), pend, wait, frist: l.mahn_datum ? addDays(l.mahn_datum, ziel) : '', stufe, tage: Math.max(0, daysBetween(dueDate(r[0].mo), today)) };
  }).filter(Boolean).sort((a, b) => b!.tage - a!.tage) as NonNullable<any>[];
  const ready = dunning.filter((x: any) => !x.pend.length && !x.wait);

  const letterFor = (x: any) => {
    const l: Lease = x.l, u = data.units.find((y) => y.id === l.unit_id), p = u && data.properties.find((y) => y.id === u.property_id), r = data.renters.find((y) => y.id === l.renter_id);
    const geb = [0, org!.gebuehr_1, org!.gebuehr_2, org!.gebuehr_3][x.stufe] || 0, total = x.sum + geb, frist = addDays(today, ziel);
    const html = letterHead(org!, [r?.name || '', r?.anschrift || p?.strasse || '', r?.anschrift ? '' : [p?.plz, p?.ort].filter(Boolean).join(' ')], `${STUFE[x.stufe]}: offene Miete`) +
      `<p>Sehr geehrte Damen und Herren,</p><p>${x.stufe === 1 ? 'sicher ist es Ihrer Aufmerksamkeit entgangen: ' : ''}für Ihr Mietverhältnis ${escHtml(p?.name || '')}, ${escHtml(u?.name || '')} ist bis zum ${de(stichtag)} folgender Betrag nicht bei uns eingegangen:</p>
      <table><tr><th>Monat</th><th class="n">Betrag</th></tr>${x.r.map((y: any) => `<tr><td>Miete ${escHtml(monthName(y.mo))}</td><td class="n">${eur(y.offen)}</td></tr>`).join('')}${geb ? `<tr><td>Mahngebühr</td><td class="n">${eur(geb)}</td></tr>` : ''}<tr class="sum"><td>Gesamt</td><td class="n">${eur(total)}</td></tr></table>
      <p>Bitte überweisen Sie ${eur(total)} bis zum <b>${de(frist)}</b>.</p>${x.stufe === 3 ? '<p>Sollte der Betrag bis dahin nicht eingehen, behalten wir uns weitere Schritte vor.</p>' : ''}<p>Sollten Sie bereits gezahlt haben, betrachten Sie dieses Schreiben als gegenstandslos.</p><p>Mit freundlichen Grüßen<br><br>${escHtml(org!.absender || org!.name)}</p>` + letterFoot(org!);
    return { html, geb, total, frist };
  };
  const sendLetters = async (list: any[]) => {
    if (!list.length || !org) return;
    const docs = list.map((x) => ({ x, ...letterFor(x) }));
    if (!printDocs(list.length === 1 ? STUFE[list[0].stufe] : `Mahnschreiben ${de(today)}`, docs.map((d) => d.html))) { toast('Das Druckfenster wurde blockiert. Erlaube Pop-ups für diese Seite.', 'err'); return; }
    try {
      must(await sb.from('dunning_letters').insert(docs.map((d) => ({ org_id: org.id, lease_id: d.x.l.id, stufe: d.x.stufe, betrag: d.total, gebuehr: d.geb, monate: d.x.r.map((y: any) => y.mo), frist: d.frist }))));
      for (const d of docs) must(await sb.from('leases').update({ mahnstufe: d.x.stufe, mahn_datum: today }).eq('id', d.x.l.id));
      await reload(); toast(`${docs.length} Schreiben erstellt. Prüfe sie im Druckfenster und versende sie selbst.`);
    } catch (e: any) { toast(e.message, 'err'); }
  };
  const resetStufe = async (l: Lease) => { try { must(await sb.from('leases').update({ mahnstufe: 0, mahn_datum: null }).eq('id', l.id)); await reload(); toast('Mahnstufe zurückgesetzt'); } catch (e: any) { toast(e.message, 'err'); } };

  // Mahnstufe automatisch zurücksetzen, wenn alles bezahlt ist
  const paidUp = data.leases.filter((l) => l.mahnstufe > 0 && !openItems(l, data.payments, data.changes).length);

  return (
    <>
      <PageHeader title="Bankumsätze und Mahnwesen" sub={lastImport ? `Letzter Kontoauszug bis ${de(lastImport.bis)} · hochgeladen am ${de(lastImport.created_at)}` : 'Noch kein Kontoauszug hochgeladen'}
        actions={<label className="btn-p cursor-pointer"><Upload size={16} />{busy || 'Kontoauszug hochladen (CSV)'}<input type="file" accept=".csv,.txt" className="sr-only" disabled={!!busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f); }} /></label>} />
      <p className="-mt-3 mb-5 max-w-3xl text-sm text-mu">CSV-Export aus dem Online-Banking (Sparkasse, Volksbank, ING, Commerzbank, DKB und andere). Gelesen werden nur Geldeingänge. Mehrfaches Hochladen ist unkritisch, doppelte Umsätze werden erkannt. Eine direkte Bankanbindung (PSD2) folgt später über einen zugelassenen Anbieter.</p>

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Zu prüfen" value={open.length} hint={`${open.filter((t) => t.lease_id).length} mit Vorschlag`} tone={open.length ? 'wa' : 'ok'} />
        <Stat label="Nicht überwiesen" value={dunning.length} hint={`Stand ${de(stichtag)}`} tone={dunning.length ? 'ac' : 'ok'} />
        <Stat label="Offene Summe" value={eur(dunning.reduce((a: number, x: any) => a + x.sum, 0))} tone={dunning.length ? 'ac' : 'ok'} />
        <Stat label="Mahnschreiben bereit" value={ready.length} hint={`Zahlungsziel ${ziel} Tage`} />
      </div>

      <section className="mb-8">
        <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
          <div><h2 className="text-lg font-semibold">Nicht überwiesen</h2><p className="text-sm text-mu">Abgleich bis {de(stichtag)} · Miete fällig am {org?.faellig_tag}. des Monats, {org?.kulanz_tage} Tage Kulanz</p></div>
          {ready.length > 0 && <button className="btn-p" onClick={() => sendLetters(ready)}>{ready.length} Schreiben erstellen und drucken</button>}
        </div>
        {paidUp.length > 0 && <div className="card mb-3 flex flex-wrap items-center justify-between gap-2 p-3 text-sm"><span>{paidUp.map((l) => renter(l)).join(', ')} {paidUp.length === 1 ? 'hat' : 'haben'} alles bezahlt. Mahnstufe zurücksetzen?</span><button className="btn btn-s" onClick={async () => { for (const l of paidUp) await sb.from('leases').update({ mahnstufe: 0, mahn_datum: null }).eq('id', l.id); await reload(); toast('Mahnstufen zurückgesetzt'); }}>Zurücksetzen</button></div>}
        {dunning.length === 0 ? <div className="card p-4 text-sm text-ok">Alle fälligen Mieten bis {de(stichtag)} sind eingegangen.</div> : (
          <Table>
            <thead><tr><th>Mieter</th><th className="text-right">Offen</th><th>Monate</th><th className="text-right">Überfällig</th><th>Status</th><th /></tr></thead>
            <tbody>{dunning.map((x: any) => (
              <tr key={x.l.id}>
                <td><div className="font-medium">{renter(x.l)}</div><div className="text-xs text-mu">{unitLabel(x.l.unit_id)}</div></td>
                <td className="num text-right font-semibold text-ac">{eur(x.sum)}</td>
                <td className="text-sm text-mu">{x.r.map((y: any) => monthName(y.mo)).join(', ')}</td>
                <td className="num text-right">{x.tage} Tage</td>
                <td>{x.pend.length ? <Pill tone="wa">Zahlung im Auszug gefunden, noch nicht verbucht</Pill> : x.wait ? <Pill tone="wa">{STUFE[x.l.mahnstufe]} versendet, Frist bis {de(x.frist)}</Pill> : <Pill tone="ac">Nächster Schritt: {STUFE[x.stufe]}</Pill>}</td>
                <td className="whitespace-nowrap text-right">
                  {x.pend.length ? <button className="btn btn-s" onClick={() => book(x.pend[0]).catch((e) => toast(e.message, 'err'))}>Verbuchen</button>
                    : x.wait ? <button className="btn btn-s" onClick={() => resetStufe(x.l)}>Stufe zurücksetzen</button>
                      : <button className="btn btn-s" onClick={() => sendLetters([x])}>{STUFE[x.stufe]}</button>}
                </td>
              </tr>
            ))}</tbody>
          </Table>
        )}
      </section>

      <section className="mb-8">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Zu prüfen ({open.length})</h2>
          {open.some((t) => t.lease_id) && <button className="btn-p btn-s" disabled={!!busy} onClick={bookAll}>Alle {open.filter((t) => t.lease_id).length} Vorschläge verbuchen</button>}
        </div>
        {open.length === 0 ? <p className="text-sm text-mu">Nichts zu prüfen.</p> : (
          <div className="flex flex-col gap-2">
            {open.map((t) => (
              <div key={t.id} className="card p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0"><div className="font-medium">{t.name || 'Unbekannt'}</div><div className="truncate text-xs text-mu">{de(t.datum)} · {t.zweck}</div></div>
                  <div className="num font-semibold text-ok">{eur(t.betrag)}</div>
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  <select className="inp min-w-[220px] flex-[2] py-2 text-sm" value={t.lease_id || ''} aria-label="Mietvertrag zuordnen" onChange={(e) => { const l = leaseOf(e.target.value); setTx(t, { lease_id: e.target.value || null, vorschlag: false, monat: l ? openItems(l, data.payments, data.changes, t.datum)[0]?.mo || t.datum.slice(0, 7) : t.datum.slice(0, 7) }); }}>
                    <option value="">– Mieter wählen –</option>{leaseOptions.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                  </select>
                  <input className="inp w-auto flex-1 py-2 text-sm" type="month" value={t.monat || ''} aria-label="Ab Monat" onChange={(e) => setTx(t, { monat: e.target.value || null })} />
                  <button className="btn-p btn-s" disabled={!t.lease_id} onClick={() => book(t).catch((e) => toast(e.message, 'err'))}>Verbuchen</button>
                  <button className="btn btn-s" onClick={() => setTx(t, { status: 'ignoriert' })}>Ignorieren</button>
                </div>
                {t.lease_id && t.vorschlag && <div className="mt-1 text-xs text-mu">Vorschlag aus Name und Betrag, bitte prüfen. Der Betrag wird ab dem gewählten Monat auf offene Mieten verteilt.</div>}
              </div>
            ))}
          </div>
        )}
        {ign.length > 0 && <button className="mt-2 text-sm text-mu hover:text-ac" onClick={() => setShowIgn(!showIgn)}>{ign.length} ignoriert · {showIgn ? 'ausblenden' : 'anzeigen'}</button>}
        {showIgn && ign.map((t) => <div key={t.id} className="flex items-center justify-between gap-2 border-b border-bd py-2 text-sm"><span>{de(t.datum)} · {t.name} · {eur(t.betrag)}</span><button className="btn btn-s" onClick={() => setTx(t, { status: 'offen' })}>Wieder prüfen</button></div>)}
      </section>

      <section>
        <h2 className="mb-2 text-lg font-semibold">Zuletzt verbucht</h2>
        {done.length === 0 ? <Empty title="Noch keine Umsätze verbucht" text="Lade einen Kontoauszug hoch. Vorschläge werden anhand von Namen und Betrag gemacht." /> : (
          <Table>
            <thead><tr><th>Datum</th><th>Auftraggeber</th><th>Mieter</th><th className="text-right">Betrag</th><th /></tr></thead>
            <tbody>{done.map((t) => <tr key={t.id}><td>{de(t.datum)}</td><td className="text-sm">{t.name}</td><td className="text-sm">{renter(leaseOf(t.lease_id))}</td><td className="num text-right">{eur(t.betrag)}</td><td className="text-right"><button className="btn btn-s" onClick={() => undo(t)}>Rückgängig</button></td></tr>)}</tbody>
          </Table>
        )}
        {data.letters.length > 0 && (
          <details className="mt-6"><summary className="cursor-pointer font-semibold">Versendete Mahnschreiben ({data.letters.length})</summary>
            <div className="mt-2"><Table><thead><tr><th>Datum</th><th>Mieter</th><th>Stufe</th><th className="text-right">Betrag</th><th>Frist</th></tr></thead>
              <tbody>{[...data.letters].sort((a, b) => b.created_at.localeCompare(a.created_at)).map((x) => <tr key={x.id}><td>{de(x.created_at)}</td><td>{renter(leaseOf(x.lease_id))}</td><td>{STUFE[x.stufe]}</td><td className="num text-right">{eur(x.betrag)}</td><td>{de(x.frist)}</td></tr>)}</tbody></Table></div>
          </details>
        )}
        <p className="mt-4 text-sm text-mu">Briefkopf, Gebühren und Fristen stellst du unter <Link className="text-ac hover:underline" to="/einstellungen">Firma, Team und Import</Link> ein. Schreiben werden nie automatisch versendet.</p>
      </section>
    </>
  );
}
