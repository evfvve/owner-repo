import { useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { useApp, type Data } from '../lib/store';
import { curMonth, de, eur, monthName, num, todayISO } from '../lib/format';
import { isActive, openItems, rentAt, sollAt } from '../lib/rent';
import { downloadCsv } from '../lib/csv';
import { escHtml, letterFoot, printDocs } from '../lib/print';
import { PageHeader } from '../components/ui';
import type { Org } from '../lib/supabase';

type Rep = { title: string; head: string[]; rows: (string | number)[][]; num?: number[]; sum?: (string | number)[] };
const months = (y: number) => Array.from({ length: 12 }, (_, i) => `${y}-${String(i + 1).padStart(2, '0')}`);

function build(id: string, d: Data, y: number): Rep {
  const cur = curMonth(), ul = (uid: string) => { const u = d.units.find((x) => x.id === uid), p = u && d.properties.find((x) => x.id === u.property_id); return { u, p }; };
  const rn = (rid: string) => d.renters.find((r) => r.id === rid)?.name || '';
  const kosten = (pid: string) => d.costs.filter((c) => c.property_id === pid && c.jahr === y).reduce((a, c) => a + c.betrag, 0);
  const einnahmen = (pid: string, mos: string[]) => d.payments.filter((p) => mos.includes(p.monat) && ul(d.leases.find((l) => l.id === p.lease_id)?.unit_id || '').p?.id === pid).reduce((a, p) => a + p.betrag, 0);
  switch (id) {
    case 'objekt': {
      const rows = d.properties.filter((p) => !p.archived).map((p) => { const us = d.units.filter((u) => u.property_id === p.id), act = d.leases.filter((l) => us.some((u) => u.id === l.unit_id) && isActive(l, cur)); return [p.name, p.typ, p.ort, us.length, num(us.reduce((a, u) => a + (u.flaeche || 0), 0), 1), new Set(act.map((l) => l.unit_id)).size, eur(act.reduce((a, l) => a + sollAt(l, cur, d.changes), 0)), p.kaufpreis ? eur(p.kaufpreis) : '', p.wert ? eur(p.wert) : '']; });
      return { title: 'Objektbericht', head: ['Objekt', 'Art', 'Ort', 'Einheiten', 'Fläche m²', 'vermietet', 'Soll-Miete/Monat', 'Kaufpreis', 'Wert'], rows, num: [3, 4, 5, 6, 7, 8] };
    }
    case 'miete': {
      const rows = d.leases.filter((l) => isActive(l, cur)).map((l) => { const { u, p } = ul(l.unit_id), o = openItems(l, d.payments, d.changes); return [rn(l.renter_id), `${p?.name} · ${u?.name}`, de(l.beginn), l.ende ? de(l.ende) : '', l.vertragsart, eur(rentAt(l, cur, d.changes)), eur(l.nebenkosten), eur(l.kaution), eur(o.reduce((a, x) => a + x.offen, 0))]; });
      return { title: 'Mietbericht', head: ['Mieter', 'Einheit', 'Beginn', 'Ende', 'Vertragsart', 'Kaltmiete', 'Nebenkosten', 'Kaution', 'Rückstand'], rows, num: [5, 6, 7, 8] };
    }
    case 'einnahmen': {
      const rows = months(y).map((mo) => { const pays = d.payments.filter((p) => p.monat === mo), soll = d.leases.filter((l) => isActive(l, mo)).reduce((a, l) => a + sollAt(l, mo, d.changes), 0), ist = pays.reduce((a, p) => a + p.betrag, 0); return [monthName(mo), eur(soll), eur(ist), eur(soll - ist), pays.length]; });
      const all = d.payments.filter((p) => p.monat.startsWith(String(y))).reduce((a, p) => a + p.betrag, 0);
      return { title: `Einnahmenreport ${y}`, head: ['Monat', 'Soll', 'Eingang', 'Differenz', 'Buchungen'], rows, num: [1, 2, 3, 4], sum: ['Summe', '', eur(all), '', ''] };
    }
    case 'ausgaben': {
      const rows = d.costs.filter((c) => c.jahr === y).map((c) => [d.properties.find((p) => p.id === c.property_id)?.name || '', c.kostenart, c.umlagefaehig ? 'ja' : 'nein', eur(c.betrag), c.notiz]);
      return { title: `Ausgabenreport ${y}`, head: ['Objekt', 'Kostenart', 'umlagefähig', 'Betrag', 'Notiz'], rows, num: [3], sum: ['Summe', '', '', eur(d.costs.filter((c) => c.jahr === y).reduce((a, c) => a + c.betrag, 0)), ''] };
    }
    case 'cashflow': {
      const kost = d.costs.filter((c) => c.jahr === y).reduce((a, c) => a + c.betrag, 0) / 12;
      let kum = 0;
      const rows = months(y).map((mo) => { const ein = d.payments.filter((p) => p.monat === mo).reduce((a, p) => a + p.betrag, 0), cf = ein - kost; kum += cf; return [monthName(mo), eur(ein), eur(kost), eur(cf), eur(kum)]; });
      return { title: `Cashflow ${y}`, head: ['Monat', 'Einnahmen', 'Kosten (anteilig)', 'Cashflow', 'kumuliert'], rows, num: [1, 2, 3, 4] };
    }
    case 'rendite': {
      const rows = d.properties.filter((p) => !p.archived).map((p) => { const jm = d.leases.filter((l) => isActive(l, cur) && ul(l.unit_id).p?.id === p.id).reduce((a, l) => a + rentAt(l, cur, d.changes), 0) * 12, k = kosten(p.id), ein = einnahmen(p.id, months(y)); return [p.name, p.kaufpreis ? eur(p.kaufpreis) : '–', eur(jm), p.kaufpreis ? num((jm / p.kaufpreis) * 100) + ' %' : '–', p.kaufpreis ? num(((jm - k) / p.kaufpreis) * 100) + ' %' : '–', p.kaufpreis ? num(p.kaufpreis / (jm || 1), 1) : '–', eur(ein), eur(k)]; });
      return { title: `Renditeübersicht (Kosten ${y})`, head: ['Objekt', 'Kaufpreis', 'Jahreskaltmiete', 'Bruttorendite', 'Nettorendite', 'Kaufpreisfaktor', `Einnahmen ${y}`, `Kosten ${y}`], rows, num: [1, 2, 3, 4, 5, 6, 7] };
    }
    case 'leer': {
      const rows = d.units.filter((u) => !d.leases.some((l) => l.unit_id === u.id && isActive(l, cur))).map((u) => { const p = d.properties.find((x) => x.id === u.property_id), last = d.leases.filter((l) => l.unit_id === u.id && l.ende).map((l) => l.ende!).sort().pop(); return [p?.name || '', u.name, u.flaeche ? num(u.flaeche, 1) : '', last ? de(last) : 'nie vermietet', p?.vergleichsmiete && u.flaeche ? eur(p.vergleichsmiete * u.flaeche) : '–']; });
      return { title: 'Leerstandsbericht', head: ['Objekt', 'Einheit', 'Fläche m²', 'leer seit', 'entgangene Miete/Monat'], rows, num: [2, 4] };
    }
    default: {
      const rows = d.payments.filter((p) => p.datum.startsWith(String(y))).sort((a, b) => a.datum.localeCompare(b.datum)).map((p) => { const l = d.leases.find((x) => x.id === p.lease_id), { u, pr } = { ...ul(l?.unit_id || ''), pr: ul(l?.unit_id || '').p }; return [de(p.datum), monthName(p.monat), rn(l?.renter_id || ''), `${pr?.name || ''} · ${u?.name || ''}`, p.quelle, eur(p.betrag)]; });
      return { title: `Beleg-Export Zahlungen ${y}`, head: ['Datum', 'für Monat', 'Mieter', 'Einheit', 'Quelle', 'Betrag'], rows, num: [5] };
    }
  }
}

const REPORTS: [string, string, string][] = [
  ['objekt', 'Objektbericht', 'Einheiten, Fläche, Vermietung, Soll-Miete, Kaufpreis und Wert je Objekt'],
  ['miete', 'Mietbericht', 'Laufende Mietverträge mit Miete, Kaution und Rückstand'],
  ['einnahmen', 'Einnahmenreport', 'Soll und Eingang je Monat'],
  ['ausgaben', 'Ausgabenreport', 'Erfasste Kosten aus der Nebenkostenabrechnung'],
  ['cashflow', 'Cashflow', 'Einnahmen minus anteilige Kosten je Monat, kumuliert'],
  ['rendite', 'Renditeübersicht', 'Brutto- und Nettorendite, Kaufpreisfaktor je Objekt'],
  ['leer', 'Leerstandsbericht', 'Freie Einheiten mit entgangener Miete'],
  ['belege', 'Beleg-Export', 'Alle Zahlungen des Jahres, z. B. für den Steuerberater'],
];

function printRep(r: Rep, org: Org) {
  const n = new Set(r.num || []);
  const html = `<div class="kopf"><div><h2 style="margin:0;color:#C8102E">${escHtml(r.title)}</h2><div class="hint">${escHtml(org.name)} · erstellt am ${de(todayISO())}</div></div><img src="${new URL('./logo.png', location.href).href}" alt=""></div>
    <table style="font-size:9pt;margin-top:6mm"><tr>${r.head.map((h, i) => `<th class="${n.has(i) ? 'n' : ''}">${escHtml(h)}</th>`).join('')}</tr>${r.rows.map((row) => `<tr>${row.map((c, i) => `<td class="${n.has(i) ? 'n' : ''}">${escHtml(c)}</td>`).join('')}</tr>`).join('')}${r.sum ? `<tr class="sum">${r.sum.map((c, i) => `<td class="${n.has(i) ? 'n' : ''}">${escHtml(c)}</td>`).join('')}</tr>` : ''}</table>` + letterFoot(org);
  return printDocs(r.title, [html]);
}

export function Reports() {
  const { org, data, toast } = useApp();
  const [y, setY] = useState(new Date().getFullYear());
  if (!org) return null;
  return (
    <>
      <PageHeader title="Berichte" sub="Als Excel-Datei (CSV) für den Steuerberater oder als PDF über den Druckdialog"
        actions={<select className="inp w-auto" value={y} onChange={(e) => setY(+e.target.value)} aria-label="Jahr">{Array.from({ length: 8 }, (_, i) => new Date().getFullYear() - i).map((x) => <option key={x}>{x}</option>)}</select>} />
      <div className="grid gap-3 md:grid-cols-2">
        {REPORTS.map(([id, t, d]) => { const r = build(id, data, y); return (
          <div key={id} className="card flex flex-col gap-3 p-4">
            <div className="flex items-start gap-3"><div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-rl text-ac"><BarChart3 size={18} /></div><div><div className="font-semibold">{t}</div><div className="text-sm text-mu">{d}</div><div className="mt-1 text-xs text-mu">{r.rows.length} Zeilen</div></div></div>
            <div className="mt-auto flex gap-2"><button className="btn btn-s" disabled={!r.rows.length} onClick={() => downloadCsv(`${r.title.replace(/[^\wäöüÄÖÜß -]/g, '').replace(/\s+/g, '-')}.csv`, [r.head, ...r.rows, ...(r.sum ? [r.sum] : [])])}>Excel (CSV)</button><button className="btn btn-s" disabled={!r.rows.length} onClick={() => { if (!printRep(r, org)) toast('Das Druckfenster wurde blockiert. Erlaube Pop-ups für diese Seite.', 'err'); }}>PDF</button></div>
          </div>); })}
      </div>
      <p className="mt-4 text-sm text-mu">Renditen sind Kennzahlen zur Orientierung und ersetzen keine Steuer- oder Anlageberatung.</p>
    </>
  );
}
