/** CSV für Excel (deutsch): Semikolon als Trenner, UTF-8 mit BOM, Felder in Anführungszeichen */
export function downloadCsv(filename: string, rows: (string | number | null | undefined)[][]) {
  const csv = '﻿' + rows.map((r) => r.map((c) => {
    let s = String(c ?? '');
    if (/^[=+\-@]/.test(s) && !/^-?\d/.test(s)) s = "'" + s; // keine Formeln aus Daten ausführen lassen
    return '"' + s.replace(/"/g, '""') + '"';
  }).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
