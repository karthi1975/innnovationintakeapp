/**
 * Template editor for a document the app produces: a title pattern, then sections, each with a heading and the
 * sources its text comes from. Source pickers offer only what exists: a question of this request type, a detail of
 * the request, the confirmed committee summary, or the governance outcome. Nothing is typed as code.
 *
 * HCI: Constraints (sources come from lists; the title accepts only {title} and {reference}), Mapping (questions by
 * their wording), Feedback (an empty section is said to be empty), Equity (every control is labelled with its section).
 */
import { Text, makeStyles, tokens } from '@fluentui/react-components';
import type { DocumentTemplate, TemplateSection, TemplateSource } from '@intake/shared/definitions/doors';
import { TEMPLATE_SYSTEM_SOURCES } from '@intake/shared/definitions/registries';
import type { Question } from '@intake/shared/definitions/types';
import { brand } from '../../../theme/colors.ts';
import { density, textStyle } from '../../../theme/density.ts';
import { AppButton } from '../../common/index.ts';
import { border, pad, radius } from '../../common/styles.ts';
import { freshId } from '../conditionModel.ts';
import { CommitInput, CommitTextarea, SelectField } from '../controls.tsx';
import { useKeptAdd } from '../useKeptAdd.ts';
import { SYSTEM_SOURCE_NAMES } from './doorModel.ts';

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field },
  section: { display: 'flex', flexDirection: 'column', rowGap: density.gap.inline, ...border(brand.saltFlat), ...radius(tokens.borderRadiusMedium), ...pad(density.pad.rowV, density.pad.rowH), backgroundColor: brand.white },
  heading: { ...textStyle.heading },
  actions: { display: 'flex', flexWrap: 'wrap', columnGap: density.gap.inline, rowGap: density.gap.tight, alignItems: 'flex-end' },
  list: { listStyleType: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', rowGap: density.gap.tight },
  source: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: density.gap.inline, ...textStyle.body },
  note: { ...textStyle.small, color: brand.slateGray, margin: 0 },
  picker: { display: 'flex', flexWrap: 'wrap', columnGap: density.gap.inline, alignItems: 'flex-end' },
});

const TITLE_OK = /^(?:[^{}]|\{title\}|\{reference\})*$/;

export const sourceWords = (src: TemplateSource, byId: ReadonlyMap<string, Question>): string => {
  if ('answer' in src) return `The answer to “${byId.get(src.answer)?.label ?? 'a question that no longer exists'}”${src.showLabel ? ', with the question shown' : ''}`;
  if ('system' in src) return SYSTEM_SOURCE_NAMES[src.system];
  if ('committeeSummary' in src) return 'The confirmed committee summary';
  return 'The governance outcome (body, decision, conditions, date)';
};

type Kind = 'answer' | 'system' | 'committeeSummary' | 'governance';
interface NewSource {
  kind: Kind;
  answer: string;
  system: (typeof TEMPLATE_SYSTEM_SOURCES)[number];
}
const NO_SOURCE: NewSource = { kind: 'answer', answer: '', system: TEMPLATE_SYSTEM_SOURCES[0] };

function AddSource({ section, questions, onAdd }: { section: TemplateSection; questions: readonly Question[]; onAdd: (s: TemplateSource) => void }) {
  const styles = useStyles();
  const { value, change, added } = useKeptAdd<NewSource>(`source ${section.id}`, NO_SOURCE, (v) => v.answer === '' || questions.some((q) => q.id === v.answer));
  const { kind, answer, system } = value;
  const ready = kind !== 'answer' || answer !== '';
  const add = (): void => {
    if (!ready) return;
    onAdd(kind === 'answer' ? { answer } : kind === 'system' ? { system } : kind === 'committeeSummary' ? { committeeSummary: true } : { governance: true });
    added({ ...value, answer: '' });
  };
  return (
    <div className={styles.picker} role="group" aria-label={`Add a source to ${section.heading}`}>
      <SelectField
        label={`Kind of source for ${section.heading}`}
        value={kind}
        choices={[
          { value: 'answer', label: 'An answer to a question' },
          { value: 'system', label: 'A detail of the request' },
          { value: 'committeeSummary', label: 'The confirmed committee summary' },
          { value: 'governance', label: 'The governance outcome' },
        ]}
        onChange={(v) => change({ ...value, kind: v as Kind })}
      />
      {kind === 'answer' ? (
        <SelectField label={`Question for ${section.heading}`} value={answer} placeholder="Choose a question" choices={questions.map((q) => ({ value: q.id, label: q.label }))} onChange={(v) => change({ ...value, answer: v })} />
      ) : null}
      {kind === 'system' ? (
        <SelectField label={`Detail for ${section.heading}`} value={system} choices={TEMPLATE_SYSTEM_SOURCES.map((s) => ({ value: s, label: SYSTEM_SOURCE_NAMES[s] }))} onChange={(v) => change({ ...value, system: v as NewSource['system'] })} />
      ) : null}
      <AppButton variant="secondary" aria-label={`Add this source to ${section.heading}`} disabledFocusable={!ready} onClick={ready ? add : undefined}>
        Add source
      </AppButton>
    </div>
  );
}

export interface TemplateEditorProps {
  template: DocumentTemplate;
  questions: readonly Question[];
  onChange: (next: DocumentTemplate) => void;
}

export function TemplateEditor({ template, questions, onChange }: TemplateEditorProps) {
  const styles = useStyles();
  const byId = new Map(questions.map((q) => [q.id, q] as const));
  const sections = template.sections;
  const setSections = (next: TemplateSection[]): void => onChange({ ...template, sections: next });
  const patch = (id: string, fields: Partial<TemplateSection>, clear?: (keyof TemplateSection)[]): void =>
    setSections(
      sections.map((s) => {
        if (s.id !== id) return s;
        const copy: TemplateSection = { ...s, ...fields };
        for (const c of clear ?? []) delete copy[c];
        return copy;
      }),
    );
  const swap = (a: number, b: number): void => {
    const next = [...sections];
    [next[a], next[b]] = [next[b]!, next[a]!];
    setSections(next);
  };

  return (
    <div className={styles.root}>
      <CommitInput
        label="Title of the document"
        hint="Write {title} for the request title and {reference} for its reference."
        value={template.titlePattern}
        check={(t) => (t === '' ? 'The document needs a title.' : TITLE_OK.test(t) ? null : 'Only {title} and {reference} can go between braces.')}
        onCommit={(t) => onChange({ ...template, titlePattern: t })}
      />
      {sections.length === 0 ? <p role="status" className={styles.note}>The document has no sections yet. Add at least one.</p> : null}
      {sections.map((s, i) => (
        <section key={s.id} className={styles.section} aria-label={`Section ${i + 1}: ${s.heading || 'untitled'}`}>
          <Text as="h4" className={styles.heading}>
            Section {i + 1}
          </Text>
          <CommitInput field={`heading ${s.id}`} label={`Heading of section ${i + 1}`} value={s.heading} check={(t) => (t === '' ? 'A section needs a heading.' : null)} onCommit={(t) => patch(s.id, { heading: t })} />
          <CommitInput label={`Group heading of section ${i + 1}`} hint="Optional. Sections with the same group sit under one heading." value={s.group ?? ''} onCommit={(t) => (t === '' ? patch(s.id, {}, ['group']) : patch(s.id, { group: t }))} />
          <CommitTextarea label={`Guidance of section ${i + 1}`} hint="Optional. Shown in the preview when the section is empty." rows={2} value={s.guidance ?? ''} onCommit={(t) => (t === '' ? patch(s.id, {}, ['guidance']) : patch(s.id, { guidance: t }))} />
          {s.sources.length === 0 ? <p className={styles.note}>This section has no sources yet. Add one, or remove the section.</p> : null}
          <ul className={styles.list} aria-label={`Sources of section ${i + 1}`}>
            {s.sources.map((src, j) => (
              <li key={`${j}-${sourceWords(src, byId)}`} className={styles.source}>
                <span>{sourceWords(src, byId)}</span>
                <AppButton variant="ghost" aria-label={`Remove source ${j + 1} from ${s.heading}: ${sourceWords(src, byId)}`} onClick={() => patch(s.id, { sources: s.sources.filter((_, k) => k !== j) })}>
                  Remove
                </AppButton>
              </li>
            ))}
          </ul>
          <AddSource section={s} questions={questions} onAdd={(src) => patch(s.id, { sources: [...s.sources, src] })} />
          <div className={styles.actions}>
            <AppButton variant="secondary" aria-label={`Move section ${i + 1} up`} disabledFocusable={i === 0} onClick={i === 0 ? undefined : () => swap(i, i - 1)}>
              Move up
            </AppButton>
            <AppButton variant="secondary" aria-label={`Move section ${i + 1} down`} disabledFocusable={i === sections.length - 1} onClick={i === sections.length - 1 ? undefined : () => swap(i, i + 1)}>
              Move down
            </AppButton>
            <AppButton variant="ghost" aria-label={`Remove section ${i + 1}: ${s.heading}`} onClick={() => setSections(sections.filter((x) => x.id !== s.id))}>
              Remove section
            </AppButton>
          </div>
        </section>
      ))}
      <div>
        <AppButton
          variant="secondary"
          onClick={() => {
            const id = freshId('sec.', `section ${sections.length + 1}`, new Set(sections.map((s) => s.id)));
            setSections([...sections, { id, heading: `Section ${sections.length + 1}`, sources: [] }]);
          }}
        >
          Add a section
        </AppButton>
      </div>
    </div>
  );
}
