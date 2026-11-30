import { useState } from 'react';
import { eur, num, parseNum } from '../lib/format';
import { Field, PageHeader } from '../components/ui';

// Grunderwerbsteuersätze je Bundesland (Stand der Programmierung; vor dem Kauf prüfen)
const GREST: Record<string, number> = { 'Baden-Württemberg': 5, Bayern: 3.5, Berlin: 6, Brandenburg: 6.5, Bremen: 5.5, Hamburg: 5.5, Hessen: 6, 'Mecklenburg-Vorpommern': 6, Niedersachsen: 5, 'Nordrhein-Westfalen': 6.5, 'Rheinland-Pfalz': 5, Saarland: 6.5, Sachsen: 5.5, 'Sachsen-Anhalt': 5, 'Schleswig-Holstein': 6.5, Thüringen: 5 };

export function Calculator() {
  const [f, setF] = useState({ kaufpreis: '250.000', flaeche: '75', land: 'Niedersachsen', notar: '2', makler: '3,57', sanierung: '0', ek: '50.000', zins: '3,6', tilgung: '2', miete: '900', kosten: '120' });
  const set = (k: string, v: string) => setF((o) => ({ ...o, [k]: v }));
  const n = (k: keyof typeof f) => parseNum(f[k]) ?? 0;
  const kp = n('kaufpreis'), grest = (kp * (GREST[f.land] ?? 5)) / 100, notar = (kp * n('notar')) / 100, makler = (kp * n('makler')) / 100, nk = grest + notar + makler;
  const gesamt = kp + nk + n('sanierung'), ek = n('ek'), darlehen = Math.max(0, gesamt - ek);
  const zinsM = (darlehen * n('zins')) / 1200, tilgM = (darlehen * n('tilgung')) / 1200, rate = zinsM + tilgM;
  const mieteJ = n('miete') * 12, bruttoR = kp ? (mieteJ / kp) * 100 : 0, nettoR = gesamt ? ((mieteJ - n('kosten') * 12) / gesamt) * 100 : 0;
  const cf = n('miete') - n('kosten') - rate, ekR = ek ? (((cf + tilgM) * 12) / ek) * 100 : 0, faktor = mieteJ ? kp / mieteJ : 0;
  const Row = ({ l, v, b, tone }: { l: string; v: string; b?: boolean; tone?: string }) => <div className="flex justify-between gap-3 border-t border-bd py-2 text-sm"><span className={b ? 'font-semibold' : 'text-mu'}>{l}</span><span className={`num ${b ? 'font-bold' : ''} ${tone || ''}`}>{v}</span></div>;
  const I = ({ k, l, suf }: { k: keyof typeof f; l: string; suf?: string }) => <Field label={l + (suf ? ` (${suf})` : '')}><input className="inp" inputMode="decimal" value={f[k]} onChange={(e) => set(k, e.target.value)} /></Field>;
  return (
    <>
      <PageHeader title="Investitionsrechner" sub="Überschlagsrechnung für einen Immobilienkauf. Alle Werte rechnen sofort neu. Keine Anlage- oder Steuerberatung." />
      <div className="grid gap-4 lg:grid-cols-3">
        <section className="card p-4">
          <h2 className="mb-3 font-semibold">Kauf</h2>
          <div className="grid grid-cols-2 gap-3">
            <I k="kaufpreis" l="Kaufpreis" suf="€" /><I k="flaeche" l="Wohnfläche" suf="m²" />
            <Field label="Bundesland" className="col-span-2"><select className="inp" value={f.land} onChange={(e) => set('land', e.target.value)}>{Object.keys(GREST).map((b) => <option key={b} value={b}>{b} ({num(GREST[b], 1)} % GrESt)</option>)}</select></Field>
            <I k="notar" l="Notar und Grundbuch" suf="%" /><I k="makler" l="Maklergebühr" suf="%" />
            <I k="sanierung" l="Sanierungskosten" suf="€" />
          </div>
          <div className="mt-3"><Row l="Grunderwerbsteuer" v={eur(grest)} /><Row l="Notar und Grundbuch" v={eur(notar)} /><Row l="Makler" v={eur(makler)} /><Row l="Kaufnebenkosten gesamt" v={eur(nk)} /><Row l="Gesamtinvestition" v={eur(gesamt)} b /><Row l="Preis pro m²" v={n('flaeche') ? eur(kp / n('flaeche')) : '–'} /></div>
        </section>
        <section className="card p-4">
          <h2 className="mb-3 font-semibold">Finanzierung</h2>
          <div className="grid grid-cols-2 gap-3"><div className="col-span-2"><I k="ek" l="Eigenkapital" suf="€" /></div><I k="zins" l="Zinssatz" suf="% p. a." /><I k="tilgung" l="Anfangstilgung" suf="% p. a." /></div>
          <div className="mt-3"><Row l="Eigenkapitalquote" v={gesamt ? num((ek / gesamt) * 100, 1) + ' %' : '–'} /><Row l="Darlehen" v={eur(darlehen)} b /><Row l="Zinsen pro Monat" v={eur(zinsM)} /><Row l="Tilgung pro Monat" v={eur(tilgM)} /><Row l="Monatliche Rate" v={eur(rate)} b /><Row l="Zinsen im ersten Jahr" v={eur(zinsM * 12)} /></div>
        </section>
        <section className="card p-4">
          <h2 className="mb-3 font-semibold">Vermietung</h2>
          <div className="grid grid-cols-2 gap-3"><I k="miete" l="Kaltmiete" suf="€/Monat" /><I k="kosten" l="Laufende Kosten" suf="€/Monat, nicht umlagefähig" /></div>
          <div className="mt-3">
            <Row l="Miete pro m²" v={n('flaeche') ? num(n('miete') / n('flaeche')) + ' €' : '–'} />
            <Row l="Kaufpreisfaktor" v={faktor ? num(faktor, 1) : '–'} />
            <Row l="Mietrendite brutto" v={num(bruttoR) + ' %'} b />
            <Row l="Mietrendite netto" v={num(nettoR) + ' %'} />
            <Row l="Cashflow pro Monat" v={eur(cf)} b tone={cf < 0 ? 'text-ac' : 'text-ok'} />
            <Row l="Cashflow pro Jahr" v={eur(cf * 12)} tone={cf < 0 ? 'text-ac' : 'text-ok'} />
            <Row l="Eigenkapitalrendite" v={ek ? num(ekR) + ' %' : '–'} b />
          </div>
          <p className="mt-2 text-xs text-mu">Eigenkapitalrendite = (Cashflow + Tilgung) × 12 ÷ Eigenkapital, vor Steuern und ohne Wertentwicklung.</p>
        </section>
      </div>
      <p className="mt-4 text-sm text-mu">Grunderwerbsteuersätze können sich ändern. Prüfe den aktuellen Satz deines Bundeslandes vor dem Kauf.</p>
    </>
  );
}
