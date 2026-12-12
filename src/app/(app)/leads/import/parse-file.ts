/**
 * Read spreadsheets in the browser, so big files never have to be uploaded whole:
 * CSV/TSV (any delimiter), text pasted from Excel or Google Sheets, and .xlsx workbooks
 * (a zip of XML files, unpacked with the browser's own DecompressionStream).
 */

export type Table = { headers: string[]; rows: string[][]; sheet?: string };

export const MAX_ROWS = 5000;

export async function readFile(file: File): Promise<Table> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".xls")) throw new Error("Old .xls files can't be read. In Excel, use File → Save As → .xlsx or CSV, then upload that.");
  if (name.endsWith(".numbers")) throw new Error("Numbers files can't be read. In Numbers, use File → Export To → CSV or Excel.");
  if (name.endsWith(".xlsx") || name.endsWith(".xlsm")) return readXlsx(await file.arrayBuffer());
  if (file.size > 20 * 1024 * 1024) throw new Error("That file is over 20 MB. Split it into smaller files.");
  return parseText(await file.text());
}

/** CSV, TSV or cells pasted from a spreadsheet. */
export function parseText(text: string): Table {
  const clean = text.replace(/^﻿/, "");
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? "";
  const counts = { "\t": 0, ",": 0, ";": 0, "|": 0 } as Record<string, number>;
  for (const ch of firstLine) if (ch in counts) counts[ch]++;
  const [best, n] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  const delim = n > 0 ? best : ",";
  return toTable(parseDelimited(clean, delim));
}

function parseDelimited(s: string, d: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += c;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === d) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

/** Find the header row (skipping title lines), drop empty rows and columns. */
function toTable(all: string[][], sheet?: string): Table {
  const filled = (r: string[]) => r.filter((c) => c?.trim()).length;
  const top = all.slice(0, 15);
  const widest = Math.max(0, ...top.map(filled));
  const h = top.findIndex((r) => filled(r) >= Math.max(2, Math.ceil(widest * 0.6)));
  if (h < 0) throw new Error("Couldn't find any columns. The first row should have headings such as Name, Phone, Email.");
  const headers = all[h].map((c) => c.trim());
  let rows = all.slice(h + 1).filter((r) => filled(r) > 0);
  if (rows.length > MAX_ROWS) throw new Error(`That sheet has ${rows.length.toLocaleString()} rows. Import up to ${MAX_ROWS.toLocaleString()} at a time: split the file and import each part.`);
  const width = Math.max(headers.length, ...rows.map((r) => r.length));
  const keep = Array.from({ length: width }, (_, i) => !!headers[i] || rows.some((r) => r[i]?.trim()));
  const pick = (r: string[]) => r.map((c) => c ?? "").filter((_, i) => keep[i]);
  const hdr = Array.from({ length: width }, (_, i) => headers[i] ?? "").filter((_, i) => keep[i]);
  rows = rows.map((r) => pick(Array.from({ length: width }, (_, i) => r[i] ?? "")));
  if (!rows.length) throw new Error("The sheet has headings but no rows.");
  return { headers: hdr, rows, sheet };
}

/* ---------- xlsx ---------- */

async function readXlsx(buf: ArrayBuffer): Promise<Table> {
  const files = await unzip(buf, (n) => n === "xl/workbook.xml" || n === "xl/_rels/workbook.xml.rels" || n === "xl/sharedStrings.xml" || /^xl\/worksheets\/[^/]+\.xml$/.test(n));
  const xml = (n: string) => (files.has(n) ? new DOMParser().parseFromString(files.get(n)!, "application/xml") : null);
  const wb = xml("xl/workbook.xml");
  const rels = xml("xl/_rels/workbook.xml.rels");
  if (!wb) throw new Error("This doesn't look like an Excel file.");

  const strings: string[] = [];
  const ss = xml("xl/sharedStrings.xml");
  if (ss) for (const si of Array.from(ss.getElementsByTagName("si"))) strings.push(Array.from(si.getElementsByTagName("t")).map((t) => t.textContent ?? "").join(""));

  // Use the first sheet that has data.
  const sheets = Array.from(wb.getElementsByTagName("sheet")).map((s) => {
    const rid = s.getAttribute("r:id") ?? s.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id");
    const rel = rels ? Array.from(rels.getElementsByTagName("Relationship")).find((r) => r.getAttribute("Id") === rid) : null;
    const target = rel?.getAttribute("Target")?.replace(/^\/?(xl\/)?/, "") ?? "";
    return { name: s.getAttribute("name") ?? "Sheet", path: `xl/${target}` };
  });
  if (!sheets.length) sheets.push(...[...files.keys()].filter((k) => k.startsWith("xl/worksheets/")).map((path) => ({ name: "Sheet", path })));

  for (const sheet of sheets) {
    const doc = xml(sheet.path);
    if (!doc) continue;
    const grid: string[][] = [];
    for (const row of Array.from(doc.getElementsByTagName("row"))) {
      const r = Number(row.getAttribute("r") ?? grid.length + 1) - 1;
      const cells: string[] = [];
      let next = 0;
      for (const c of Array.from(row.getElementsByTagName("c"))) {
        const ref = c.getAttribute("r");
        const col = ref ? colIndex(ref) : next;
        next = col + 1;
        const t = c.getAttribute("t");
        const v = c.getElementsByTagName("v")[0]?.textContent ?? "";
        let val = v;
        if (t === "s") val = strings[Number(v)] ?? "";
        else if (t === "inlineStr") val = Array.from(c.getElementsByTagName("t")).map((x) => x.textContent ?? "").join("");
        else if (t === "b") val = v === "1" ? "TRUE" : "FALSE";
        else if (!t || t === "n") val = fixFloat(v);
        cells[col] = val;
      }
      grid[r] = Array.from({ length: cells.length }, (_, i) => cells[i] ?? "");
      if (grid.length > MAX_ROWS + 50) break;
    }
    const rows = Array.from({ length: grid.length }, (_, i) => grid[i] ?? []);
    if (rows.some((r) => r.some((c) => c.trim()))) return toTable(rows, sheet.name);
  }
  throw new Error("The workbook is empty.");
}

/** 971501234567 can come out as 971501234567.0001; tidy floats without breaking decimals like 1.5. */
function fixFloat(v: string) {
  const n = Number(v);
  if (!v || Number.isNaN(n)) return v;
  return Number.isInteger(n) ? String(n) : String(Number(n.toPrecision(12)));
}

function colIndex(ref: string) {
  let n = 0;
  for (const ch of ref.replace(/\d+$/, "")) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

async function unzip(buf: ArrayBuffer, want: (name: string) => boolean): Promise<Map<string, string>> {
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("This doesn't look like an Excel (.xlsx) file.");
  const total = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  const out = new Map<string, string>();
  const dec = new TextDecoder();
  for (let n = 0; n < total; n++) {
    if (view.getUint32(p, true) !== 0x02014b50) break;
    const method = view.getUint16(p + 10, true);
    const size = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const local = view.getUint32(p + 42, true);
    const name = dec.decode(bytes.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (!want(name)) continue;
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const data = bytes.subarray(start, start + size);
    if (method === 0) out.set(name, dec.decode(data));
    else if (method === 8) out.set(name, await inflate(data));
    else throw new Error("This Excel file uses compression the browser can't read. Save it as CSV and try again.");
  }
  return out;
}

async function inflate(data: Uint8Array): Promise<string> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Response(stream).text();
}
