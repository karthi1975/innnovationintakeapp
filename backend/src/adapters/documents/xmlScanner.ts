// A small XML reader for the parts of a spreadsheet: one step at a time over the bytes, so a part is never held as one long string and
// reading can stop anywhere. It knows the five entities of XML and character numbers and nothing else: a DOCTYPE is passed over unread, so
// no entity can be defined, expanded or fetched. XML that is not well formed throws `corrupt`; a part that just stops is read up to there.
// Each byte is looked at a fixed number of times, whatever the part holds.
import { OutcomeError } from './OutcomeError.ts';

export const XML_LIMITS = { depth: 256, attributes: 1000 } as const;

export type XmlToken = 'open' | 'close' | 'text' | 'end';

const LT = 0x3c;
const GT = 0x3e;
const SLASH = 0x2f;
const BANG = 0x21;
const QUESTION = 0x3f;
const DOUBLE = 0x22;
const SINGLE = 0x27;
const OPEN_BRACKET = 0x5b;
const CLOSE_BRACKET = 0x5d;

/** The white space of XML. Not `\\s`, which shares letters with NAME (a no-break space): the two side by side would try every split. */
const SPACE = '[ \\t\\r\\n]';
const NAME = '[:A-Za-z_\\u0080-\\uffff][-:.\\w\\u0080-\\uffff]*';
const TAG_NAME = new RegExp(`${NAME}(?=${SPACE}|$)`, 'y');
const CLOSING = new RegExp(`^(${NAME})${SPACE}*$`);
const ATTRIBUTE = new RegExp(`${SPACE}+(${NAME})${SPACE}*=${SPACE}*(?:"([^"<]*)"|'([^'<]*)')`, 'y');
const DECLARATION = new RegExp(
  `^<\\?xml${SPACE}+version${SPACE}*=${SPACE}*["']1\\.\\d+["'](?:${SPACE}+encoding${SPACE}*=${SPACE}*["'][A-Za-z][\\w.-]*["'])?(?:${SPACE}+standalone${SPACE}*=${SPACE}*["'](?:yes|no)["'])?${SPACE}*\\?>`,
);
// eslint-disable-next-line no-control-regex -- these are the characters XML does not allow
const NOT_ALLOWED = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/;
const ENTITY = /&(?:#(\d{1,20});|#x([\da-fA-F]{1,20});|(amp|lt|gt|quot|apos);)?/g;
const NAMED: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

const corrupt = (): OutcomeError => new OutcomeError('corrupt');

/** Text as written in the file, with its entities read. */
function decoded(raw: string): string {
  if (NOT_ALLOWED.test(raw)) throw corrupt();
  if (!raw.includes('&')) return raw;
  return raw.replace(ENTITY, (_, decimal?: string, hex?: string, name?: string) => {
    if (name !== undefined) return NAMED[name]!;
    const code = decimal !== undefined ? Number(decimal) : hex !== undefined ? parseInt(hex, 16) : NaN;
    if (!(code <= 0x10ffff) || (code >= 0xd800 && code <= 0xdfff)) throw corrupt();
    const char = String.fromCodePoint(code);
    if (NOT_ALLOWED.test(char)) throw corrupt();
    return char;
  });
}

export class XmlScanner {
  /** The name of the tag just opened or closed, as written (with its prefix). */
  name = '';
  /** The text just read. */
  text = '';
  /** True when that text stood in CDATA: it is exactly what it says, so nothing in it is an entity. */
  literal = false;
  private readonly bytes: Buffer;
  private readonly first: number;
  private at: number;
  private readonly open: string[] = [];
  private attributes = new Map<string, string>();
  private selfClosed = false;
  private rootSeen = false;

  constructor(bytes: Buffer) {
    this.bytes = bytes;
    this.first = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 3 : 0; // a byte order mark
    this.at = this.first;
  }

  /** An attribute of the tag just opened. */
  attribute(name: string): string | undefined {
    const raw = this.attributes.get(name);
    return raw === undefined ? undefined : decoded(raw.replace(/\r\n|[\t\r\n]/g, ' '));
  }

  /** The next tag or piece of text. CDATA is text; comments, instructions and a DOCTYPE are passed over. */
  next(): XmlToken {
    if (this.selfClosed) {
      this.selfClosed = false;
      this.open.pop();
      return 'close';
    }
    const { bytes } = this;
    while (this.at < bytes.length) {
      const start = this.at;
      if (bytes[start] !== LT) {
        const next = bytes.indexOf(LT, start);
        this.at = next < 0 ? bytes.length : next;
        const raw = bytes.toString('utf8', start, this.at);
        if (this.open.length > 0) {
          if (raw.includes(']]>')) throw corrupt();
          this.text = decoded(raw);
          this.literal = false;
          return 'text';
        }
        if (/[^ \t\r\n]/.test(raw)) throw corrupt(); // words outside the root
        continue;
      }
      const kind = bytes[start + 1];
      if (kind === BANG || kind === QUESTION) {
        if (this.pass(start, kind)) return 'text';
        continue;
      }
      const end = this.tagEnd(start + 1);
      if (end < 0) break; // the part stops inside a tag
      this.at = end + 1;
      if (kind === SLASH) return this.closing(bytes.toString('utf8', start + 2, end));
      return this.opening(start, end);
    }
    this.at = bytes.length;
    return 'end';
  }

  /** Where the `>` of a tag stands; one inside quotes does not count. A `<` may stand nowhere in a tag. */
  private tagEnd(from: number): number {
    const { bytes } = this;
    let quote = 0;
    for (let i = from; i < bytes.length; i++) {
      const b = bytes[i];
      if (b === LT) throw corrupt();
      if (quote !== 0) {
        if (b === quote) quote = 0;
      } else if (b === GT) return i;
      else if (b === DOUBLE || b === SINGLE) quote = b;
    }
    return -1;
  }

  private closing(source: string): XmlToken {
    const name = CLOSING.exec(source)?.[1];
    if (name === undefined || name !== this.open.pop()) throw corrupt();
    this.name = name;
    return 'close';
  }

  private opening(start: number, end: number): XmlToken {
    const empty = this.bytes[end - 1] === SLASH;
    const source = this.bytes.toString('utf8', start + 1, empty ? end - 1 : end);
    TAG_NAME.lastIndex = 0;
    const name = TAG_NAME.exec(source)?.[0];
    if (name === undefined || (this.rootSeen && this.open.length === 0) || this.open.length >= XML_LIMITS.depth) throw corrupt();
    this.rootSeen = true;
    this.name = name;
    this.readAttributes(source, name.length);
    this.open.push(name);
    this.selfClosed = empty;
    return 'open';
  }

  private readAttributes(source: string, from: number): void {
    if (this.attributes.size > 0) this.attributes = new Map();
    let at = from;
    while (at < source.length) {
      ATTRIBUTE.lastIndex = at;
      const found = ATTRIBUTE.exec(source);
      if (found === null) {
        if (/^[ \t\r\n]+$/.test(source.slice(at))) return;
        throw corrupt();
      }
      const value = found[2] ?? found[3] ?? '';
      if (this.attributes.has(found[1]!) || this.attributes.size >= XML_LIMITS.attributes) throw corrupt();
      if (value.includes('&') || NOT_ALLOWED.test(value)) decoded(value); // throws when it is not allowed
      this.attributes.set(found[1]!, value);
      at = ATTRIBUTE.lastIndex;
    }
  }

  /** Moves past a comment, an instruction, CDATA or a DOCTYPE; true when that was text (CDATA with something in it). */
  private pass(start: number, kind: number): boolean {
    const { bytes } = this;
    const starts = (word: string): boolean => bytes.toString('latin1', start, start + word.length) === word;
    if (kind === QUESTION) {
      const head = bytes.toString('latin1', start, start + 300);
      const end = this.passTo('?>', start + 2);
      if (!end) return false;
      // The declaration stands only at the start; any other instruction has a name.
      const isDeclaration = /^<\?xml[^\w:.-]/i.test(head);
      if (isDeclaration ? start !== this.first || !DECLARATION.test(head) : !/^<\?[:A-Za-z_\x80-\xff]/.test(head)) throw corrupt();
      return false;
    }
    if (starts('<!--')) {
      if (this.passTo('--', start + 4) && this.at < bytes.length && bytes[this.at++] !== GT) throw corrupt();
      return false;
    }
    if (starts('<![CDATA[')) {
      if (this.open.length === 0) throw corrupt();
      if (!this.passTo(']]>', start + 9) || this.at === start + 12) return false; // it never ends, or it is empty
      this.text = bytes.toString('utf8', start + 9, this.at - 3);
      if (NOT_ALLOWED.test(this.text)) throw corrupt();
      this.literal = true;
      return true;
    }
    if (!starts('<!DOCTYPE') || this.rootSeen) {
      if (bytes.length - start >= 9) throw corrupt();
      this.at = bytes.length;
      return false;
    }
    let quote = 0;
    let inside = false;
    for (let i = start + 9; i < bytes.length; i++) {
      const b = bytes[i];
      if (quote !== 0) {
        if (b === quote) quote = 0;
      } else if (b === DOUBLE || b === SINGLE) quote = b;
      else if (b === OPEN_BRACKET) inside = true;
      else if (b === CLOSE_BRACKET) inside = false;
      else if (b === GT && !inside) {
        this.at = i + 1;
        return false;
      }
    }
    this.at = bytes.length;
    return false;
  }

  /** Moves past the next `end`; false when there is none, and then the part is at its end. */
  private passTo(end: string, from: number): boolean {
    const found = this.bytes.indexOf(end, from, 'latin1');
    this.at = found < 0 ? this.bytes.length : found + end.length;
    return found >= 0;
  }
}
