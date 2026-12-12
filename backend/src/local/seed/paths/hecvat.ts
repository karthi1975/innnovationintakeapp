export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// The sample HECVAT (ARCH-local-mock 2.4): a small workbook in the HECVAT 4.x shape (a "START HERE" sheet that names the
// version, then rows with an id, a question and an answer), generated here at seed time. Every answer is made up and the
// "vendor" is invented. No file is committed.
import ExcelJS from 'exceljs';

const ROWS: Record<string, [string, string, string, string][]> = {
  Organization: [
    ['DOCU-01', 'Does your organization have a documented information security policy?', 'Yes', 'Reviewed every year (made-up answer).'],
    ['DOCU-02', 'Is a person named as responsible for information security?', 'Yes', 'A made-up security lead.'],
  ],
  Product: [
    ['APPL-01', 'Is the product tested for common security flaws before each release?', 'Yes', 'Made-up answer.'],
    ['APPL-02', 'Can customers export their own data?', 'No', 'Made-up answer.'],
  ],
  Infrastructure: [['DATA-01', 'Is customer data encrypted when stored?', 'Yes', 'Made-up answer.']],
  Privacy: [['PRIV-01', 'Does the vendor publish how it handles personal information?', 'Yes', 'Made-up answer.']],
};

/** A made-up HECVAT-shaped workbook for the invented vendor "Example Vendor Inc.". */
export async function buildSampleHecvat(): Promise<Uint8Array> {
  const book = new ExcelJS.Workbook();
  const start = book.addWorksheet('START HERE');
  start.addRow([null, null, null, null, null, 'Version 4.1.6']);
  start.addRow(['Sample file for the local test data. Example Vendor Inc. is an invented company.']);
  start.addRow(['GNRL-01', 'Vendor name', 'Example Vendor Inc.']);
  for (const [name, rows] of Object.entries(ROWS)) {
    const sheet = book.addWorksheet(name);
    for (const row of rows) sheet.addRow(row);
  }
  return new Uint8Array(await book.xlsx.writeBuffer());
}
