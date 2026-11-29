import type { Org } from './supabase';
import { de, todayISO } from './format';

export const escHtml = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const nl = (s: string) => escHtml(s).replace(/\n/g, '<br>');

/** Briefkopf im DIN-5008-Stil mit Logo, Absenderzeile und Empfänger */
export function letterHead(org: Org, empfaenger: string[], titel: string) {
  const logo = new URL('./logo.png', location.href).href;
  return `<div class="kopf"><div class="kt">${nl(org.briefkopf || org.absender || org.name)}</div><img src="${logo}" alt=""></div>
  <div class="abs">${escHtml(org.absender || org.name)}</div>
  <div class="emp">${empfaenger.filter(Boolean).map(escHtml).join('<br>')}</div>
  <div class="dat">${escHtml(org.ort)}${org.ort ? ', ' : ''}${de(todayISO())}</div>
  <h2>${escHtml(titel)}</h2>`;
}
export const letterFoot = (org: Org) => `<div class="fuss">${nl([org.bankverbindung, org.fusszeile].filter(Boolean).join('\n'))}</div>`;

const CSS = `@page{size:A4;margin:20mm 20mm 18mm 25mm}*{box-sizing:border-box}body{font:11pt/1.45 Arial,Helvetica,sans-serif;color:#222;margin:0}
section{page-break-after:always;min-height:240mm;position:relative}section:last-child{page-break-after:auto}
.kopf{display:flex;justify-content:space-between;align-items:flex-start;gap:20px}.kopf img{height:16mm}.kt{white-space:pre-line;font-size:9.5pt;color:#555}
.abs{margin-top:14mm;font-size:7.5pt;text-decoration:underline;color:#555}.emp{margin-top:2mm;min-height:27mm}.dat{text-align:right;margin:6mm 0}
h2{font-size:12.5pt;margin:4mm 0 5mm}table{width:100%;border-collapse:collapse;margin:3mm 0}td,th{padding:1.6mm 1mm;border-bottom:.3pt solid #bbb;text-align:left}td.n,th.n{text-align:right;font-variant-numeric:tabular-nums}
tr.sum td{border-top:1pt solid #222;border-bottom:0;font-weight:bold}.fuss{position:absolute;bottom:0;left:0;right:0;border-top:.3pt solid #bbb;padding-top:2mm;font-size:8pt;color:#666;white-space:pre-line}
.hint{font-size:8.5pt;color:#777}@media screen{body{background:#eee}section{background:#fff;width:210mm;margin:10mm auto;padding:20mm 20mm 18mm 25mm;min-height:297mm}}`;

/** Öffnet die Schreiben in einem neuen Fenster und startet den Druckdialog (dort „Als PDF sichern“ wählbar) */
export function printDocs(title: string, sections: string[]) {
  const w = window.open('', '_blank');
  if (!w) return false;
  w.document.write(`<!doctype html><html lang="de"><head><meta charset="utf-8"><title>${escHtml(title)}</title><style>${CSS}</style></head><body>${sections.map((s) => `<section>${s}</section>`).join('')}</body></html>`);
  w.document.close();
  const go = () => { w.focus(); w.print(); };
  const imgs = Array.from(w.document.images);
  if (imgs.every((i) => i.complete)) setTimeout(go, 150); else { let n = 0; imgs.forEach((i) => i.addEventListener('load', () => { if (++n === imgs.length) go(); })); setTimeout(go, 2500); }
  return true;
}
