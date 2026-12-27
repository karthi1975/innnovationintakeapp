// The cells of one sheet, row by row, as the text a person sees. Only cells that are really in the file are visited (the HECVAT AI sheet
// reports 1 048 576 rows), and a formula gives its stored result: nothing is calculated.
import { OutcomeError } from './OutcomeError.ts';
import { dateText, type FormatKind } from './xlsxDates.ts';
import { XmlScanner } from './xmlScanner.ts';

export interface SheetRow {
  readonly number: number;
  /** The text of each cell by column (A is 1); cells without a value are left out. */
  readonly cells: ReadonlyMap<number, string>;
  /** The columns whose formula gives 0. */
  readonly zeros: ReadonlySet<number>;
}

/** What the cells of a sheet refer to. */
export interface CellSources {
  readonly strings: readonly string[];
  /** What each number format of the workbook shows. */
  readonly kinds: readonly (FormatKind | undefined)[];
  readonly from1904: boolean;
}

const LAST_COLUMN = 16_384;
const NAMED: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
/** Text held in a cell has its entities read a second time: some programs write them twice. */
export const decodedAgain = (text: string): string => (text.includes('&') ? text.replace(/&(amp|lt|gt|quot|apos);/g, (_, name: string) => NAMED[name]!) : text);

/** The column of an address such as `AB12` or `$AB$12`. */
function columnOf(ref: string | undefined): number {
  const letters = /^\$?([A-Z]{1,3})(?![A-Z])/.exec(ref ?? '')?.[1];
  let column = 0;
  for (const letter of letters ?? '') column = column * 26 + letter.charCodeAt(0) - 64;
  if (column === 0 || column > LAST_COLUMN) throw new OutcomeError('corrupt');
  return column;
}

interface Cell {
  readonly column: number;
  readonly type: string | undefined;
  readonly kind: FormatKind | undefined;
  formula?: string;
  value?: string;
  /** The pieces of rich text read so far. */
  runs?: string;
}

/** 1 and 0, or the words some programs write; anything else stays as it stands, so that it never turns into a yes. */
function yesOrNo(stored: string): string {
  const word = stored.toLowerCase();
  if (word === '1' || word === 'true') return 'true';
  return word === '0' || word === 'false' ? 'false' : stored;
}

function textOf(cell: Cell, { strings, from1904 }: CellSources): string {
  const { type } = cell;
  const value = cell.runs ?? cell.value;
  if (value === undefined) return '';
  const isFormula = cell.formula !== undefined;
  if (type === 'str' || (type === 'inlineStr' && !isFormula)) return value.trim();
  if (type === 'b') return yesOrNo(value.trim());
  if (!isFormula) {
    if (type === 's') return strings[parseInt(value, 10)] ?? '';
    if (type === 'e') return '';
  }
  const number = parseFloat(value);
  // A formula whose stored result is no number (an error) adds nothing.
  if (cell.formula !== undefined && cell.formula !== '' && Number.isNaN(number)) return '';
  return cell.kind === undefined ? String(number) : dateText(number, cell.kind, from1904);
}

/** Not for a formula shared with other cells, whose 0 was always read. */
const isZeroOfFormula = ({ formula, type, value }: Cell): boolean => formula !== undefined && formula !== '' && type !== 'str' && type !== 'b' && parseFloat(value ?? '') === 0;

export function* rowsOf(part: Buffer, sources: CellSources): Generator<SheetRow> {
  const xml = new XmlScanner(part);
  const { kinds } = sources;
  /** A cell without a style, or with one the workbook does not have, takes that of its row. */
  const kindOf = (style: string | undefined, otherwise?: FormatKind): FormatKind | undefined => {
    const index = parseInt(style ?? '', 10);
    return index >= 0 && index < kinds.length ? kinds[index] : otherwise;
  };
  let inData = false;
  let number = 0;
  let row: Map<number, string> | undefined;
  let zeros = new Set<number>();
  let rowKind: FormatKind | undefined;
  let cell: Cell | undefined;
  let into: 'formula' | 'value' | undefined;
  for (let token = xml.next(); token !== 'end'; token = xml.next()) {
    if (token === 'text') {
      if (cell === undefined || into === undefined) continue;
      const again = into === 'value' && !xml.literal && (cell.type === 'str' || cell.type === 'inlineStr');
      cell[into] += again ? decodedAgain(xml.text) : xml.text;
      continue;
    }
    const { name } = xml;
    if (token === 'open') {
      if (name === 'sheetData') inData = true;
      else if (name === 'row' && inData) {
        const given = parseInt(xml.attribute('r') ?? '', 10);
        number = given >= 0 ? given : number + 1;
        row = new Map();
        if (zeros.size > 0) zeros = new Set();
        rowKind = kindOf(xml.attribute('s'));
      } else if (name === 'c' && row !== undefined) {
        const style = xml.attribute('s');
        cell = { column: columnOf(xml.attribute('r')), type: xml.attribute('t'), kind: parseInt(style ?? '', 10) === 0 ? rowKind : kindOf(style, rowKind) };
        into = undefined;
      } else if (cell !== undefined && (name === 'f' || name === 'v' || name === 'is' || name === 't')) {
        // Each starts anew: what counts is the last text, or the pieces kept at the end of each run (`r`), as in the shared table.
        into = name === 'f' ? 'formula' : 'value';
        cell[into] = '';
        if (name === 'is' || name === 'v') delete cell.runs;
      }
    } else if (name === 'r' && cell !== undefined && into === 'value') {
      cell.runs = (cell.runs ?? '') + (cell.value ?? '');
      cell.value = '';
    } else if (name === 'c' && row !== undefined && cell !== undefined) {
      if (cell.formula !== undefined || cell.value !== undefined) {
        row.set(cell.column, textOf(cell, sources));
        if (isZeroOfFormula(cell)) zeros.add(cell.column);
        else zeros.delete(cell.column);
      }
      cell = undefined;
    } else if (name === 'row' && row !== undefined) {
      yield { number, cells: row, zeros };
      row = undefined;
    } else if (name === 'sheetData') inData = false;
  }
}
