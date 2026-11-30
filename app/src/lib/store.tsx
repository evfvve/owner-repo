import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { normalize, sb, type BankImport, type BankTx, type CostItem, type Lease, type Letter, type Member, type Meter, type Org, type Payment, type Property, type Reading, type Renter, type MarketData, type RadarSnapshot, type Doc, type PortalMessage, type Automation, type RentChange, type Task, type Unit } from './supabase';
import { setRentConfig } from './rent';

export type Data = {
  properties: Property[]; units: Unit[]; renters: Renter[]; leases: Lease[];
  changes: RentChange[]; payments: Payment[]; tasks: Task[];
  bankTx: BankTx[]; imports: BankImport[]; letters: Letter[]; meters: Meter[]; readings: Reading[]; costs: CostItem[];
  market: MarketData[]; snapshots: RadarSnapshot[]; docs: Doc[];
  messages: PortalMessage[]; automations: Automation[]; kiAllowed: { org_id: string; tageslimit: number }[];
};
const EMPTY: Data = { properties: [], units: [], renters: [], leases: [], changes: [], payments: [], tasks: [], bankTx: [], imports: [], letters: [], meters: [], readings: [], costs: [], market: [], snapshots: [], docs: [], messages: [], automations: [], kiAllowed: [] };
const TABLES: [keyof Data, string, string][] = [
  ['properties', 'properties', 'name'], ['units', 'units', 'name'], ['renters', 'renters', 'name'], ['leases', 'leases', 'beginn'],
  ['changes', 'rent_changes', 'ab'], ['payments', 'payments', 'datum'], ['tasks', 'tasks', 'created_at'],
  ['bankTx', 'bank_transactions', 'datum'], ['imports', 'bank_imports', 'created_at'], ['letters', 'dunning_letters', 'created_at'],
  ['meters', 'meters', 'created_at'], ['readings', 'meter_readings', 'datum'], ['costs', 'cost_items', 'created_at'],
  ['market', 'market_data', 'stand'], ['snapshots', 'radar_snapshots', 'datum'], ['docs', 'documents', 'created_at'],
  ['messages', 'messages', 'created_at'], ['automations', 'automations', 'key'], ['kiAllowed', 'ki_allowed_orgs', 'org_id'],
];

type Ctx = {
  session: Session | null; ready: boolean;
  orgs: Org[]; org: Org | null; setOrgId: (id: string) => void; me: Member | null; members: Member[];
  data: Data; loading: boolean; error: string;
  reload: () => Promise<void>; reloadOrgs: () => Promise<void>;
  toast: (t: string, kind?: 'ok' | 'err') => void; toastMsg: { t: string; kind: 'ok' | 'err' } | null;
};
const C = createContext<Ctx | null>(null);
export const useApp = () => { const c = useContext(C); if (!c) throw new Error('AppProvider fehlt'); return c; };

/** Wirft einen lesbaren Fehler, wenn Supabase eine Anfrage ablehnt */
export function must<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [orgId, setOrgIdState] = useState<string>(() => { try { return localStorage.getItem('pm-org') || ''; } catch { return ''; } });
  const [members, setMembers] = useState<Member[]>([]);
  const [data, setData] = useState<Data>(EMPTY);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [toastMsg, setToast] = useState<{ t: string; kind: 'ok' | 'err' } | null>(null);

  const toast = useCallback((t: string, kind: 'ok' | 'err' = 'ok') => {
    setToast({ t, kind });
    window.setTimeout(() => setToast((c) => (c && c.t === t ? null : c)), 4500);
  }, []);

  useEffect(() => {
    sb.auth.getSession().then(({ data }) => { setSession(data.session); if (!data.session) setReady(true); });
    const { data: sub } = sb.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  const reloadOrgs = useCallback(async () => {
    if (!session) return;
    await sb.rpc('accept_invitations');
    const r = await sb.from('organizations').select('*').order('created_at');
    const list = normalize<Org>(r.data || []);
    setOrgs(list);
    setReady(true);
  }, [session]);
  useEffect(() => { if (session) reloadOrgs(); else { setOrgs([]); setData(EMPTY); } }, [session, reloadOrgs]);

  const org = useMemo(() => orgs.find((o) => o.id === orgId) || orgs[0] || null, [orgs, orgId]);
  if (org) setRentConfig(org.faellig_tag, org.kulanz_tage);
  const setOrgId = (id: string) => { setOrgIdState(id); try { localStorage.setItem('pm-org', id); } catch { /* egal */ } };

  const reload = useCallback(async () => {
    if (!org) return;
    setLoading(true); setError('');
    try {
      const res = await Promise.all(TABLES.map(([, t, o]) => sb.from(t).select('*').eq('org_id', org.id).order(o).limit(10000)));
      const next: any = {};
      res.forEach((r, i) => { if (r.error) throw new Error(r.error.message); next[TABLES[i][0]] = normalize(r.data || [], TABLES[i][1]); });
      setData(next as Data);
      const m = await sb.from('memberships').select('org_id,user_id,email,role').eq('org_id', org.id);
      setMembers((m.data || []) as Member[]);
    } catch (e: any) {
      setError('Daten konnten nicht geladen werden: ' + (e?.message || 'unbekannter Fehler'));
    }
    setLoading(false);
  }, [org]);
  useEffect(() => { reload(); }, [reload]);

  const me = useMemo(() => members.find((m) => m.user_id === session?.user.id) || null, [members, session]);

  return (
    <C.Provider value={{ session, ready, orgs, org, setOrgId, me, members, data, loading, error, reload, reloadOrgs, toast, toastMsg }}>
      {children}
    </C.Provider>
  );
}
