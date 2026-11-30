import { useEffect, useState } from 'react';
import { sb, type Invitation } from '../lib/supabase';
import { must, useApp } from '../lib/store';
import { de, num, parseNum } from '../lib/format';
import type { Org } from '../lib/supabase';
import { ConfirmButton, Field, PageHeader, Pill } from '../components/ui';

const ROLLE: Record<string, string> = { inhaber: 'Inhaber', admin: 'Partner (alle Rechte)', mitarbeiter: 'Mitarbeiter' };

export function Settings() {
  const { org, me, members, reload, reloadOrgs, toast, session, demo } = useApp();
  const [name, setName] = useState(org?.name || '');
  const [inv, setInv] = useState<Invitation[]>([]);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'admin' | 'mitarbeiter'>('admin');
  const admin = me?.role === 'inhaber' || me?.role === 'admin';
  const loadInv = async () => { if (!org || !admin) return; const r = await sb.from('invitations').select('*').eq('org_id', org.id).order('created_at'); setInv((r.data || []) as Invitation[]); };
  useEffect(() => { setName(org?.name || ''); loadInv(); /* eslint-disable-next-line */ }, [org?.id, admin]);
  useEffect(() => { if (location.hash === '#import') document.getElementById('import')?.scrollIntoView(); }, []);

  const saveName = async (e: React.FormEvent) => {
    e.preventDefault();
    try { must(await sb.from('organizations').update({ name: name.trim() }).eq('id', org!.id)); await reloadOrgs(); toast('Firmenname gespeichert'); } catch (err: any) { toast(err.message, 'err'); }
  };
  const invite = async (e: React.FormEvent) => {
    e.preventDefault();
    const m = email.trim().toLowerCase();
    if (!m.includes('@')) return;
    if (demo) { toast('Einladungen sind in der Demo ausgeschaltet.', 'err'); return; }
    if (members.some((x) => x.email === m)) { toast('Diese Person ist bereits im Team.', 'err'); return; }
    try { must(await sb.from('invitations').upsert({ org_id: org!.id, email: m, role })); setEmail(''); await loadInv(); toast('Einladung gespeichert'); }
    catch (err: any) { toast('Einladen fehlgeschlagen: ' + err.message, 'err'); }
  };
  const appUrl = location.origin + location.pathname;

  return (
    <>
      <PageHeader title="Firma, Team und Import" />
      <section className="card mb-5 p-5">
        <h2 className="mb-3 font-semibold">Firma</h2>
        <form onSubmit={saveName} className="flex flex-wrap items-end gap-2">
          <Field label="Name der Firma" className="min-w-[240px] flex-1"><input className="inp" value={name} onChange={(e) => setName(e.target.value)} disabled={!admin} maxLength={120} /></Field>
          {admin && <button className="btn-p">Speichern</button>}
        </form>
      </section>

      {org && <LetterSettings org={org} admin={admin} />}

      <section className="card mb-5 p-5">
        <h2 className="mb-1 font-semibold">Team</h2>
        <p className="mb-4 text-sm text-mu">Alle Teammitglieder sehen und bearbeiten dieselben Daten. Andere Firmen sehen davon nichts.</p>
        <ul className="mb-4 divide-y divide-bd">
          {members.map((m) => (
            <li key={m.user_id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div><div className="font-medium">{m.email || 'ohne E-Mail'}{m.user_id === session?.user.id && <span className="text-mu"> (du)</span>}</div><div className="text-xs text-mu">{ROLLE[m.role]}</div></div>
              {admin && m.role !== 'inhaber' && m.user_id !== session?.user.id && <ConfirmButton className="btn btn-s btn-d" onConfirm={async () => { try { must(await sb.from('memberships').delete().eq('org_id', m.org_id).eq('user_id', m.user_id)); await reload(); toast('Aus dem Team entfernt'); } catch (e: any) { toast(e.message, 'err'); } }}>Entfernen</ConfirmButton>}
            </li>
          ))}
        </ul>
        {admin ? (
          <>
            <form onSubmit={invite} className="flex flex-wrap items-end gap-2">
              <Field label="E-Mail deines Geschäftspartners" className="min-w-[240px] flex-1"><input className="inp" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="partner@firma.de" required /></Field>
              <Field label="Rolle"><select className="inp" value={role} onChange={(e) => setRole(e.target.value as any)}><option value="admin">Partner (alle Rechte)</option><option value="mitarbeiter">Mitarbeiter</option></select></Field>
              <button className="btn-p">Einladen</button>
            </form>
            {inv.length > 0 && (
              <div className="mt-4">
                <div className="mb-1 text-xs font-semibold text-mu">Offene Einladungen</div>
                {inv.map((i) => (
                  <div key={i.email} className="flex items-center justify-between gap-2 py-1.5 text-sm">
                    <span>{i.email} <Pill>{ROLLE[i.role]}</Pill> <span className="text-xs text-mu">seit {de(i.created_at)}</span></span>
                    <button className="btn btn-s" onClick={async () => { try { must(await sb.from('invitations').delete().eq('org_id', org!.id).eq('email', i.email)); await loadInv(); } catch (e: any) { toast(e.message, 'err'); } }}>Zurückziehen</button>
                  </div>
                ))}
              </div>
            )}
            <div className="mt-4 rounded-xl bg-rl/60 p-3 text-sm">
              <b>So kommt dein Partner hinein:</b> Schick ihm diese Adresse: <span className="select-all font-medium">{appUrl}</span>. Er meldet sich dort mit genau der eingeladenen E-Mail-Adresse an und landet automatisch in eurer Firma. Es wird keine Einladungs-Mail verschickt.
            </div>
          </>
        ) : <p className="text-sm text-mu">Nur Inhaber und Partner können weitere Personen einladen.</p>}
      </section>

      <ImportSection />
    </>
  );
}

/* ---------- Import aus der bisherigen ProMieter-App ---------- */
const DATE = /^\d{4}-\d{2}-\d{2}$/, MON = /^\d{4}-\d{2}$/;
const d = (v: any) => (typeof v === 'string' && DATE.test(v) ? v : null);
const n = (v: any) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
const s = (v: any, max = 500) => (typeof v === 'string' ? v : v == null ? '' : String(v)).slice(0, max);

function buildImport(raw: any, orgId: string) {
  const S = raw && typeof raw === 'object' && raw.objekte ? raw : raw?.data || raw?.state || raw;
  if (!S || !Array.isArray(S.objekte)) throw new Error('Das ist keine ProMieter-Sicherung. Erwartet wird die JSON-Datei aus „Export und Import“ → „Alles sichern“.');
  const id = new Map<string, string>(); const nid = (k: string) => { if (!id.has(k)) id.set(k, crypto.randomUUID()); return id.get(k)!; };
  const TY = ['Mehrfamilienhaus', 'Einfamilienhaus', 'Eigentumswohnung', 'Gewerbeimmobilie', 'Garage', 'Stellplatz', 'Sonstige Immobilie'];
  const properties = S.objekte.map((o: any) => ({ id: nid('o' + o.id), org_id: orgId, name: s(o.name, 200) || 'Ohne Namen', typ: TY.includes(o.typ) ? o.typ : 'Mehrfamilienhaus', strasse: s(o.adresse), plz: s(o.plz, 10), ort: s(o.ort, 100), bundesland: s(o.bundesland, 40), baujahr: n(o.baujahr) > 1000 ? Math.round(n(o.baujahr)) : null, angespannt: o.angespannt === 'Ja', vergleichsmiete: n(o.vgl) > 0 ? n(o.vgl) : null, notiz: s(o.notiz, 4000) }));
  const pset = new Set(properties.map((p: any) => p.id));
  const units = (S.einheiten || []).filter((e: any) => pset.has(nid('o' + e.objektId))).map((e: any) => ({ id: nid('e' + e.id), org_id: orgId, property_id: nid('o' + e.objektId), name: s(e.name, 100) || 'Einheit', flaeche: n(e.flaeche) > 0 ? n(e.flaeche) : null, zimmer: n(e.zimmer) > 0 ? n(e.zimmer) : null, ausstattung: ['einfach', 'mittel', 'gehoben'].includes(e.ausstattung) ? e.ausstattung : 'mittel', merkmale: s(e.merkmale) }));
  const uset = new Set(units.map((u: any) => u.id));
  const renters = (S.mieter || []).map((m: any) => ({ id: nid('r' + m.id), org_id: orgId, name: s(m.name, 200) || 'Ohne Namen', email: s(m.mail, 200).trim().toLowerCase(), telefon: s(m.tel, 60), notiz: s(m.notiz, 4000) }));
  const leases = (S.mieter || []).filter((m: any) => uset.has(nid('e' + m.einheitId)) && d(m.beginn)).map((m: any) => ({
    id: nid('l' + m.id), org_id: orgId, unit_id: nid('e' + m.einheitId), renter_id: nid('r' + m.id), beginn: d(m.beginn), ende: d(m.ende) && d(m.ende)! >= d(m.beginn)! ? d(m.ende) : null, vertrag_datum: d(m.vertrag),
    kaltmiete: n(m.kalt), nebenkosten: n(m.nk), kaution: n(m.kaution), vertragsart: ['Staffelmiete', 'Indexmiete'].includes(m.vart) ? m.vart : 'Standard', mahnstufe: Math.min(3, Math.max(0, Math.round(n(m.mahn)))), mahn_datum: d(m.mahnD),
  }));
  const lset = new Set(leases.map((l: any) => l.id));
  const rent_changes = (S.erhoehung || []).filter((x: any) => lset.has(nid('l' + x.mieterId)) && d(x.ab) && n(x.neu) > 0).map((x: any) => ({ org_id: orgId, lease_id: nid('l' + x.mieterId), ab: d(x.ab), kaltmiete: n(x.neu) }));
  const payments = (S.zahlungen || []).filter((z: any) => lset.has(nid('l' + z.mieterId)) && MON.test(z.monat) && n(z.betrag) !== 0).map((z: any) => ({ org_id: orgId, lease_id: nid('l' + z.mieterId), monat: z.monat, betrag: n(z.betrag), datum: d(z.datum) || z.monat + '-01', quelle: z.bankId ? 'Kontoauszug (Import)' : 'Import' }));
  const tasks = (S.aufgaben || []).map((a: any) => ({ org_id: orgId, titel: s(a.titel, 200) || 'Vorgang', typ: ['Schaden', 'Wartung'].includes(a.typ) ? a.typ : 'Aufgabe', prio: ['Hoch', 'Niedrig'].includes(a.prio) ? a.prio : 'Mittel', status: ['In Arbeit', 'Erledigt'].includes(a.status) ? a.status : 'Offen', property_id: a.objektId && pset.has(nid('o' + a.objektId)) ? nid('o' + a.objektId) : null, faellig: d(a.faellig), notiz: s(a.notiz, 4000) }));
  return { properties, units, renters, leases, rent_changes, payments, tasks };
}

function ImportSection() {
  const { org, data, reload, toast } = useApp();
  const [plan, setPlan] = useState<ReturnType<typeof buildImport> | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const read = async (f: File) => {
    setErr(''); setPlan(null);
    try { setPlan(buildImport(JSON.parse(await f.text()), org!.id)); } catch (e: any) { setErr(e instanceof SyntaxError ? 'Die Datei ist keine gültige JSON-Datei.' : e.message); }
  };
  const run = async () => {
    if (!plan) return;
    const order: [keyof typeof plan, string][] = [['properties', 'Objekte'], ['units', 'Einheiten'], ['renters', 'Mieter'], ['leases', 'Mietverträge'], ['rent_changes', 'Mietanpassungen'], ['payments', 'Zahlungen'], ['tasks', 'Vorgänge']];
    try {
      for (const [t, label] of order) {
        const rows = plan[t] as any[];
        for (let i = 0; i < rows.length; i += 500) { setBusy(`${label} … ${Math.min(i + 500, rows.length)} von ${rows.length}`); must(await sb.from(t).insert(rows.slice(i, i + 500))); }
      }
      await reload(); setPlan(null); toast('Import abgeschlossen');
    } catch (e: any) { setErr('Import abgebrochen: ' + e.message + '. Bereits übernommene Daten bleiben erhalten; prüfe sie, bevor du erneut importierst.'); }
    setBusy('');
  };
  const has = data.properties.length > 0;
  return (
    <section id="import" className="card p-5">
      <h2 className="mb-1 font-semibold">Daten aus der bisherigen ProMieter-App übernehmen</h2>
      <p className="mb-3 text-sm text-mu">Öffne die bisherige App, gehe zu „Export und Import“ und klicke auf „Alles sichern (JSON)“. Wähle die Datei hier aus. Übernommen werden Objekte, Einheiten, Mieter mit Verträgen, Mietanpassungen, Zahlungen und Vorgänge.</p>
      {has && <p className="mb-3 rounded-xl bg-wa/10 p-3 text-sm text-wa">In dieser Firma sind schon Daten vorhanden. Ein Import fügt alles zusätzlich hinzu, doppelt importieren erzeugt doppelte Einträge.</p>}
      <input type="file" accept=".json,application/json" onChange={(e) => e.target.files?.[0] && read(e.target.files[0])} className="text-sm" aria-label="Sicherungsdatei wählen" />
      {err && <p className="mt-3 text-sm text-ac">{err}</p>}
      {plan && (
        <div className="mt-4 rounded-xl border border-bd p-4 text-sm">
          <div className="mb-2 font-medium">Gefunden:</div>
          <div className="grid grid-cols-2 gap-x-6 gap-y-1 sm:grid-cols-4">
            {([['properties', 'Objekte'], ['units', 'Einheiten'], ['renters', 'Mieter'], ['leases', 'Mietverträge'], ['rent_changes', 'Mietanpassungen'], ['payments', 'Zahlungen'], ['tasks', 'Vorgänge']] as const).map(([k, l]) => <div key={k}><span className="num font-semibold">{(plan as any)[k].length}</span> {l}</div>)}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2"><button className="btn-p" onClick={run} disabled={!!busy}>{busy ? 'Importiere …' : 'Jetzt übernehmen'}</button><button className="btn" onClick={() => setPlan(null)} disabled={!!busy}>Abbrechen</button><span className="text-mu">{busy}</span></div>
        </div>
      )}
    </section>
  );
}

function LetterSettings({ org, admin }: { org: Org; admin: boolean }) {
  const { reloadOrgs, toast } = useApp();
  const [f, setF] = useState({ absender: org.absender, briefkopf: org.briefkopf, bankverbindung: org.bankverbindung, fusszeile: org.fusszeile, ort: org.ort,
    faellig_tag: String(org.faellig_tag), kulanz_tage: String(org.kulanz_tage), zahlungsziel_tage: String(org.zahlungsziel_tage), gebuehr_1: num(org.gebuehr_1), gebuehr_2: num(org.gebuehr_2), gebuehr_3: num(org.gebuehr_3) });
  const set = (k: string, v: string) => setF((o) => ({ ...o, [k]: v }));
  const int = (v: string, lo: number, hi: number, d: number) => { const x = Math.round(parseNum(v) ?? d); return Math.min(hi, Math.max(lo, x)); };
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const row = { absender: f.absender.trim(), briefkopf: f.briefkopf, bankverbindung: f.bankverbindung, fusszeile: f.fusszeile, ort: f.ort.trim(),
      faellig_tag: int(f.faellig_tag, 1, 28, 3), kulanz_tage: int(f.kulanz_tage, 0, 30, 2), zahlungsziel_tage: int(f.zahlungsziel_tage, 1, 60, 14),
      gebuehr_1: Math.max(0, parseNum(f.gebuehr_1) ?? 0), gebuehr_2: Math.max(0, parseNum(f.gebuehr_2) ?? 0), gebuehr_3: Math.max(0, parseNum(f.gebuehr_3) ?? 0) };
    try { must(await sb.from('organizations').update(row).eq('id', org.id)); await reloadOrgs(); toast('Briefkopf und Mahnwesen gespeichert'); } catch (err: any) { toast(err.message, 'err'); }
  };
  return (
    <section className="card mb-5 p-5">
      <h2 className="mb-1 font-semibold">Briefkopf und Mahnwesen</h2>
      <p className="mb-4 text-sm text-mu">Erscheint auf Mahnungen und Nebenkostenabrechnungen. Das ProMieter-Logo steht oben rechts.</p>
      <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
        <Field label="Absender (eine Zeile, erscheint über der Empfängeradresse)" className="sm:col-span-2"><input className="inp" value={f.absender} onChange={(e) => set('absender', e.target.value)} disabled={!admin} placeholder="Muster Immobilien GbR · Lange Straße 1 · 26655 Westerstede" /></Field>
        <Field label="Briefkopf rechts oben (mehrzeilig)"><textarea className="inp" rows={4} value={f.briefkopf} onChange={(e) => set('briefkopf', e.target.value)} disabled={!admin} /></Field>
        <Field label="Bankverbindung (mehrzeilig)"><textarea className="inp" rows={4} value={f.bankverbindung} onChange={(e) => set('bankverbindung', e.target.value)} disabled={!admin} placeholder={'Kontoinhaber\nIBAN DE…\nBIC …'} /></Field>
        <Field label="Fußzeile"><input className="inp" value={f.fusszeile} onChange={(e) => set('fusszeile', e.target.value)} disabled={!admin} /></Field>
        <Field label="Ort für das Datum im Brief"><input className="inp" value={f.ort} onChange={(e) => set('ort', e.target.value)} disabled={!admin} /></Field>
        <Field label="Miete fällig am (Tag im Monat)"><input className="inp" inputMode="numeric" value={f.faellig_tag} onChange={(e) => set('faellig_tag', e.target.value)} disabled={!admin} /></Field>
        <Field label="Kulanz nach Fälligkeit (Tage)"><input className="inp" inputMode="numeric" value={f.kulanz_tage} onChange={(e) => set('kulanz_tage', e.target.value)} disabled={!admin} /></Field>
        <Field label="Zahlungsziel in Mahnschreiben (Tage)"><input className="inp" inputMode="numeric" value={f.zahlungsziel_tage} onChange={(e) => set('zahlungsziel_tage', e.target.value)} disabled={!admin} /></Field>
        <div className="grid grid-cols-3 gap-2 sm:col-span-2">
          <Field label="Gebühr Erinnerung €"><input className="inp" inputMode="decimal" value={f.gebuehr_1} onChange={(e) => set('gebuehr_1', e.target.value)} disabled={!admin} /></Field>
          <Field label="Gebühr 1. Mahnung €"><input className="inp" inputMode="decimal" value={f.gebuehr_2} onChange={(e) => set('gebuehr_2', e.target.value)} disabled={!admin} /></Field>
          <Field label="Gebühr 2. Mahnung €"><input className="inp" inputMode="decimal" value={f.gebuehr_3} onChange={(e) => set('gebuehr_3', e.target.value)} disabled={!admin} /></Field>
        </div>
        {admin && <div className="sm:col-span-2"><button className="btn-p">Speichern</button></div>}
      </form>
    </section>
  );
}
