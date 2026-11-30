import { useEffect, useRef, useState } from 'react';
import { Paperclip, Send, Sparkles, Trash2 } from 'lucide-react';
import { SUPABASE_URL } from '../lib/supabase';
import { useApp, type Data } from '../lib/store';
import { addMonths, curMonth, todayISO } from '../lib/format';
import { isActive, openItems, rentAt, sollAt } from '../lib/rent';
import { PageHeader } from '../components/ui';
import { useRadar } from './Radar';
import type { Analysis } from '../lib/radar';

type Turn = { role: 'user' | 'assistant'; content: string; doc?: string; error?: boolean };

const QUICK = [
  'Wer ist mit der Miete im Rückstand, und was sollte ich als Nächstes tun?',
  'Fasse meine Einnahmen und Ausgaben der letzten 12 Monate zusammen.',
  'Welche Fristen und Aufgaben stehen in den nächsten 30 Tagen an?',
  'Welche Wohnungen vermiete ich aktuell zu günstig?',
  'Formuliere eine freundliche Zahlungserinnerung für den größten Rückstand.',
  'Bereite die Nebenkostenabrechnung des Vorjahres vor: Was fehlt noch?',
];

/** Kompakte Zusammenfassung der Firmendaten für den Assistenten (keine Telefonnummern, keine Bankdaten) */
function buildContext(d: Data, radar: Analysis[]) {
  const t = todayISO(), cur = curMonth(), months = Array.from({ length: 12 }, (_, i) => addMonths(cur, i - 11));
  const unitOf = (id: string) => { const u = d.units.find((x) => x.id === id), p = u && d.properties.find((x) => x.id === u.property_id); return { u, p }; };
  return {
    heute: t,
    objekte: d.properties.filter((p) => !p.archived).map((p) => ({ name: p.name, art: p.typ, ort: p.ort, baujahr: p.baujahr, kaufpreis: p.kaufpreis, einheiten: d.units.filter((u) => u.property_id === p.id).map((u) => ({ name: u.name, flaeche: u.flaeche, zimmer: u.zimmer })) })),
    mietvertraege: d.leases.filter((l) => isActive(l, cur) || (l.ende && l.ende >= addMonths(cur, -12) + '-01')).map((l) => {
      const { u, p } = unitOf(l.unit_id), o = openItems(l, d.payments, d.changes);
      return { mieter: d.renters.find((r) => r.id === l.renter_id)?.name, einheit: `${p?.name} · ${u?.name}`, beginn: l.beginn, ende: l.ende, vertragsart: l.vertragsart, kaltmiete_aktuell: rentAt(l, cur, d.changes), nebenkosten: l.nebenkosten, kaution: l.kaution, personen: l.personen, mahnstufe: l.mahnstufe, offene_monate: o.map((x) => ({ monat: x.mo, offen: +x.offen.toFixed(2) })) };
    }),
    einnahmen_je_monat: months.map((mo) => ({ monat: mo, soll: +d.leases.filter((l) => isActive(l, mo)).reduce((a, l) => a + sollAt(l, mo, d.changes), 0).toFixed(2), eingang: +d.payments.filter((p) => p.monat === mo).reduce((a, p) => a + p.betrag, 0).toFixed(2) })),
    kosten: d.costs.filter((c) => c.jahr >= +cur.slice(0, 4) - 2).map((c) => ({ objekt: d.properties.find((p) => p.id === c.property_id)?.name, jahr: c.jahr, kostenart: c.kostenart, betrag: c.betrag, schluessel: c.schluessel, umlagefaehig: c.umlagefaehig })),
    offene_vorgaenge: d.tasks.filter((x) => x.status !== 'Erledigt').map((x) => ({ titel: x.titel, art: x.typ, prio: x.prio, faellig: x.faellig, objekt: d.properties.find((p) => p.id === x.property_id)?.name })),
    zaehler: d.meters.filter((m) => m.aktiv).map((m) => { const r = d.readings.filter((x) => x.meter_id === m.id).sort((a, b) => b.datum.localeCompare(a.datum)); return { art: m.art, nummer: m.nummer, letzte_ablesung: r[0]?.datum, stand: r[0]?.stand }; }),
    mietradar: radar.filter((r) => r.ref).map((r) => ({ einheit: `${r.p.name} · ${r.u.name}`, ist_m2: +r.ist.toFixed(2), vergleich_m2: +r.ref!.v.toFixed(2), quelle: r.ref!.src, mietspiegel: r.ref!.mietspiegel, abweichung_prozent: +r.abw.toFixed(1), rechtlich_erreichbar_monat: Math.round(r.erreichbar), fruehestens: r.vertrag ? null : r.ab })),
    dokumente: d.docs.filter((x) => !x.archived).slice(-50).map((x) => ({ name: x.name, kategorie: x.kategorie })),
  };
}

/** Sehr einfaches, sicheres Markdown: Überschriften, Listen, fett. Text wird nie als HTML eingefügt. */
function Md({ text }: { text: string }) {
  const lines = text.split('\n');
  const inline = (s: string, k: number) => s.split(/(\*\*[^*]+\*\*)/g).map((p, i) => (p.startsWith('**') && p.endsWith('**') ? <b key={k + '-' + i}>{p.slice(2, -2)}</b> : <span key={k + '-' + i}>{p}</span>));
  return <div className="space-y-1.5 text-[15px] leading-relaxed">{lines.map((l, i) => {
    if (/^#{1,4}\s/.test(l)) return <div key={i} className="pt-1 font-semibold">{inline(l.replace(/^#+\s/, ''), i)}</div>;
    if (/^\s*[-*]\s/.test(l)) return <div key={i} className="flex gap-2 pl-1"><span className="text-ac">•</span><span>{inline(l.replace(/^\s*[-*]\s/, ''), i)}</span></div>;
    if (/^\s*\d+\.\s/.test(l)) return <div key={i} className="pl-1">{inline(l, i)}</div>;
    if (!l.trim()) return <div key={i} className="h-1" />;
    return <div key={i}>{inline(l, i)}</div>;
  })}</div>;
}

export function Assistant() {
  const { org, data, session } = useApp();
  const radar = useRadar();
  const [turns, setTurns] = useState<Turn[]>(() => { try { return JSON.parse(sessionStorage.getItem('pm-ki') || '[]'); } catch { return []; } });
  const [input, setInput] = useState('');
  const [doc, setDoc] = useState('');
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { try { sessionStorage.setItem('pm-ki', JSON.stringify(turns.slice(-40))); } catch { /* egal */ } end.current?.scrollIntoView({ behavior: 'smooth' }); }, [turns]);
  const allowed = data.kiAllowed.length > 0;

  const ask = async (q: string) => {
    const text = q.trim(); if (!text || busy || !org || !session) return;
    const next: Turn[] = [...turns, { role: 'user', content: text, doc: doc ? data.docs.find((d) => d.id === doc)?.name : undefined }];
    setTurns(next); setInput(''); setBusy(true);
    try {
      const r = await fetch(`${SUPABASE_URL}/functions/v1/ki-assistent`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ org_id: org.id, document_id: doc || undefined, context: buildContext(data, radar), messages: next.filter((x) => !x.error).map(({ role, content }) => ({ role, content })) }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setTurns((t) => [...t, { role: 'assistant', content: j.message || 'Der Assistent ist gerade nicht erreichbar. Bitte später erneut versuchen.', error: true }]);
      else setTurns((t) => [...t, { role: 'assistant', content: j.text + (j.truncated ? '\n\n(Die Antwort wurde gekürzt.)' : '') }]);
      setDoc('');
    } catch {
      setTurns((t) => [...t, { role: 'assistant', content: 'Keine Verbindung zum Assistenten. Prüfe deine Internetverbindung.', error: true }]);
    }
    setBusy(false);
  };
  const followUps = ['Erkläre das genauer.', 'Formuliere daraus ein Schreiben an den Mieter.', 'Was sollte ich zuerst erledigen?'];
  const docs = data.docs.filter((d) => !d.archived && /pdf|image\/(png|jpeg|webp|gif)|text\//.test(d.mime || '')).sort((a, b) => b.created_at.localeCompare(a.created_at));

  return (
    <>
      <PageHeader title="ProMieter AI" sub="Fragen zu deinem Bestand, Analysen, Briefentwürfe und Dokumente auslesen" actions={turns.length ? <button className="btn" onClick={() => setTurns([])}><Trash2 size={15} />Neues Gespräch</button> : undefined} />
      {!allowed && <div className="mb-4 rounded-xl border-l-4 border-wa bg-wa/10 px-4 py-3 text-sm">Der KI-Assistent ist für diese Firma noch nicht freigeschaltet. Die Freischaltung schützt davor, dass fremde Konten auf deine Kosten den Assistenten nutzen.</div>}
      <div className="card flex min-h-[60vh] flex-col p-4">
        <div className="flex flex-1 flex-col gap-4 overflow-auto pb-2" aria-live="polite">
          {turns.length === 0 && (
            <div className="m-auto max-w-2xl text-center">
              <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-rl text-ac"><Sparkles size={22} /></div>
              <h2 className="text-lg font-semibold">Wobei kann ich helfen?</h2>
              <p className="mb-4 text-sm text-mu">Ich sehe deine Objekte, Mietverträge, Zahlungen, Kosten, Vorgänge, Zähler und das MietRadar. Ich führe nichts selbst aus, ich analysiere und formuliere Entwürfe.</p>
              <div className="grid gap-2 sm:grid-cols-2">{QUICK.map((q) => <button key={q} className="btn justify-start text-left" disabled={busy} onClick={() => ask(q)}>{q}</button>)}</div>
            </div>
          )}
          {turns.map((t, i) => (
            <div key={i} className={`max-w-[88%] rounded-2xl px-4 py-3 ${t.role === 'user' ? 'self-end bg-rl' : t.error ? 'self-start border border-ac/40 bg-ac/5 text-ac' : 'self-start border border-bd bg-bg'}`}>
              {t.doc && <div className="mb-1 flex items-center gap-1 text-xs text-mu"><Paperclip size={12} />{t.doc}</div>}
              {t.role === 'assistant' && !t.error ? <Md text={t.content} /> : <div className="whitespace-pre-wrap">{t.content}</div>}
            </div>
          ))}
          {busy && <div className="self-start rounded-2xl border border-bd bg-bg px-4 py-3 text-sm text-mu">ProMieter AI denkt nach …</div>}
          <div ref={end} />
        </div>
        {turns.length > 0 && !busy && turns[turns.length - 1].role === 'assistant' && !turns[turns.length - 1].error && <div className="mb-2 flex flex-wrap gap-2">{followUps.map((f) => <button key={f} className="btn btn-s" onClick={() => ask(f)}>{f}</button>)}</div>}
        <form className="flex flex-col gap-2 border-t border-bd pt-3" onSubmit={(e) => { e.preventDefault(); ask(input); }}>
          <div className="flex items-center gap-2">
            <Paperclip size={16} className="shrink-0 text-mu" />
            <select className="inp py-1.5 text-sm" value={doc} onChange={(e) => setDoc(e.target.value)} aria-label="Dokument anhängen">
              <option value="">Kein Dokument anhängen</option>
              {docs.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </div>
          <div className="flex items-end gap-2">
            <label className="flex-1"><span className="sr-only">Frage</span><textarea className="inp min-h-[56px]" value={input} onChange={(e) => setInput(e.target.value)} placeholder={doc ? 'Was soll ich mit dem Dokument machen? z. B. „Fasse den Mietvertrag zusammen“' : 'Frag zu deinem Bestand …'} maxLength={4000} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask(input); } }} /></label>
            <button className="btn-p" disabled={busy || !input.trim()}><Send size={15} />Senden</button>
          </div>
          <p className="text-xs text-mu">Antworten sind Entwürfe und keine Rechts- oder Steuerberatung. Bitte prüfe Zahlen und Schreiben, bevor du sie verwendest. Telefonnummern und Bankdaten werden nicht übermittelt.</p>
        </form>
      </div>
    </>
  );
}
