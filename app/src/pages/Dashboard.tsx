import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../lib/store';
import { addDays, addMonths, curMonth, de, eur, monthName, monthShort, months, todayISO } from '../lib/format';
import { isActive, monthStatus, openItems, paidIn, sollAt } from '../lib/rent';
import { Empty, PageHeader, Pill, Stat } from '../components/ui';
import { useHints } from './Automations';

export function Dashboard() {
  const { data, org } = useApp();
  const hints = useHints();
  const nav = useNavigate();
  const [pf, setPf] = useState('');
  const cur = curMonth(), today = todayISO();

  const v = useMemo(() => {
    const props = data.properties.filter((p) => !p.archived && (!pf || p.id === pf));
    const pids = new Set(props.map((p) => p.id));
    const units = data.units.filter((u) => pids.has(u.property_id));
    const uids = new Set(units.map((u) => u.id));
    const leases = data.leases.filter((l) => uids.has(l.unit_id));
    const act = leases.filter((l) => isActive(l, cur));
    const rented = new Set(act.map((l) => l.unit_id));
    const soll = act.reduce((a, l) => a + sollAt(l, cur, data.changes), 0);
    const ein = act.reduce((a, l) => a + paidIn(l, cur, data.payments), 0);
    const offenMonat = act.reduce((a, l) => a + Math.max(0, sollAt(l, cur, data.changes) - paidIn(l, cur, data.payments)), 0);
    const rueck = leases.map((l) => ({ l, r: openItems(l, data.payments, data.changes).filter((x) => x.mo < cur) })).filter((x) => x.r.length);
    const rueckSum = rueck.reduce((a, x) => a + x.r.reduce((b, y) => b + y.offen, 0), 0);
    const leer = units.filter((u) => !rented.has(u.id));
    const leerWert = leer.reduce((a, u) => { const p = props.find((x) => x.id === u.property_id); return a + (p?.vergleichsmiete && u.flaeche ? p.vergleichsmiete * u.flaeche : 0); }, 0);
    const tasks = data.tasks.filter((t) => t.status !== 'Erledigt' && (!pf || t.property_id === pf));
    const ueber = tasks.filter((t) => t.faellig && t.faellig < today);
    const bald = tasks.filter((t) => t.faellig && t.faellig >= today && t.faellig <= addDays(today, 14));
    const sonder = act.filter((l) => l.vertragsart !== 'Standard' || l.ende);
    const lids = new Set(leases.map((l) => l.id));
    const chart = months(addMonths(cur, -11), cur).map((mo) => ({
      mo,
      soll: leases.filter((l) => isActive(l, mo)).reduce((a, l) => a + sollAt(l, mo, data.changes), 0),
      ein: data.payments.filter((p) => lids.has(p.lease_id) && p.monat === mo).reduce((a, p) => a + p.betrag, 0),
    }));
    return { props, units, act, rented, soll, ein, offenMonat, rueck, rueckSum, leer, leerWert, tasks, ueber, bald, sonder, chart };
  }, [data, pf, cur, today]);

  const dateStr = new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const quote = v.units.length ? Math.round((v.rented.size / v.units.length) * 100) : 0;
  const mx = Math.max(1, ...v.chart.map((x) => Math.max(x.soll, x.ein)));
  const label = (unitId: string) => { const u = data.units.find((x) => x.id === unitId); const p = u && data.properties.find((x) => x.id === u.property_id); return (p ? p.name + ' · ' : '') + (u?.name || ''); };
  const renter = (id: string) => data.renters.find((r) => r.id === id)?.name || '–';

  if (!data.properties.length) {
    return (
      <>
        <PageHeader title="Guten Tag" sub={`${dateStr} · ${org?.name || ''}`} />
        <Empty title="Noch keine Objekte" text="Lege dein erstes Objekt an oder übernimm deine Daten aus der bisherigen ProMieter-App."
          action={<div className="flex flex-wrap justify-center gap-2"><button className="btn-p" onClick={() => nav('/objekte?neu=1')}>Erstes Objekt anlegen</button><button className="btn" onClick={() => nav('/einstellungen#import')}>Daten importieren</button></div>} />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Guten Tag"
        sub={<>{dateStr} · {org?.name} · {v.rented.size} von {v.units.length} Einheiten vermietet · {eur(v.offenMonat)} offen im {monthName(cur)}</>}
        actions={
          <select className="inp w-auto py-2" value={pf} onChange={(e) => setPf(e.target.value)} aria-label="Objektfilter">
            <option value="">Alle Objekte</option>
            {data.properties.filter((p) => !p.archived).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        }
      />
      {hints.length > 0 && (
        <section className="card mb-4 p-4">
          <h2 className="mb-2 font-semibold">Hinweise und Erinnerungen</h2>
          <ul className="divide-y divide-bd">{hints.slice(0, 8).map((h, i) => (
            <li key={i}><button className="flex w-full items-start gap-3 py-2 text-left hover:text-ac" onClick={() => h.to && nav(h.to)}><span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${h.tone === 'ac' ? 'bg-ac' : h.tone === 'wa' ? 'bg-wa' : 'bg-ok'}`} /><span><span className="font-medium">{h.text}</span>{h.sub && <span className="block text-xs text-mu">{h.sub}</span>}</span></button></li>
          ))}</ul>
          {hints.length > 8 && <p className="mt-1 text-xs text-mu">und {hints.length - 8} weitere</p>}
        </section>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Soll-Miete im Monat" value={eur(v.soll)} hint={`${v.act.length} laufende Mietverträge`} onClick={() => nav('/miet-tracker')} />
        <Stat label="Mietzahlungen" value={eur(v.ein)} hint={`eingegangen im ${monthName(cur)}`} tone={v.ein >= v.soll - 0.005 ? 'ok' : undefined} onClick={() => nav('/miet-tracker')} />
        <Stat label="Offene Mieten" value={eur(v.offenMonat)} hint="laufender Monat" tone={v.offenMonat > 0.005 ? 'wa' : 'ok'} onClick={() => nav('/miet-tracker')} />
        <Stat label="Mietrückstände" value={eur(v.rueckSum)} hint={`${v.rueck.length} Mietverträge mit Rückstand aus Vormonaten`} tone={v.rueck.length ? 'ac' : 'ok'} onClick={() => nav('/miet-tracker')} />
        <Stat label="Vermietungsquote" value={`${quote} %`} hint={`${v.rented.size} von ${v.units.length} Einheiten`} onClick={() => nav('/objekte')} />
        <Stat label="Leerstand" value={v.leer.length} hint={v.leer.length ? (v.leerWert ? `ca. ${eur(v.leerWert)} Miete pro Monat entgehen` : 'Einheiten ohne laufenden Vertrag') : 'Keine freien Einheiten'} tone={v.leer.length ? 'wa' : 'ok'} onClick={() => nav('/objekte')} />
        <Stat label="Überfällige Vorgänge" value={v.ueber.length} hint={`${v.bald.length} weitere in den nächsten 14 Tagen fällig`} tone={v.ueber.length ? 'ac' : 'ok'} onClick={() => nav('/vorgaenge')} />
        <Stat label="Sondervermietungen" value={v.sonder.length} hint="Staffel-, Index- oder befristete Verträge" onClick={() => nav('/mieter')} />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <section className="card p-4">
          <div className="mb-2 flex items-center justify-between"><h2 className="font-semibold">Mieteingänge der letzten 12 Monate</h2><span className="text-xs text-mu">max. {eur(mx)}</span></div>
          <svg viewBox="0 0 600 190" className="w-full" role="img" aria-label="Soll und Eingang pro Monat">
            {[0, 0.5, 1].map((f) => <line key={f} x1="8" x2="592" y1={156 - f * 140} y2={156 - f * 140} stroke="rgb(var(--bd))" />)}
            {v.chart.map((x, i) => (
              <g key={x.mo}>
                <rect x={12 + i * 48.5} y={156 - (x.soll / mx) * 140} width="36" height={(x.soll / mx) * 140} rx="5" fill="rgb(var(--bd))" />
                <rect x={16 + i * 48.5} y={156 - (x.ein / mx) * 140} width="28" height={(x.ein / mx) * 140} rx="4" fill="rgb(var(--ac))" />
                <text x={30 + i * 48.5} y="178" textAnchor="middle" fontSize="11" fill="rgb(var(--mu))">{monthShort(x.mo)}</text>
              </g>
            ))}
          </svg>
          <div className="mt-1 flex gap-4 text-xs text-mu"><span className="inline-flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-sm bg-ac" />eingegangen</span><span className="inline-flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-sm bg-bd" />Soll</span></div>
        </section>
        <section className="card p-4">
          <h2 className="mb-2 font-semibold">Wer hat nicht gezahlt?</h2>
          {v.rueck.length === 0 && v.offenMonat < 0.005 ? <p className="text-sm text-ok">Alle fälligen Mieten sind eingegangen.</p> : (
            <ul className="divide-y divide-bd">
              {v.act.map((l) => ({ l, st: monthStatus(l, cur, data.payments, data.changes), r: openItems(l, data.payments, data.changes) }))
                .filter((x) => x.r.length || x.st.status === 'überfällig')
                .slice(0, 8).map(({ l, r }) => (
                  <li key={l.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0"><div className="truncate font-medium">{renter(l.renter_id)}</div><div className="truncate text-xs text-mu">{label(l.unit_id)} · {r.length} Monat{r.length === 1 ? '' : 'e'}</div></div>
                    <span className="num font-semibold text-ac">{eur(r.reduce((a, x) => a + x.offen, 0))}</span>
                  </li>
                ))}
            </ul>
          )}
          <button className="btn btn-s mt-3" onClick={() => nav('/miet-tracker')}>Zum Miet-Tracker</button>
        </section>
      </div>

      <section className="mt-4">
        <div className="mb-2 flex items-center justify-between"><h2 className="font-semibold">Offene Vorgänge</h2><button className="btn btn-s" onClick={() => nav('/vorgaenge')}>Alle anzeigen</button></div>
        {v.tasks.length === 0 ? <p className="text-sm text-mu">Keine offenen Vorgänge.</p> : (
          <div className="card divide-y divide-bd">
            {[...v.tasks].sort((a, b) => (a.faellig || '9').localeCompare(b.faellig || '9')).slice(0, 6).map((t) => (
              <button key={t.id} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-rl/50" onClick={() => nav('/vorgaenge?id=' + t.id)}>
                <div className="min-w-0"><div className="truncate font-medium">{t.titel}</div><div className="text-xs text-mu">{data.properties.find((p) => p.id === t.property_id)?.name || 'ohne Objekt'} · {t.prio}</div></div>
                {t.faellig && <Pill tone={t.faellig < today ? 'ac' : 'mu'}>{t.faellig < today ? 'überfällig ' : 'fällig '}{de(t.faellig)}</Pill>}
              </button>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
