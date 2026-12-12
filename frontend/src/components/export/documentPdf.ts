// The Lean Business Case (or any produced document) as a PDF, from the issued snapshot alone: never from live answers.
import type { DocumentSnapshotView } from '@intake/shared/api/doors';
import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces';
import { baseDefinition, blockContent, longDate, NOT_ANSWERED, SAMPLE_NOTICE, type ExportMeta } from './pdfCommon.ts';

export function documentPdfDefinition(snapshot: DocumentSnapshotView, meta: ExportMeta): TDocumentDefinitions {
  const { model } = snapshot;
  const content: Content[] = [{ text: model.title, style: 'h1', headlineLevel: 1 }];
  if (meta.reference) content.push({ text: `Request ${meta.reference}${meta.requestTitle ? `: ${meta.requestTitle}` : ''}`, style: 'meta' });
  content.push({ text: `Version ${snapshot.seq}. Issued ${longDate(snapshot.issuedAt)}.`, style: 'meta' });
  if (meta.sample) content.push({ text: SAMPLE_NOTICE, style: 'banner' });
  model.sections.forEach((s, i) => {
    if (s.group !== undefined && s.group !== model.sections[i - 1]?.group) content.push({ text: s.group, style: 'meta', margin: [0, 8, 0, 0] });
    content.push({ text: s.heading, style: 'h2', headlineLevel: 2 });
    if (s.empty) {
      content.push({ text: NOT_ANSWERED });
      if (s.guidance) content.push({ text: s.guidance, style: 'meta' });
    } else for (const b of s.blocks) content.push(...blockContent(b));
  });
  const title = `${model.title}${meta.reference ? `, ${meta.reference}` : ''}, version ${snapshot.seq}`;
  return baseDefinition(title, content, meta);
}
