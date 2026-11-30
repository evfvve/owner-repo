import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Lease, Org, Property, Renter, Unit } from '../lib/supabase';
import { useApp } from '../lib/store';
import { curMonth, de, eur, num, todayISO } from '../lib/format';
import { rentAt } from '../lib/rent';
import { escHtml, letterFoot, letterHead, printDocs } from '../lib/print';
import { Field, PageHeader } from '../components/ui';
import { useUnitLabel } from './Renters';

type Ctx = { org: Org; r?: Renter; l?: Lease; u?: Unit; p?: Property };
type Tpl = { id: string; name: string; muster: boolean; needsLease: boolean; titel: (c: Ctx) => string; text: (c: Ctx) => string };

const adr = (c: Ctx) => [c.p?.strasse, [c.p?.plz, c.p?.ort].filter(Boolean).join(' ')].filter(Boolean).join(', ');
const objekt = (c: Ctx) => `${c.p?.name || '[Objekt]'}, ${c.u?.name || '[Einheit]'}${c.u?.flaeche ? `, ca. ${num(c.u.flaeche, 2)} m² Wohnfläche` : ''}${c.u?.zimmer ? `, ${String(c.u.zimmer).replace('.', ',')} Zimmer` : ''} (${adr(c) || '[Adresse]'})`;
const miete = (c: Ctx) => { const k = c.l ? rentAt(c.l, curMonth(), []) : 0; return `Nettokaltmiete: ${eur(c.l ? k : 0)}\nVorauszahlung auf die Betriebskosten: ${eur(c.l?.nebenkosten)}\nGesamtmiete monatlich: ${eur((c.l ? k : 0) + (c.l?.nebenkosten || 0))}`; };
const parteien = (c: Ctx) => `zwischen\n${c.org.absender || c.org.name}\n– im Folgenden „Vermieter“ –\n\nund\n${c.r?.name || '[Mieter]'}\n– im Folgenden „Mieter“ –`;

const VERTRAG = (art: string, extra: string) => (c: Ctx) => `${parteien(c)}

§ 1 Mietsache
Vermietet wird ${art === 'Garage' ? 'der Stellplatz bzw. die Garage' : art === 'Gewerbe' ? 'die Gewerbefläche' : 'die Wohnung'}: ${objekt(c)}.

§ 2 Mietzeit
Das Mietverhältnis beginnt am ${de(c.l?.beginn)} und läuft ${c.l?.ende ? `bis zum ${de(c.l.ende)}` : 'auf unbestimmte Zeit'}.${art === 'Wohnung' ? ' Für die Kündigung gelten die gesetzlichen Fristen.' : ''}

§ 3 Miete
${miete(c)}
Die Miete ist monatlich im Voraus, spätestens am ${c.org.faellig_tag}. Werktag des Monats, auf folgendes Konto zu zahlen:
${c.org.bankverbindung || '[Bankverbindung]'}
${c.l?.vertragsart === 'Staffelmiete' ? '\nEs gilt eine Staffelmiete nach § 557a BGB. [Staffeln mit Datum und Betrag eintragen.]\n' : c.l?.vertragsart === 'Indexmiete' ? '\nEs gilt eine Indexmiete nach § 557b BGB auf Basis des Verbraucherpreisindex für Deutschland. [Ausgangsindex eintragen.]\n' : ''}
§ 4 Betriebskosten
Der Mieter trägt die Betriebskosten im Sinne der Betriebskostenverordnung. Über die Vorauszahlungen wird jährlich abgerechnet.

§ 5 Kaution
Der Mieter leistet eine Sicherheit von ${eur(c.l?.kaution)}.${art === 'Wohnung' ? ' Sie darf drei Nettokaltmieten nicht übersteigen und kann in drei gleichen monatlichen Raten gezahlt werden.' : ''}
${extra}
§ ${art === 'Wohnung' ? '8' : '7'} Schlussbestimmungen
Änderungen und Ergänzungen dieses Vertrages bedürfen der Textform. Sollte eine Bestimmung unwirksam sein, bleibt der Vertrag im Übrigen wirksam.


${c.org.ort || '[Ort]'}, den ${de(todayISO())}


______________________________          ______________________________
Vermieter                                Mieter`;

const TPL: Tpl[] = [
  { id: 'wohn', name: 'Wohnraummietvertrag', muster: true, needsLease: true, titel: () => 'Mietvertrag über Wohnraum', text: VERTRAG('Wohnung', `
§ 6 Schönheitsreparaturen und Kleinreparaturen
[Regelung bitte fachlich prüfen lassen; viele Formularklauseln sind unwirksam.]

§ 7 Tierhaltung, Untervermietung
Die Untervermietung bedarf der Erlaubnis des Vermieters. [Regelung zur Tierhaltung ergänzen.]
`) },
  { id: 'gewerbe', name: 'Gewerbemietvertrag', muster: true, needsLease: true, titel: () => 'Mietvertrag über Gewerberäume', text: VERTRAG('Gewerbe', `
§ 6 Nutzungszweck, Umsatzsteuer
Die Räume werden zum Betrieb von [Nutzungszweck] vermietet. [Option zur Umsatzsteuer und Wertsicherung prüfen.]
`) },
  { id: 'garage', name: 'Garagen- und Stellplatzmietvertrag', muster: true, needsLease: true, titel: () => 'Mietvertrag über eine Garage bzw. einen Stellplatz', text: VERTRAG('Garage', `
§ 6 Nutzung
Die Garage bzw. der Stellplatz dient ausschließlich dem Abstellen von Fahrzeugen. Die Kündigungsfrist beträgt drei Monate zum Monatsende.
`) },
  { id: 'kbest', name: 'Bestätigung einer Kündigung durch den Mieter', muster: false, needsLease: true, titel: () => 'Bestätigung Ihrer Kündigung', text: (c) => `Sehr geehrte Damen und Herren,

wir bestätigen den Eingang Ihrer Kündigung für die Mietsache ${objekt(c)}.

Das Mietverhältnis endet am ${c.l?.ende ? de(c.l.ende) : '[Datum]'}. Bitte vereinbaren Sie rechtzeitig einen Termin für die Wohnungsübergabe und die Ablesung der Zähler.

Über die Kaution von ${eur(c.l?.kaution)} rechnen wir nach Rückgabe der Mietsache und Vorliegen der letzten Betriebskostenabrechnung ab.

Mit freundlichen Grüßen

${c.org.absender || c.org.name}` },
  { id: 'kvm', name: 'Kündigung durch den Vermieter', muster: true, needsLease: true, titel: () => 'Kündigung des Mietverhältnisses', text: (c) => `Sehr geehrte Damen und Herren,

hiermit kündigen wir das Mietverhältnis über die Mietsache ${objekt(c)} ordentlich zum [Datum unter Beachtung der Kündigungsfrist nach § 573c BGB].

Begründung (berechtigtes Interesse nach § 573 BGB):
[Kündigungsgrund konkret darlegen, z. B. Eigenbedarf mit Person und Grund.]

Wir weisen Sie darauf hin, dass Sie der Kündigung nach §§ 574 bis 574b BGB widersprechen können. Der Widerspruch ist schriftlich zu erklären und muss uns spätestens zwei Monate vor Beendigung des Mietverhältnisses zugehen.

Mit freundlichen Grüßen

${c.org.absender || c.org.name}` },
  { id: 'info', name: 'Mieteranschreiben', muster: false, needsLease: false, titel: () => 'Information zu Ihrer Wohnung', text: (c) => `Sehr geehrte Damen und Herren,

[Text]

Bei Fragen erreichen Sie uns unter den unten genannten Kontaktdaten.

Mit freundlichen Grüßen

${c.org.absender || c.org.name}` },
  { id: 'frei', name: 'Individueller Brief', muster: false, needsLease: false, titel: () => '[Betreff]', text: (c) => `Sehr geehrte Damen und Herren,



Mit freundlichen Grüßen

${c.org.absender || c.org.name}` },
];

export function Letters() {
  const { org, data, toast } = useApp();
  const unitLabel = useUnitLabel();
  const [tid, setTid] = useState('wohn');
  const [lid, setLid] = useState('');
  const [rid, setRid] = useState('');
  const t = TPL.find((x) => x.id === tid)!;
  const ctx = useMemo<Ctx | null>(() => {
    if (!org) return null;
    const l = data.leases.find((x) => x.id === lid), r = data.renters.find((x) => x.id === (l?.renter_id || rid)), u = l && data.units.find((x) => x.id === l.unit_id), p = u && data.properties.find((x) => x.id === u.property_id);
    return { org, l, r, u, p };
  }, [org, data, lid, rid]);
  const [titel, setTitel] = useState(''); const [text, setText] = useState('');
  useEffect(() => { if (ctx) { setTitel(t.titel(ctx)); setText(t.text(ctx)); } }, [tid, lid, rid, ctx?.org.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!org || !ctx) return null;
  const print = () => {
    const body = escHtml(text).split(/\n{2,}/).map((p) => `<p>${p.replace(/\n/g, '<br>').replace(/^(§ \d+[^<]*)/, '<b>$1</b>')}</p>`).join('');
    const isVertrag = ['wohn', 'gewerbe', 'garage'].includes(tid);
    const html = (isVertrag ? `<div class="kopf"><div class="kt">${escHtml(org.briefkopf || org.absender || org.name)}</div><img src="${new URL('./logo.png', location.href).href}" alt=""></div><h2 style="margin-top:10mm">${escHtml(titel)}</h2>`
      : letterHead(org, [ctx.r?.name || '', ctx.r?.anschrift || ctx.p?.strasse || '', ctx.r?.anschrift ? '' : [ctx.p?.plz, ctx.p?.ort].filter(Boolean).join(' ')], titel)) + body +
      (t.muster ? '<p class="hint">Muster aus ProMieter. Vor Verwendung fachlich bzw. rechtlich prüfen lassen.</p>' : '') + letterFoot(org);
    if (!printDocs(titel, [html])) toast('Das Druckfenster wurde blockiert. Erlaube Pop-ups für diese Seite.', 'err');
  };
  return (
    <>
      <PageHeader title="Mietverträge und Briefe" sub="Vorlage wählen, Mieter wählen, Text prüfen und anpassen, dann drucken oder als PDF sichern" />
      <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
        <div className="flex flex-col gap-3">
          <div className="card p-2">{TPL.map((x) => <button key={x.id} onClick={() => setTid(x.id)} className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-sm ${tid === x.id ? 'bg-rl font-semibold text-ac' : 'hover:bg-rl/50'}`}>{x.name}{x.muster && <span className="text-[10px] font-semibold uppercase tracking-wide text-mu">Muster</span>}</button>)}</div>
          <div className="card p-4 text-sm text-mu">Zahlungserinnerungen und Mahnungen erstellst du unter <Link className="text-ac hover:underline" to="/bank">Bankumsätze und Mahnwesen</Link>, Mieterhöhungen unter <Link className="text-ac hover:underline" to="/mietanpassungen">Mietanpassungen</Link>.</div>
        </div>
        <div className="card p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            {t.needsLease ? (
              <Field label="Mietvertrag" className="sm:col-span-2"><select className="inp" value={lid} onChange={(e) => setLid(e.target.value)}><option value="">– Mietvertrag wählen –</option>{data.leases.map((l) => <option key={l.id} value={l.id}>{data.renters.find((r) => r.id === l.renter_id)?.name} · {unitLabel(l.unit_id)}</option>)}</select></Field>
            ) : (
              <Field label="Empfänger" className="sm:col-span-2"><select className="inp" value={rid} onChange={(e) => { setRid(e.target.value); setLid(data.leases.find((l) => l.renter_id === e.target.value)?.id || ''); }}><option value="">– Mieter wählen –</option>{data.renters.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></Field>
            )}
            <Field label="Überschrift" className="sm:col-span-2"><input className="inp" value={titel} onChange={(e) => setTitel(e.target.value)} /></Field>
            <Field label="Text (frei bearbeitbar)" className="sm:col-span-2"><textarea className="inp min-h-[420px] font-mono text-[13px] leading-relaxed" value={text} onChange={(e) => setText(e.target.value)} /></Field>
          </div>
          {t.muster && <p className="mt-2 text-sm text-wa">Dies ist ein Muster. Rechtliche Vorlagen vor dem produktiven Einsatz fachlich prüfen lassen.</p>}
          <div className="mt-3 flex flex-wrap gap-2"><button className="btn-p" onClick={print} disabled={t.needsLease && !lid}>Drucken / als PDF sichern</button><button className="btn" onClick={() => { setTitel(t.titel(ctx)); setText(t.text(ctx)); }}>Text zurücksetzen</button></div>
          {t.needsLease && !lid && <p className="mt-2 text-sm text-mu">Wähle zuerst einen Mietvertrag, damit die Daten eingesetzt werden.</p>}
        </div>
      </div>
    </>
  );
}
