// Test support: the text a made PDF really shows, read back out of its bytes the way a search or a copy would (through each font's ToUnicode
// map), and which fonts drew it. Nothing in the app imports it.
import { inflateSync } from 'node:zlib';

export interface PdfReadBack {
  /** All the text, in drawing order, as a person would copy it (words joined as drawn). */
  text: string;
  /** The names of the fonts that drew text (a bold and a regular piece use two). */
  fontsUsed: string[];
  /** How many fonts carry a ToUnicode map (what makes the text searchable and copyable). */
  searchableFonts: number;
}

const utf16 = (spaced: string): string => {
  const hex = spaced.replace(/\s+/g, '');
  let out = '';
  for (let i = 0; i + 3 < hex.length + 1; i += 4) out += String.fromCharCode(parseInt(hex.slice(i, i + 4), 16));
  return out;
};

/** `beginbfchar` and `beginbfrange` sections: glyph number (2 bytes) to text. */
function parseCmap(cmap: string): Map<number, string> {
  const map = new Map<number, string>();
  for (const block of cmap.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const m of (block[1] ?? '').matchAll(/<([0-9a-fA-F\s]+)>\s*<([0-9a-fA-F\s]+)>/g)) map.set(parseInt(m[1] ?? '', 16), utf16(m[2] ?? ''));
  }
  for (const block of cmap.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    // `<from> <to> [<text> <text> ...]`, one text for each glyph; or `<from> <to> <text>`, counting up from it.
    for (const m of (block[1] ?? '').matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(?:\[([^\]]*)\]|<([0-9a-fA-F\s]+)>)/g)) {
      const from = parseInt(m[1] ?? '', 16);
      const to = parseInt(m[2] ?? '', 16);
      if (m[3] !== undefined) {
        [...m[3].matchAll(/<([0-9a-fA-F\s]+)>/g)].forEach((u, i) => map.set(from + i, utf16(u[1] ?? '')));
      } else {
        const start = (m[4] ?? '').replace(/\s+/g, '');
        const last = parseInt(start.slice(-4), 16);
        for (let g = from; g <= to; g += 1) map.set(g, utf16(start.slice(0, -4)) + String.fromCharCode(last + g - from));
      }
    }
  }
  return map;
}

export async function readBackPdf(blob: Blob): Promise<PdfReadBack> {
  const raw = Buffer.from(await blob.arrayBuffer());
  const whole = raw.toString('latin1');
  const objects = new Map<number, { dict: string; stream: string | null }>();
  for (const m of whole.matchAll(/(\d+) 0 obj\s*([\s\S]*?)endobj/g)) {
    const body = m[2] ?? '';
    const s = body.indexOf('stream');
    const dict = s < 0 ? body : body.slice(0, s);
    let stream: string | null = null;
    if (s >= 0) {
      const start = body.slice(s + 6).startsWith('\r\n') ? s + 8 : s + 7;
      const end = body.lastIndexOf('endstream');
      const bytes = Buffer.from(body.slice(start, end), 'latin1');
      try {
        stream = (/FlateDecode/.test(dict) ? inflateSync(bytes) : bytes).toString('latin1');
      } catch {
        stream = null;
      }
    }
    objects.set(Number(m[1]), { dict, stream });
  }
  // Font objects that carry a ToUnicode map, and the names ("F1") the pages use for font objects.
  const cmapOf = new Map<number, Map<number, string>>();
  for (const [id, o] of objects) {
    const to = /\/ToUnicode (\d+) 0 R/.exec(o.dict);
    const stream = to ? objects.get(Number(to[1]))?.stream : null;
    if (to && stream) cmapOf.set(id, parseCmap(stream));
  }
  const fontOfName = new Map<string, number>();
  for (const m of whole.matchAll(/\/(F\d+) (\d+) 0 R/g)) fontOfName.set(m[1] ?? '', Number(m[2]));
  let text = '';
  const used = new Set<string>();
  for (const o of objects.values()) {
    if (!o.stream || !/ Tf/.test(o.stream)) continue;
    let font = '';
    for (const line of o.stream.split('\n')) {
      const tf = /^\/(F\d+) [\d.]+ Tf/.exec(line);
      if (tf) font = tf[1] ?? '';
      const tj = /^\[(.*)\] TJ/.exec(line);
      if (!tj) continue;
      used.add(font);
      const cmap = cmapOf.get(fontOfName.get(font) ?? -1);
      for (const h of (tj[1] ?? '').matchAll(/<([0-9a-fA-F]+)>/g)) {
        const hex = h[1] ?? '';
        if (cmap) for (let i = 0; i < hex.length; i += 4) text += cmap.get(parseInt(hex.slice(i, i + 4), 16)) ?? '\uFFFD';
        else text += new TextDecoder('windows-1252').decode(Buffer.from(hex, 'hex'));
      }
    }
  }
  return { text, fontsUsed: [...used], searchableFonts: cmapOf.size };
}
