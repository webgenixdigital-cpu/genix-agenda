// PDF de texto simples, sem biblioteca: Helvetica (fonte padrão de todo leitor), A4, com quebra de
// linha e de página. Só caracteres do português (WinAnsi); o resto (emoji) sai do texto.
export type PdfLine = { kind: "title" | "h" | "q" | "p"; text: string };

// larguras da Helvetica (1/1000 do corpo) de 32 a 126; letra acentuada usa a da letra base
const W = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
const STYLE = {
  title: { size: 20, lead: 26, bold: true, before: 0 },
  h: { size: 15, lead: 20, bold: true, before: 20 },
  q: { size: 11.5, lead: 16, bold: true, before: 9 },
  p: { size: 11.5, lead: 16, bold: false, before: 2 },
} as const;
const X = 56, TOP = 780, BOTTOM = 64, WIDTH = 483;

const clean = (s: string) =>
  s.normalize("NFC").replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, "-").replace(/…/g, "...").replace(/•/g, "-").replace(/[\t\u00a0\u202f]/g, " ").replace(/[^\n\x20-\x7e\xa1-\xff]/g, "");

function width(s: string, size: number, bold: boolean) {
  let n = 0;
  for (const ch of s) {
    const c = ch.normalize("NFD").charCodeAt(0);
    n += W[c - 32] ?? 556;
  }
  return (n * size * (bold ? 1.08 : 1)) / 1000;
}

function wrap(text: string, size: number, bold: boolean) {
  const out: string[] = [];
  for (const row of text.split("\n")) {
    let line = "";
    for (let word of row.split(/ +/)) {
      if (width(line ? `${line} ${word}` : word, size, bold) <= WIDTH) { line = line ? `${line} ${word}` : word; continue; }
      if (line) out.push(line);
      // palavra maior que a linha (link): corta
      while (width(word, size, bold) > WIDTH) {
        let i = word.length - 1;
        while (i > 1 && width(word.slice(0, i), size, bold) > WIDTH) i--;
        out.push(word.slice(0, i));
        word = word.slice(i);
      }
      line = word;
    }
    out.push(line);
  }
  return out;
}

export function buildPdf(lines: PdfLine[], title: string): Buffer {
  const pages: string[][] = [[]];
  let y = TOP;
  const next = () => { pages.push([]); y = TOP; };
  for (const l of lines) {
    const st = STYLE[l.kind];
    const rows = wrap(clean(l.text), st.size, st.bold);
    if (y < TOP) y -= st.before;
    // título não fica sozinho no fim da página
    if (l.kind !== "p" && y - rows.length * st.lead - 34 < BOTTOM) next();
    for (const r of rows) {
      if (y < BOTTOM) next();
      const esc = r.replace(/[\\()]/g, "\\$&");
      pages[pages.length - 1].push(`BT /${st.bold ? "F2" : "F1"} ${st.size} Tf ${X} ${y.toFixed(1)} Td (${esc}) Tj ET`);
      y -= st.lead;
    }
  }

  const objs: Buffer[] = [];
  const obj = (s: string | Buffer) => objs.push(Buffer.isBuffer(s) ? s : Buffer.from(s, "latin1"));
  const kids = pages.map((_, i) => `${6 + i * 2} 0 R`).join(" ");
  obj("<< /Type /Catalog /Pages 2 0 R /Lang (pt-BR) >>");
  obj(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
  obj("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  obj("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  obj(`<< /Title (${clean(title).replace(/\n/g, " ").replace(/[\\()]/g, "\\$&")}) /Producer (Genix Agenda) >>`);
  pages.forEach((p, i) => {
    const n = `${i + 1} de ${pages.length}`;
    const body = Buffer.from([...p, `BT /F1 9 Tf ${(X + WIDTH - width(n, 9, false)).toFixed(1)} 36 Td (${n}) Tj ET`].join("\n"), "latin1");
    obj(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${7 + i * 2} 0 R >>`);
    obj(Buffer.concat([Buffer.from(`<< /Length ${body.length} >>\nstream\n`), body, Buffer.from("\nendstream")]));
  });

  const parts: Buffer[] = [Buffer.from("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n", "latin1")];
  let size = parts[0].length;
  const at: number[] = [];
  objs.forEach((o, i) => {
    at.push(size);
    const b = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`), o, Buffer.from("\nendobj\n")]);
    parts.push(b);
    size += b.length;
  });
  parts.push(Buffer.from(
    `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${size}\n%%EOF\n`));
  return Buffer.concat(parts);
}
