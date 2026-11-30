import { useState } from 'react';
import { Link } from 'react-router-dom';
import { sb } from '../lib/supabase';
import { must, useApp } from '../lib/store';
import { addMonths, curMonth, de, eur, num, parseNum, todayISO } from '../lib/format';
import type { Analysis } from '../lib/radar';
import { escHtml, letterFoot, letterHead, printDocs } from '../lib/print';
import { Empty, Field, PageHeader, Pill, Stat } from '../components/ui';
import { useRadar } from './Radar';

export function Adjust() {
  const { org, data, reload, toast } = useApp();
  const rows = useRadar();
  const [val, setVal] = useState<Record<string, { neu: string; ab: string }>>({});
  const cand = rows.filter((r) => r.ref && !r.vertrag && r.erreichbar >= 1).sort((a, b) => b.erreichbar - a.erreichbar);
  const sv = rows.filter((r) => r.vertrag);
  const none = rows.filter((r) => r.ref && !r.vertrag && r.erreichbar < 1 && r.abw >= (org?.radar_leicht || 3));
  const get = (r: Analysis) => val[r.l.id] || { neu: num(r.vorschlag), ab: r.ab };
  const set = (r: Analysis, k: 'neu' | 'ab', v: string) => setVal((o) => ({ ...o, [r.l.id]: { ...get(r), [k]: v } }));
  const renter = (r: Analysis) => data.renters.find((x) => x.id === r.l.renter_id);

  const check = (r: Analysis) => {
    const v = get(r), neu = parseNum(v.neu);
    if (!neu || neu <= r.akt) return 'Die neue Kaltmiete muss höher als die aktuelle sein.';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v.ab)) return 'Bitte ein gültiges Datum wählen.';
    if (v.ab < r.ab) return `Frühestens ab ${de(r.ab)} (Wartefrist und Zustimmungsfrist).`;
    if (neu > r.cap + 0.005) return `Über der Kappungsgrenze von ${num(r.kappung, 0)} % (max. ${eur(r.cap)}).`;
    if (neu > r.ziel + 0.005) return `Über der Vergleichsmiete (max. ${eur(r.ziel)}).`;
    return '';
  };
  const brief = (r: Analysis) => {
    const err = check(r); if (err) { toast(err, 'err'); return; }
    const v = get(r), neu = parseNum(v.neu)!, rn = renter(r), ref = r.ref!, ms = ref.mietspiegel;
    const zust = addMonths(curMonth(), 2);
    const html = letterHead(org!, [rn?.name || '', rn?.anschrift || r.p.strasse, rn?.anschrift ? '' : [r.p.plz, r.p.ort].filter(Boolean).join(' ')], 'Mieterhöhungsverlangen nach § 558 BGB') +
      `<p>Sehr geehrte Damen und Herren,</p><p>für die von Ihnen gemietete Wohnung ${escHtml(r.p.name)}, ${escHtml(r.u.name)} (${num(r.u.flaeche, 2)} m²) bitten wir Sie um Zustimmung zur Erhöhung der Nettokaltmiete auf die ortsübliche Vergleichsmiete.</p>
      <table><tr><td>Bisherige Nettokaltmiete</td><td class="n">${eur(r.akt)} (${num(r.ist)} €/m²)</td></tr><tr><td>Neue Nettokaltmiete ab ${de(v.ab)}</td><td class="n"><b>${eur(neu)}</b> (${num(neu / (r.u.flaeche || 1))} €/m²)</td></tr><tr><td>Erhöhung</td><td class="n">${eur(neu - r.akt)}</td></tr><tr><td>Nebenkostenvorauszahlung (unverändert)</td><td class="n">${eur(r.l.nebenkosten)}</td></tr></table>
      <p><b>Begründung:</b> ${ms ? `Die ortsübliche Vergleichsmiete ergibt sich aus dem Mietspiegel (${escHtml(ref.src)}). Für Ihre Wohnung weist er eine Spanne von ${num(ref.lo)} bis ${num(ref.hi)} €/m² aus. Die verlangte Miete von ${num(neu / (r.u.flaeche || 1))} €/m² liegt innerhalb dieser Spanne. Die Einordnung der Wohnung nach Lage, Größe, Ausstattung, Beschaffenheit und Baujahr ist in der Anlage erläutert.` : `[Hier drei vergleichbare Wohnungen mit Adresse, Größe und Nettokaltmiete pro m² angeben oder auf ein Sachverständigengutachten verweisen. Angebotsmieten aus Portalen reichen als Begründung nicht aus.]`}</p>
      <p>Die Miete ist seit mindestens 15 Monaten unverändert. Die Kappungsgrenze von ${num(r.kappung, 0)} % innerhalb von drei Jahren ist eingehalten (Miete vor drei Jahren: ${eur(r.basis)}, Obergrenze: ${eur(r.cap)}).</p>
      <p>Bitte stimmen Sie der Erhöhung bis zum Ende des Monats ${escHtml(new Date(zust + '-15').toLocaleDateString('de-DE', { month: 'long', year: 'numeric' }))} schriftlich zu. Die erhöhte Miete ist ab dem ${de(v.ab)} zu zahlen.</p>
      <p>Mit freundlichen Grüßen<br><br>${escHtml(org!.absender || org!.name)}</p><p>Zustimmung des Mieters: Ich/Wir stimme(n) der Erhöhung der Nettokaltmiete auf ${eur(neu)} ab ${de(v.ab)} zu.<br><br>________________________ Ort, Datum &nbsp;&nbsp; ________________________ Unterschrift</p>
      <p class="hint">Muster aus ProMieter. Vor Versand fachlich bzw. rechtlich prüfen lassen. Formvorschriften (Textform, Zugang bei allen Mietern) beachten.</p>` + letterFoot(org!);
    if (!printDocs('Mieterhöhungsverlangen', [html])) toast('Das Druckfenster wurde blockiert. Erlaube Pop-ups für diese Seite.', 'err');
  };
  const eintragen = async (r: Analysis) => {
    const err = check(r); if (err) { toast(err, 'err'); return; }
    const v = get(r);
    try { must(await sb.from('rent_changes').insert({ org_id: org!.id, lease_id: r.l.id, ab: v.ab, kaltmiete: parseNum(v.neu) })); await reload(); toast(`Mieterhöhung für ${renter(r)?.name} eingetragen`); }
    catch (e: any) { toast(e.message, 'err'); }
  };

  if (!org) return null;
  return (
    <>
      <PageHeader title="Mietanpassungen" sub="Wohnungen, bei denen eine Erhöhung nach § 558 BGB rechnerisch möglich ist" />
      <div className="mb-4 rounded-xl border-l-4 border-ac bg-rl px-4 py-3 text-sm">Ein niedrigerer Mietpreis als die Vergleichsmiete bedeutet nicht automatisch, dass die Miete erhöht werden darf. ProMieter prüft Wartefrist, Kappungsgrenze und Vertragsart. Mietpreisbremse, Modernisierung und Sonderfälle prüft es nicht. Lass jede Erhöhung vorab rechtlich prüfen.</div>
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3">
        <Stat label="Möglich" value={cand.length} hint="Wohnungen mit Spielraum" tone={cand.length ? 'ok' : undefined} />
        <Stat label="Mehrertrag" value={eur(cand.reduce((a, r) => a + r.erreichbar, 0) * 12)} hint="pro Jahr, wenn alle umgesetzt werden" />
        <Stat label="Ausgeschöpft" value={none.length} hint="unter Vergleich, aber gerade kein Spielraum" />
      </div>
      {cand.length === 0 ? <Empty title="Aktuell keine Mietanpassung möglich" text="Entweder liegen die Mieten auf Vergleichsniveau, Wartefristen laufen oder es fehlen Vergleichsdaten im MietRadar." action={<Link className="btn" to="/mietradar">Zum MietRadar</Link>} /> : (
        <div className="flex flex-col gap-3">
          {cand.map((r) => { const v = get(r), e = check(r); return (
            <div key={r.l.id} className="card p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div><div className="font-semibold">{renter(r)?.name}</div><div className="text-sm text-mu">{r.p.name} · {r.u.name} · {num(r.u.flaeche, 1)} m²</div></div>
                <div className="flex gap-2"><Pill tone={r.ref!.mietspiegel ? 'ok' : 'wa'}>{r.ref!.mietspiegel ? 'Mietspiegel' : 'kein Mietspiegel'}</Pill>{r.wartefrist && <Pill tone="wa">Wartefrist</Pill>}</div>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3 text-sm md:grid-cols-5">
                <div><div className="text-xs text-mu">Aktuell</div><div className="num font-semibold">{eur(r.akt)}</div><div className="num text-xs text-mu">{num(r.ist)} €/m²</div></div>
                <div><div className="text-xs text-mu">Vergleichsmiete</div><div className="num font-semibold">{eur(r.ziel)}</div><div className="num text-xs text-mu">{num(r.ref!.v)} €/m²</div></div>
                <div><div className="text-xs text-mu">Kappungsgrenze {num(r.kappung, 0)} %</div><div className="num font-semibold">{eur(r.cap)}</div><div className="num text-xs text-mu">Basis {eur(r.basis)}</div></div>
                <div><div className="text-xs text-mu">Erreichbar</div><div className="num font-semibold text-ok">+{eur(r.erreichbar)}</div><div className="num text-xs text-mu">{eur(r.erreichbar * 12)} / Jahr</div></div>
                <div><div className="text-xs text-mu">Frühestens ab</div><div className="font-semibold">{de(r.ab)}</div></div>
              </div>
              <div className="mt-3 flex flex-wrap items-end gap-2">
                <Field label="Neue Kaltmiete €"><input className="inp w-36" inputMode="decimal" value={v.neu} onChange={(ev) => set(r, 'neu', ev.target.value)} /></Field>
                <Field label="Gültig ab"><input className="inp w-44" type="date" value={v.ab} min={r.ab} onChange={(ev) => set(r, 'ab', ev.target.value)} /></Field>
                <button className="btn-p" onClick={() => brief(r)} disabled={!!e}>Mieterhöhungsverlangen (PDF)</button>
                <button className="btn" onClick={() => eintragen(r)} disabled={!!e}>Als vereinbart eintragen</button>
              </div>
              {e && <p className="mt-2 text-sm text-ac">{e}</p>}
            </div>); })}
        </div>
      )}
      {sv.length > 0 && <>
        <h2 className="mb-2 mt-8 text-lg font-semibold">Staffel- und Indexmieten</h2>
        <p className="mb-2 text-sm text-mu">Hier ist eine Erhöhung nach § 558 BGB ausgeschlossen. Anpassungen richten sich nach der Klausel im Vertrag (§ 557a bzw. § 557b BGB).</p>
        <div className="card divide-y divide-bd">{sv.map((r) => <div key={r.l.id} className="flex flex-wrap justify-between gap-2 px-4 py-3 text-sm"><span>{renter(r)?.name} · {r.p.name} · {r.u.name}</span><span><Pill>{r.vertrag}</Pill> {eur(r.akt)}</span></div>)}</div>
      </>}
      <p className="mt-6 text-xs text-mu">Stand {de(todayISO())}. Wartefrist: 15 Monate seit Mietbeginn bzw. letzter Erhöhung, Wirksamkeit frühestens ab dem dritten Monat nach Zugang des Verlangens.</p>
    </>
  );
}
