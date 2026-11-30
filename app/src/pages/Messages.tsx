import { useEffect, useMemo, useState } from 'react';
import { Copy, Send } from 'lucide-react';
import { sb, type PortalMessage } from '../lib/supabase';
import { must, useApp } from '../lib/store';
import { addDays, todayISO } from '../lib/format';
import { Empty, PageHeader, Pill } from '../components/ui';
import { useUnitLabel } from './Renters';

export const PORTAL_URL = new URL('../', location.href.split('#')[0]).href;
const dt = (v: string) => new Date(v).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/** Freigeschaltet: E-Mail eingetragen, Mieter nicht archiviert, Vertrag läuft heute */
export function usePortalAccess() {
  const { data } = useApp();
  const t = todayISO();
  return data.renters.filter((r) => r.email && !r.archived && data.leases.some((l) => l.renter_id === r.id && l.beginn <= t && (!l.ende || l.ende >= t)));
}

function Photo({ path }: { path: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => { let on = true; sb.storage.from('fotos').createSignedUrl(path, 3600).then((r) => { if (!on) return; if (r.data) setUrl(r.data.signedUrl); else setErr(true); }); return () => { on = false; }; }, [path]);
  if (err) return <div className="text-xs text-mu">Foto konnte nicht geladen werden.</div>;
  if (!url) return <div className="mt-2 h-40 w-56 animate-pulse rounded-xl bg-bd/50" />;
  return <a href={url} target="_blank" rel="noopener noreferrer"><img src={url} alt="Foto zur Schadensmeldung" className="mt-2 max-h-64 rounded-xl border border-bd" /></a>;
}

export function Messages() {
  const { org, data, reload, toast } = useApp();
  const unitLabel = useUnitLabel();
  const access = usePortalAccess();
  const [sel, setSel] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<'alle' | 'ungelesen' | 'schaden'>('alle');

  const threads = useMemo(() => {
    const by: Record<string, PortalMessage[]> = {};
    data.messages.forEach((m) => { (by[m.renter_id] = by[m.renter_id] || []).push(m); });
    return Object.entries(by).map(([rid, ms]) => {
      ms.sort((a, b) => a.created_at.localeCompare(b.created_at));
      const r = data.renters.find((x) => x.id === rid), l = data.leases.filter((x) => x.renter_id === rid).sort((a, b) => b.beginn.localeCompare(a.beginn))[0];
      return { rid, r, unit: l ? unitLabel(l.unit_id) : '', ms, last: ms[ms.length - 1], unread: ms.filter((m) => m.sender === 'mieter' && !m.gelesen).length, schaden: ms.some((m) => m.kategorie === 'Schaden' && !m.vorgang) };
    }).filter((t) => filter === 'alle' || (filter === 'ungelesen' ? t.unread : t.schaden)).sort((a, b) => b.last.created_at.localeCompare(a.last.created_at));
  }, [data, filter, unitLabel]);
  const cur = threads.find((t) => t.rid === sel) || null;

  // Beim Öffnen als gelesen markieren
  useEffect(() => {
    if (!cur || !cur.unread) return;
    sb.from('messages').update({ gelesen: true }).eq('renter_id', cur.rid).eq('sender', 'mieter').eq('gelesen', false).then(({ error }) => { if (!error) reload(); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cur?.rid, cur?.unread]);

  const send = async () => {
    const t = text.trim(); if (!t || !cur || !org) return;
    if (t.length > 4000) { toast('Die Antwort ist zu lang (höchstens 4000 Zeichen).', 'err'); return; }
    setBusy(true);
    try { must(await sb.from('messages').insert({ org_id: org.id, renter_id: cur.rid, sender: 'vermieter', kategorie: 'Nachricht', body: t, synced: true, gelesen: true })); setText(''); await reload(); toast('Antwort gesendet. Sie ist sofort im Portal sichtbar.'); }
    catch (e: any) { toast('Senden fehlgeschlagen: ' + e.message, 'err'); }
    setBusy(false);
  };
  const toTask = async (m: PortalMessage) => {
    if (!org) return;
    const l = data.leases.find((x) => x.renter_id === m.renter_id), u = l && data.units.find((x) => x.id === l.unit_id);
    try {
      must(await sb.from('tasks').insert({ org_id: org.id, property_id: u?.property_id || null, titel: (m.kategorie === 'Schaden' ? 'Schaden: ' : m.kategorie === 'Zählerstand' ? 'Zählerstand: ' : '') + m.body.slice(0, 80), typ: m.kategorie === 'Schaden' ? 'Schaden' : 'Aufgabe', prio: m.kategorie === 'Schaden' ? 'Hoch' : 'Mittel', faellig: addDays(todayISO(), 7), notiz: `Aus dem Mieterportal von ${cur?.r?.name || ''} (${cur?.unit}) am ${dt(m.created_at)}:\n${m.body}${m.foto_path ? '\nFoto: siehe Nachrichten' : ''}` }));
      must(await sb.from('messages').update({ vorgang: true, gelesen: true }).eq('id', m.id));
      await reload(); toast('Als Vorgang angelegt');
    } catch (e: any) { toast(e.message, 'err'); }
  };
  const copy = async () => { try { await navigator.clipboard.writeText(PORTAL_URL); toast('Portal-Adresse kopiert'); } catch { toast('Kopieren nicht möglich. Adresse: ' + PORTAL_URL, 'err'); } };
  const unreadAll = data.messages.filter((m) => m.sender === 'mieter' && !m.gelesen).length;

  return (
    <>
      <PageHeader title="Nachrichten" sub={<>{unreadAll} ungelesen · {access.length} Mieter im Portal freigeschaltet</>}
        actions={<button className="btn" onClick={copy}><Copy size={15} />Portal-Adresse kopieren</button>} />
      <div className="mb-4 rounded-xl bg-rl/60 px-4 py-3 text-sm">Mieter melden sich unter <span className="select-all font-medium">{PORTAL_URL}</span> mit der E-Mail-Adresse an, die bei ihnen eingetragen ist. Freigeschaltet ist, wer eine E-Mail-Adresse und einen laufenden Mietvertrag hat. Nach dem Auszug endet der Zugang automatisch.</div>
      <div className="grid gap-4 lg:grid-cols-[340px_1fr]">
        <div>
          <div className="mb-2 flex rounded-xl border border-bd p-0.5">{(['alle', 'ungelesen', 'schaden'] as const).map((k) => <button key={k} className={`flex-1 rounded-lg px-3 py-1.5 text-sm ${filter === k ? 'bg-rl font-semibold text-ac' : 'text-mu'}`} onClick={() => setFilter(k)}>{k === 'alle' ? 'Alle' : k === 'ungelesen' ? 'Ungelesen' : 'Schäden'}</button>)}</div>
          {threads.length === 0 ? <Empty title="Keine Nachrichten" text={filter === 'alle' ? 'Sobald ein Mieter über das Portal schreibt, erscheint die Nachricht hier.' : 'Nichts in diesem Filter.'} /> : (
            <div className="card divide-y divide-bd overflow-hidden">
              {threads.map((t) => (
                <button key={t.rid} onClick={() => setSel(t.rid)} className={`block w-full px-4 py-3 text-left hover:bg-rl/40 ${sel === t.rid ? 'bg-rl/60' : ''}`}>
                  <div className="flex items-center justify-between gap-2"><span className="truncate font-medium">{t.r?.name || 'Unbekannt'}</span>{t.unread > 0 && <Pill tone="ac">{t.unread} neu</Pill>}</div>
                  <div className="truncate text-xs text-mu">{t.unit} · {dt(t.last.created_at)}</div>
                  <div className="mt-0.5 truncate text-sm text-mu">{t.last.sender === 'vermieter' ? 'Du: ' : ''}{t.last.body}</div>
                </button>
              ))}
            </div>
          )}
          <h3 className="mb-2 mt-6 text-sm font-semibold">Im Portal freigeschaltet</h3>
          {access.length === 0 ? <p className="text-sm text-mu">Noch niemand. Trage bei „Mieter und Verträge“ eine E-Mail-Adresse ein.</p> : <ul className="card divide-y divide-bd text-sm">{access.map((r) => <li key={r.id} className="flex justify-between gap-2 px-4 py-2"><span className="truncate">{r.name}</span><span className="truncate text-xs text-mu">{r.email}</span></li>)}</ul>}
        </div>
        <div className="card flex min-h-[420px] flex-col p-4">
          {!cur ? <div className="m-auto text-sm text-mu">Wähle links ein Gespräch.</div> : <>
            <div className="mb-3 border-b border-bd pb-3"><div className="font-semibold">{cur.r?.name}</div><div className="text-xs text-mu">{cur.unit}{cur.r?.email ? ' · ' + cur.r.email : ''}</div></div>
            <div className="flex flex-1 flex-col gap-3 overflow-auto">
              {cur.ms.map((m) => (
                <div key={m.id} className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 ${m.sender === 'vermieter' ? 'self-end bg-rl' : 'self-start border border-bd bg-bg'}`}>
                  <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-mu"><span>{m.sender === 'vermieter' ? 'Du' : cur.r?.name}</span><span>{dt(m.created_at)}</span>{m.kategorie !== 'Nachricht' && <Pill tone={m.kategorie === 'Schaden' ? 'ac' : 'wa'}>{m.kategorie}</Pill>}</div>
                  <div className="whitespace-pre-wrap break-words text-sm">{m.body}</div>
                  {m.foto_path && <Photo path={m.foto_path} />}
                  {m.sender === 'mieter' && <div className="mt-2">{m.vorgang ? <span className="text-xs text-ok">Als Vorgang übernommen</span> : <button className="btn btn-s" onClick={() => toTask(m)}>Als Vorgang übernehmen</button>}</div>}
                </div>
              ))}
            </div>
            <div className="mt-3 flex items-end gap-2 border-t border-bd pt-3">
              <label className="flex-1"><span className="sr-only">Antwort</span><textarea className="inp min-h-[80px]" value={text} onChange={(e) => setText(e.target.value)} maxLength={4000} placeholder={`Antwort an ${cur.r?.name || 'Mieter'}`} onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) send(); }} /></label>
              <button className="btn-p" onClick={send} disabled={busy || !text.trim()}><Send size={15} />Senden</button>
            </div>
            <p className="mt-1 text-xs text-mu">Antworten erscheinen sofort im Portal des Mieters. Per E-Mail wird nichts versendet.</p>
          </>}
        </div>
      </div>
    </>
  );
}
