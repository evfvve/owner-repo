import { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { sb, type CostItem, type Lease } from '../lib/supabase';
import { must, useApp } from '../lib/store';
import { daysBetween, de, eur, num, parseNum, todayISO } from '../lib/format';
import { isActive } from '../lib/rent';
import { escHtml, letterFoot, letterHead, printDocs } from '../lib/print';
import { ConfirmButton, Empty, Field, Modal, PageHeader, Pill, Table } from '../components/ui';

export const KOSTENARTEN = ['Heizung', 'Warmwasser', 'Wasser', 'Abwasser', 'Müllabfuhr', 'Grundsteuer', 'Gebäudeversicherung', 'Allgemeinstrom', 'Hausmeister', 'Straßenreinigung', 'Gartenpflege', 'Gebäudereinigung', 'Schornsteinfeger', 'Aufzug', 'Sonstige umlagefähige Kosten', 'Verwaltung (nicht umlagefähig)', 'Instandhaltung (nicht umlagefähig)'];
const SCHL = { flaeche: 'Wohnfläche', einheiten: 'Einheiten', personen: 'Personen' } as const;

function ItemForm({ it, propertyId, jahr, onClose }: { it?: CostItem; propertyId: string; jahr: number; onClose: () => void }) {
  const { org, reload, toast } = useApp();
  const [f, setF] = useState({ kostenart: it?.kostenart || 'Heizung', betrag: it ? num(it.betrag) : '', schluessel: it?.schluessel || 'flaeche', umlagefaehig: it ? it.umlagefaehig : true, notiz: it?.notiz || '' });
  const set = (k: string, v: any) => setF((o) => ({ ...o, [k]: v }));
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); const b = parseNum(f.betrag); if (b == null) return;
    const row = { kostenart: f.kostenart.trim(), betrag: b, schluessel: f.schluessel, umlagefaehig: f.umlagefaehig, notiz: f.notiz };
    try { if (it) must(await sb.from('cost_items').update(row).eq('id', it.id)); else must(await sb.from('cost_items').insert({ ...row, org_id: org!.id, property_id: propertyId, jahr })); await reload(); toast('Kostenposition gespeichert'); onClose(); }
    catch (err: any) { toast(err.message, 'err'); }
  };
  const del = async () => { try { must(await sb.from('cost_items').delete().eq('id', it!.id)); await reload(); toast('Kostenposition gelöscht'); onClose(); } catch (err: any) { toast(err.message, 'err'); } };
  return (
    <Modal title={it ? 'Kostenposition bearbeiten' : `Kostenposition ${jahr}`} onClose={onClose}>
      <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
        <Field label="Kostenart" className="sm:col-span-2"><input className="inp" list="kostenarten" value={f.kostenart} onChange={(e) => { set('kostenart', e.target.value); set('umlagefaehig', !/nicht umlagef/i.test(e.target.value)); }} required /></Field>
        <datalist id="kostenarten">{KOSTENARTEN.map((k) => <option key={k} value={k} />)}</datalist>
        <Field label="Betrag € (Jahressumme)"><input className="inp" inputMode="decimal" value={f.betrag} onChange={(e) => set('betrag', e.target.value)} required /></Field>
        <Field label="Umlageschlüssel"><select className="inp" value={f.schluessel} onChange={(e) => set('schluessel', e.target.value)}>{Object.entries(SCHL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={f.umlagefaehig} onChange={(e) => set('umlagefaehig', e.target.checked)} />Umlagefähig nach Betriebskostenverordnung</label>
        <Field label="Notiz (z. B. Rechnungsnummer)" className="sm:col-span-2"><input className="inp" value={f.notiz} onChange={(e) => set('notiz', e.target.value)} /></Field>
        <div className="flex gap-2 sm:col-span-2"><button className="btn-p">Speichern</button><button type="button" className="btn" onClick={onClose}>Abbrechen</button>{it && <ConfirmButton onConfirm={del} />}</div>
      </form>
    </Modal>
  );
}

type Row = { l: Lease; tage: number; anteile: { it: CostItem; faktor: string; betrag: number }[]; summe: number; vz: number; saldo: number; von: string; bis: string };

export function Costs() {
  const { org, data, reload, toast } = useApp();
  const props = data.properties.filter((p) => !p.archived);
  const [pid, setPid] = useState(props[0]?.id || '');
  const [jahr, setJahr] = useState(new Date().getFullYear() - 1);
  const [edit, setEdit] = useState<CostItem | 'neu' | null>(null);
  const p = data.properties.find((x) => x.id === pid);

  const calc = useMemo(() => {
    const items = data.costs.filter((c) => c.property_id === pid && c.jahr === jahr);
    const units = data.units.filter((u) => u.property_id === pid);
    const y0 = `${jahr}-01-01`, y1 = `${jahr}-12-31`, ytage = daysBetween(y0, y1) + 1;
    const fl = units.reduce((a, u) => a + (u.flaeche || 0), 0);
    const leases = data.leases.filter((l) => units.some((u) => u.id === l.unit_id) && l.beginn <= y1 && (!l.ende || l.ende >= y0));
    const span = (l: Lease) => { const von = l.beginn > y0 ? l.beginn : y0, bis = l.ende && l.ende < y1 ? l.ende : y1; return { von, bis, tage: daysBetween(von, bis) + 1 }; };
    const pTage = leases.reduce((a, l) => a + (l.personen || 0) * span(l).tage, 0);
    const uml = items.filter((i) => i.umlagefaehig);
    const rows: Row[] = leases.map((l) => {
      const u = units.find((x) => x.id === l.unit_id)!, s = span(l);
      const anteile = uml.map((it) => {
        if (it.schluessel === 'personen') { const pt = (l.personen || 0) * s.tage; return { it, faktor: `${l.personen} Pers. × ${s.tage} / ${pTage} Personentage`, betrag: pTage ? (it.betrag * pt) / pTage : 0 }; }
        const q = it.schluessel === 'flaeche' ? (fl ? (u.flaeche || 0) / fl : 0) : units.length ? 1 / units.length : 0;
        return { it, faktor: `${it.schluessel === 'flaeche' ? `${num(u.flaeche || 0, 2)} / ${num(fl, 2)} m²` : `1 / ${units.length} Einheiten`} × ${s.tage} / ${ytage} Tage`, betrag: it.betrag * q * (s.tage / ytage) };
      });
      const summe = anteile.reduce((a, x) => a + x.betrag, 0);
      const vz = Array.from({ length: 12 }, (_, i) => `${jahr}-${String(i + 1).padStart(2, '0')}`).filter((mo) => isActive(l, mo)).length * (l.nebenkosten || 0);
      return { l, tage: s.tage, anteile, summe, vz, saldo: summe - vz, von: s.von, bis: s.bis };
    });
    const umlSum = uml.reduce((a, i) => a + i.betrag, 0), verteilt = rows.reduce((a, r) => a + r.summe, 0);
    return { items, units, rows, umlSum, leer: umlSum - verteilt, nicht: items.filter((i) => !i.umlagefaehig).reduce((a, i) => a + i.betrag, 0), fl, ytage };
  }, [data, pid, jahr]);

  const copyPrev = async () => {
    const prev = data.costs.filter((c) => c.property_id === pid && c.jahr === jahr - 1);
    if (!prev.length) { toast(`Für ${jahr - 1} gibt es keine Positionen.`, 'err'); return; }
    try { must(await sb.from('cost_items').insert(prev.map((c) => ({ org_id: org!.id, property_id: pid, jahr, kostenart: c.kostenart, betrag: c.betrag, schluessel: c.schluessel, umlagefaehig: c.umlagefaehig, notiz: 'aus ' + (jahr - 1) + ' übernommen, Betrag prüfen' })))); await reload(); toast(`${prev.length} Positionen aus ${jahr - 1} übernommen`); }
    catch (e: any) { toast(e.message, 'err'); }
  };

  const doc = (r: Row) => {
    const rn = data.renters.find((x) => x.id === r.l.renter_id), u = data.units.find((x) => x.id === r.l.unit_id);
    return letterHead(org!, [rn?.name || '', rn?.anschrift || p?.strasse || '', rn?.anschrift ? '' : [p?.plz, p?.ort].filter(Boolean).join(' ')], `Betriebskostenabrechnung ${jahr}`) +
      `<p>Mietobjekt: ${escHtml(p?.name)}, ${escHtml(u?.name)}${u?.flaeche ? ` (${num(u.flaeche, 2)} m²)` : ''}<br>Abrechnungszeitraum: 01.01.${jahr} bis 31.12.${jahr} · Ihr Nutzungszeitraum: ${de(r.von)} bis ${de(r.bis)} (${r.tage} Tage)</p>
      <table><tr><th>Kostenart</th><th class="n">Gesamtkosten</th><th>Verteilung</th><th class="n">Ihr Anteil</th></tr>${r.anteile.map((a) => `<tr><td>${escHtml(a.it.kostenart)}</td><td class="n">${eur(a.it.betrag)}</td><td style="font-size:9pt">${escHtml(SCHL[a.it.schluessel])}: ${escHtml(a.faktor)}</td><td class="n">${eur(a.betrag)}</td></tr>`).join('')}
      <tr class="sum"><td colSpan="3">Summe Ihrer Betriebskosten</td><td class="n">${eur(r.summe)}</td></tr><tr><td colSpan="3">abzüglich geleisteter Vorauszahlungen</td><td class="n">− ${eur(r.vz)}</td></tr>
      <tr class="sum"><td colSpan="3">${r.saldo > 0 ? 'Nachzahlung' : 'Guthaben'}</td><td class="n">${eur(Math.abs(r.saldo))}</td></tr></table>
      <p>${r.saldo > 0 ? `Bitte überweisen Sie die Nachzahlung von ${eur(r.saldo)} innerhalb von 30 Tagen nach Zugang dieser Abrechnung.` : `Das Guthaben von ${eur(-r.saldo)} überweisen wir Ihnen in den nächsten Tagen beziehungsweise verrechnen es mit der nächsten Miete.`}</p>
      <p>Die Belege können Sie nach Absprache bei uns einsehen.</p><p>Mit freundlichen Grüßen<br><br>${escHtml(org!.absender || org!.name)}</p><p class="hint">Erstellt mit ProMieter. Vor Versand fachlich prüfen.</p>` + letterFoot(org!);
  };
  const print = (rows: Row[]) => { if (!printDocs(`Betriebskostenabrechnung ${jahr}`, rows.map(doc))) toast('Das Druckfenster wurde blockiert. Erlaube Pop-ups für diese Seite.', 'err'); };

  if (!props.length) return <><PageHeader title="Nebenkostenabrechnung" /><Empty title="Noch keine Objekte" text="Lege zuerst ein Objekt mit Einheiten und Mietverträgen an." /></>;
  const frist = `31.12.${jahr + 1}`, ueber = todayISO() > `${jahr + 1}-12-31`;
  return (
    <>
      <PageHeader title="Nebenkostenabrechnung" sub={<>Abrechnung {jahr} muss bis {frist} beim Mieter sein{ueber && <> · <span className="text-ac">Frist abgelaufen</span></>}</>}
        actions={<>
          <select className="inp w-auto" value={pid} onChange={(e) => setPid(e.target.value)} aria-label="Objekt">{props.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
          <select className="inp w-auto" value={jahr} onChange={(e) => setJahr(+e.target.value)} aria-label="Abrechnungsjahr">{Array.from({ length: 8 }, (_, i) => new Date().getFullYear() - i).map((y) => <option key={y}>{y}</option>)}</select>
        </>} />
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Kosten {jahr}</h2>
        <div className="flex gap-2">{calc.items.length === 0 && <button className="btn btn-s" onClick={copyPrev}>Positionen aus {jahr - 1} übernehmen</button>}<button className="btn-p btn-s" onClick={() => setEdit('neu')}><Plus size={14} />Kostenposition</button></div>
      </div>
      {calc.items.length === 0 ? <Empty title={`Noch keine Kosten für ${jahr}`} text="Erfasse die Jahresbeträge aus den Rechnungen, zum Beispiel Grundsteuer, Versicherung, Wasser und Müll." /> : (
        <Table>
          <thead><tr><th>Kostenart</th><th>Schlüssel</th><th className="text-right">Betrag</th><th /></tr></thead>
          <tbody>
            {calc.items.map((it) => <tr key={it.id} className="cursor-pointer hover:bg-rl/40" onClick={() => setEdit(it)}><td className="font-medium">{it.kostenart}{!it.umlagefaehig && <span className="ml-2"><Pill>nicht umlagefähig</Pill></span>}{it.notiz && <div className="text-xs font-normal text-mu">{it.notiz}</div>}</td><td>{SCHL[it.schluessel]}</td><td className="num text-right">{eur(it.betrag)}</td><td className="text-right text-xs text-mu">bearbeiten</td></tr>)}
            <tr><td className="font-semibold">Umlagefähig gesamt</td><td /><td className="num text-right font-semibold">{eur(calc.umlSum)}</td><td /></tr>
            {calc.nicht > 0 && <tr><td className="text-mu">Nicht umlagefähig (trägst du)</td><td /><td className="num text-right text-mu">{eur(calc.nicht)}</td><td /></tr>}
          </tbody>
        </Table>
      )}

      <div className="mb-2 mt-8 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Abrechnung je Mieter</h2>
        {calc.rows.length > 0 && calc.items.length > 0 && <button className="btn-p btn-s" onClick={() => print(calc.rows)}>Alle {calc.rows.length} Abrechnungen drucken</button>}
      </div>
      {calc.units.some((u) => !u.flaeche) && calc.items.some((i) => i.schluessel === 'flaeche') && <p className="mb-2 text-sm text-wa">Bei mindestens einer Einheit fehlt die Wohnfläche. Trage sie beim Objekt nach, sonst wird nach Fläche falsch verteilt.</p>}
      {calc.rows.length === 0 ? <Empty title={`Keine Mietverhältnisse in ${jahr}`} /> : (
        <Table>
          <thead><tr><th>Mieter</th><th>Einheit</th><th>Zeitraum</th><th className="text-right">Personen</th><th className="text-right">Kostenanteil</th><th className="text-right">Vorauszahlung</th><th className="text-right">Ergebnis</th><th /></tr></thead>
          <tbody>
            {calc.rows.map((r) => (
              <tr key={r.l.id}>
                <td className="font-medium">{data.renters.find((x) => x.id === r.l.renter_id)?.name}</td>
                <td>{data.units.find((x) => x.id === r.l.unit_id)?.name}</td>
                <td className="whitespace-nowrap text-sm">{de(r.von)} – {de(r.bis)}</td>
                <td className="num text-right">{r.l.personen}</td>
                <td className="num text-right">{eur(r.summe)}</td>
                <td className="num text-right">{eur(r.vz)}</td>
                <td className={`num whitespace-nowrap text-right font-semibold ${r.saldo > 0.005 ? 'text-ac' : 'text-ok'}`}>{r.saldo > 0.005 ? 'Nachzahlung ' : 'Guthaben '}{eur(Math.abs(r.saldo))}</td>
                <td className="text-right"><button className="btn btn-s" disabled={!calc.items.length} onClick={() => print([r])}>Drucken</button></td>
              </tr>
            ))}
            {Math.abs(calc.leer) > 0.005 && <tr><td colSpan={4} className="text-mu">Leerstandsanteil (trägst du)</td><td className="num text-right text-mu">{eur(calc.leer)}</td><td colSpan={3} /></tr>}
          </tbody>
        </Table>
      )}
      <p className="mt-3 text-sm text-mu">Verteilung tagesgenau nach Nutzungszeitraum. Vorauszahlungen werden aus der vereinbarten Nebenkostenvorauszahlung je Mietmonat berechnet. Die Personenzahl pflegst du im Mietvertrag. Die Abrechnung ist ein Muster und sollte vor dem Versand fachlich geprüft werden.</p>
      {edit && <ItemForm it={edit === 'neu' ? undefined : edit} propertyId={pid} jahr={jahr} onClose={() => setEdit(null)} />}
    </>
  );
}
