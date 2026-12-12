// pdfmake's browser build and its standard-font container are plain files; the package types cover only the main entry.
declare module 'pdfmake/build/pdfmake' {
  export * from 'pdfmake';
}
declare module 'pdfmake/build/standard-fonts/Helvetica' {
  import type { TFontContainer } from 'pdfmake/interfaces';
  const container: TFontContainer;
  export default container;
}
