import { useMemo, useState, type ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  Building2, ChevronsLeft, ChevronsRight, ClipboardList, FileText, Gauge, LogOut, Menu, Plus, Radar, Search,
  Settings, Sparkles, TrendingUp, Users, Wallet, Landmark, Receipt, Zap, Mail, FolderOpen, Workflow, BarChart3, Calculator, X,
} from 'lucide-react';
import { signOut } from '../lib/supabase';
import { useApp } from '../lib/store';
import { useRecurringTasks } from '../pages/Automations';

type Item = { to?: string; label: string; icon: any; soon?: string };
const NAV: [string, Item[]][] = [
  ['Übersicht', [{ to: '/', label: 'Dashboard', icon: Gauge }, { to: '/ki', label: 'ProMieter AI', icon: Sparkles }]],
  ['Immobilien', [{ to: '/objekte', label: 'Objekte', icon: Building2 }, { to: '/mieter', label: 'Mieter und Verträge', icon: Users }, { to: '/zaehler', label: 'Zähler', icon: Zap }]],
  ['MietRadar', [{ to: '/mietradar', label: 'MietRadar', icon: Radar }, { to: '/mietanpassungen', label: 'Mietanpassungen', icon: TrendingUp }]],
  ['Finanzen', [{ to: '/miet-tracker', label: 'Miet-Tracker', icon: Wallet }, { to: '/bank', label: 'Bankumsätze und Mahnwesen', icon: Landmark }, { to: '/nebenkosten', label: 'Nebenkosten', icon: Receipt }, { to: '/investitionsrechner', label: 'Investitionsrechner', icon: Calculator }]],
  ['Verwaltung', [{ to: '/vorgaenge', label: 'Vorgänge', icon: ClipboardList }, { to: '/nachrichten', label: 'Nachrichten und Mieterportal', icon: Mail }, { to: '/dokumente', label: 'Dokumente', icon: FolderOpen }, { to: '/briefe', label: 'Mietverträge und Briefe', icon: FileText }, { to: '/automationen', label: 'Automationen', icon: Workflow }, { to: '/berichte', label: 'Berichte', icon: BarChart3 }]],
  ['Einstellungen', [{ to: '/einstellungen', label: 'Firma, Briefkopf und Team', icon: Settings }]],
];

export function Layout({ children }: { children: ReactNode }) {
  const { session, demo, org, orgs, setOrgId, data, toastMsg } = useApp();
  useRecurringTasks();
  const unread = data.messages.filter((m) => m.sender === 'mieter' && !m.gelesen).length;
  const [collapsed, setCollapsed] = useState(() => { try { return localStorage.getItem('pm-nav') === '1'; } catch { return false; } });
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const nav = useNavigate();
  const toggle = () => { const v = !collapsed; setCollapsed(v); try { localStorage.setItem('pm-nav', v ? '1' : '0'); } catch { /* egal */ } };

  const hits = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (s.length < 2) return [];
    const r: { l: string; t: string; to: string }[] = [];
    data.properties.forEach((p) => { if ((p.name + ' ' + p.strasse + ' ' + p.ort).toLowerCase().includes(s)) r.push({ l: p.name, t: 'Objekt', to: '/objekte/' + p.id }); });
    data.renters.forEach((m) => { if ((m.name + ' ' + m.email + ' ' + m.telefon).toLowerCase().includes(s)) r.push({ l: m.name, t: 'Mieter', to: '/mieter?id=' + m.id }); });
    data.tasks.forEach((t) => { if ((t.titel + ' ' + t.notiz).toLowerCase().includes(s)) r.push({ l: t.titel, t: 'Vorgang', to: '/vorgaenge?id=' + t.id }); });
    return r.slice(0, 12);
  }, [q, data]);

  const side = (mobile: boolean) => (
    <nav aria-label="Hauptnavigation" className="flex h-full flex-col gap-1 overflow-y-auto p-3">
      <div className={`mb-3 flex items-center gap-2.5 px-1 ${collapsed && !mobile ? 'justify-center' : ''}`}>
        <img src="./logo.png" alt="" className="h-9 w-auto drop-shadow-[0_2px_6px_rgba(200,16,46,.35)]" />
        {(!collapsed || mobile) && <div className="leading-tight"><div className="text-lg font-bold text-ac">ProMieter</div><div className="text-[10.5px] text-mu">Immobilienverwaltung. Einfach. Intelligent.</div></div>}
        {mobile && <button className="btn btn-s ml-auto" onClick={() => setOpen(false)} aria-label="Menü schließen"><X size={16} /></button>}
      </div>
      {(!collapsed || mobile) && (
        <div className="relative mb-2">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-mu" />
          <input className="inp py-2 pl-9 text-sm" placeholder="Suchen …" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Globale Suche" />
          {hits.length > 0 && (
            <div className="card absolute left-0 right-0 top-full z-30 mt-1 max-h-72 overflow-auto p-1">
              {hits.map((h, i) => (
                <button key={i} className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-rl" onClick={() => { nav(h.to); setQ(''); setOpen(false); }}>
                  <span className="truncate">{h.l}</span><span className="text-xs text-mu">{h.t}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <button className={`btn-p mb-2 ${collapsed && !mobile ? 'px-0' : ''}`} onClick={() => { nav('/vorgaenge?neu=1'); setOpen(false); }} title="Vorgang erstellen">
        <Plus size={16} />{(!collapsed || mobile) && 'Vorgang erstellen'}
      </button>
      {NAV.map(([sec, items]) => (
        <div key={sec} className="mt-2">
          {(!collapsed || mobile) && <div className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-mu">{sec}</div>}
          {items.map((it) => it.to ? (
            <NavLink key={it.label} to={it.to} end={it.to === '/'} onClick={() => setOpen(false)} title={it.label}
              className={({ isActive }) => `flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition ${collapsed && !mobile ? 'justify-center' : ''} ${isActive ? 'bg-rl font-semibold text-ac shadow-[inset_3px_0_0_rgb(var(--ac))]' : 'text-mu hover:bg-rl hover:text-ac'}`}>
              <it.icon size={18} className="shrink-0" />{(!collapsed || mobile) && <span className="truncate">{it.label}</span>}{it.to === '/nachrichten' && unread > 0 && <span className={`rounded-full bg-ac px-1.5 py-0.5 text-[10px] font-bold text-white ${collapsed && !mobile ? 'absolute ml-6 -mt-5' : 'ml-auto'}`} aria-label={`${unread} ungelesen`}>{unread}</span>}
            </NavLink>
          ) : (
            <div key={it.label} title={`${it.label}: kommt in ${it.soon}`} aria-disabled="true"
              className={`flex cursor-not-allowed items-center gap-3 rounded-xl px-3 py-2 text-sm text-mu/60 ${collapsed && !mobile ? 'justify-center' : ''}`}>
              <it.icon size={18} className="shrink-0" />
              {(!collapsed || mobile) && <><span className="truncate">{it.label}</span><span className="ml-auto whitespace-nowrap rounded-full bg-bd/60 px-1.5 py-0.5 text-[10px] font-semibold text-mu">{it.soon}</span></>}
            </div>
          ))}
        </div>
      ))}
      <div className="mt-auto border-t border-bd pt-3">
        {(!collapsed || mobile) && orgs.length > 1 && (
          <select className="inp mb-2 py-1.5 text-sm" value={org?.id || ''} onChange={(e) => setOrgId(e.target.value)} aria-label="Firma wechseln">
            {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        )}
        <div className={`flex items-center gap-2.5 px-1 ${collapsed && !mobile ? 'flex-col' : ''}`}>
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-rl text-sm font-bold text-ac">{(session?.user.email || '?').slice(0, 2).toUpperCase()}</div>
          {(!collapsed || mobile) && <div className="min-w-0 flex-1 leading-tight"><div className="truncate text-sm font-medium">{org?.name}</div><div className="truncate text-xs text-mu">{session?.user.email}</div></div>}
          <button className="btn btn-s" onClick={() => signOut()} title="Abmelden" aria-label="Abmelden"><LogOut size={15} /></button>
        </div>
        {!mobile && <button className="btn btn-s mt-3 w-full" onClick={toggle} aria-label={collapsed ? 'Seitenleiste ausklappen' : 'Seitenleiste einklappen'}>{collapsed ? <ChevronsRight size={15} /> : <><ChevronsLeft size={15} />Einklappen</>}</button>}
      </div>
    </nav>
  );

  return (
    <div className="flex min-h-full">
      <aside className={`sticky top-0 hidden h-screen shrink-0 border-r border-bd bg-card transition-[width] lg:block ${collapsed ? 'w-[76px]' : 'w-[264px]'}`}>{side(false)}</aside>
      {open && <div className="fixed inset-0 z-40 bg-black/40 lg:hidden" onClick={() => setOpen(false)}><aside className="h-full w-[280px] bg-card" onClick={(e) => e.stopPropagation()}>{side(true)}</aside></div>}
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-bd bg-card/90 px-4 py-2.5 backdrop-blur lg:hidden" style={{ paddingTop: 'max(0.625rem, env(safe-area-inset-top, 0px))' }}>
          <button className="btn btn-s" onClick={() => setOpen(true)} aria-label="Menü öffnen"><Menu size={18} /></button>
          <img src="./logo.png" alt="" className="h-7" /><span className="font-bold text-ac">ProMieter</span>
          <button className="btn-p btn-s ml-auto" onClick={() => nav('/vorgaenge?neu=1')}><Plus size={14} />Vorgang</button>
        </header>
        <main className="mx-auto max-w-[1180px] py-6" style={{ paddingLeft: 'max(16px, env(safe-area-inset-left, 0px))', paddingRight: 'max(16px, env(safe-area-inset-right, 0px))' }}>
          {demo && <div className="mb-4 rounded-xl border-l-4 border-ac bg-rl px-4 py-3 text-sm"><b>Demoversion:</b> Alle Objekte, Mieter und Zahlen sind frei erfunden. Du kannst alles ausprobieren und ändern. Die Daten werden jede Nacht zurückgesetzt. Datei-Uploads, Einladungen und der KI-Assistent sind in der Demo ausgeschaltet.</div>}
          {children}</main>
      </div>
      {toastMsg && (
        <div role="status" className={`fixed bottom-5 left-1/2 z-[60] -translate-x-1/2 rounded-xl px-4 py-2.5 text-sm font-medium text-white shadow-lift ${toastMsg.kind === 'err' ? 'bg-ac' : 'bg-tx'}`}>
          {toastMsg.t}
        </div>
      )}
    </div>
  );
}
