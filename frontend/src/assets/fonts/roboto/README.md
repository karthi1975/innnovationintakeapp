# Roboto for the PDF export

`Roboto-Regular.ttf` and `Roboto-Medium.ttf` (Roboto 3.016, the "Roboto Classic" release) are copied unchanged from the `pdfmake` package
(`node_modules/pdfmake/fonts/Roboto/`), which already ships them. Licence: SIL Open Font License 1.1 (`OFL.txt`, in this folder).
They are fetched only when a PDF is made (`components/export/pdfFont.ts`); nothing here is part of the first page load.
Medium is the bold of the PDF. The letters the fonts have are listed in `components/export/pdfCoverage.ts`.
