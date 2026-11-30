import { useState } from 'react';
import { sb, signOut } from '../lib/supabase';
import { useApp } from '../lib/store';

export function Login() {
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'busy' | 'sent' | 'err'>('idle');
  const [err, setErr] = useState('');
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const m = email.trim().toLowerCase();
    if (!m) return;
    setState('busy');
    const { error } = await sb.auth.signInWithOtp({ email: m, options: { emailRedirectTo: location.origin + location.pathname } });
    if (error) {
      setState('err');
      setErr(error.status === 429 ? 'Zu viele Versuche. Bitte warte ein paar Minuten.' : 'Der Anmeldelink konnte nicht gesendet werden. Prüfe die Adresse und versuche es erneut.');
    } else setState('sent');
  };
  return (
    <div className="grid min-h-full place-items-center px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center gap-3">
          <img src="./logo.png" alt="" className="h-12" />
          <div><div className="text-2xl font-bold text-ac">ProMieter</div><div className="text-sm text-mu">Immobilienverwaltung. Einfach. Intelligent.</div></div>
        </div>
        <form className="card p-6" onSubmit={send}>
          <h1 className="text-xl font-semibold">Anmelden</h1>
          <p className="mt-1 text-sm text-mu">Wir schicken dir einen Anmeldelink per E-Mail. Ein Passwort brauchst du nicht.</p>
          <label className="mt-5 block"><span className="lbl">E-Mail-Adresse</span>
            <input id="login-email" className="inp" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@firma.de" />
          </label>
          <button className="btn-p mt-4 w-full" disabled={state === 'busy'}>{state === 'busy' ? 'Wird gesendet …' : 'Anmeldelink senden'}</button>
          <p className="mt-3 min-h-[1.25rem] text-sm" aria-live="polite">
            {state === 'sent' && <span className="text-ok">Link gesendet. Öffne die E-Mail auf diesem Gerät und tippe auf den Link. Schau auch im Spam-Ordner nach.</span>}
            {state === 'err' && <span className="text-ac">{err}</span>}
          </p>
        </form>
      </div>
    </div>
  );
}

export function Onboarding() {
  const { reloadOrgs, session } = useApp();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true); setErr('');
    const { error } = await sb.rpc('create_org', { p_name: name.trim() });
    if (error) { setErr('Die Firma konnte nicht angelegt werden: ' + error.message); setBusy(false); return; }
    await reloadOrgs();
  };
  return (
    <div className="grid min-h-full place-items-center px-4 py-10">
      <form className="card w-full max-w-md p-6" onSubmit={create}>
        <img src="./logo.png" alt="" className="mb-4 h-10" />
        <h1 className="text-xl font-semibold">Willkommen bei ProMieter</h1>
        <p className="mt-1 text-sm text-mu">Lege dein Firmenkonto an. Darin liegen deine Objekte, Mieter und Zahlungen. Deinen Geschäftspartner lädst du danach unter „Firma, Team und Import“ ein.</p>
        <p className="mt-3 text-sm text-mu">Wurdest du eingeladen? Dann melde dich mit genau der E-Mail-Adresse an, an die die Einladung ging ({session?.user.email}). Die Firma erscheint dann automatisch.</p>
        <label className="mt-5 block"><span className="lbl">Name der Firma oder Verwaltung</span>
          <input className="inp" value={name} onChange={(e) => setName(e.target.value)} placeholder="z. B. Muster Immobilien GbR" maxLength={120} required />
        </label>
        <div className="mt-4 flex gap-2">
          <button className="btn-p flex-1" disabled={busy}>{busy ? 'Wird angelegt …' : 'Firma anlegen'}</button>
          <button type="button" className="btn" onClick={() => signOut()}>Abmelden</button>
        </div>
        {err && <p className="mt-3 text-sm text-ac">{err}</p>}
      </form>
    </div>
  );
}
