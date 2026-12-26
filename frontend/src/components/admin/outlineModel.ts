/** What the editor's outline lists: the sections of the questions, then the other areas. Every group behaves the same; only its place in the headings differs. */
import type { Definition } from '@intake/shared/definitions/types';
import { countOf } from './adminWords.ts';
import { AREA_NAMES, keyOfSelection, type Selection } from './editorModel.ts';

export interface OutlineRow {
  key: string;
  text: string;
  sel: Selection;
  /** A quiet word at the end of the row ("Conditional"). */
  extra?: string | undefined;
}
export interface OutlineList {
  /** Names the list for a screen reader. A search for it finds every row of the list. */
  label?: string;
  /** A small heading above the list. */
  heading?: string;
  rows: OutlineRow[];
}
export interface OutlineGroup {
  id: string;
  title: string;
  /** A section of the questions, or an area of its own. */
  section: boolean;
  lists: OutlineList[];
}

export const QUESTIONS = 'questions';
export const sectionGroup = (id: string): string => `section:${id}`;

export function outlineOf(def: Definition): OutlineGroup[] {
  const labelOf = (domain: string): string => def.domains.find((d) => d.id === domain)?.label ?? domain;
  const doors = def.doorRequirements ?? [];
  const kinds = def.documentKinds ?? [];
  const sections = def.sections
    .map((s): OutlineGroup => {
      const items = def.questions.filter((q) => q.sectionId === s.id);
      return {
        id: sectionGroup(s.id),
        title: `${s.title} (${items.length})`,
        section: true,
        lists: [
          {
            rows: items.map((q) => ({
              key: `question:${q.id}`,
              text: q.label,
              sel: { area: 'question', id: q.id },
              extra: q.visibleWhen ? 'Conditional' : undefined,
            })),
          },
        ],
      };
    })
    .filter((g) => g.lists[0]!.rows.length > 0);
  return [
    ...sections,
    {
      id: 'views',
      title: `Pages (${def.views.length})`,
      section: false,
      lists: [
        {
          rows: def.views.map((v) => ({
            key: `view:${v.id}`,
            text: v.title,
            sel: { area: 'view', id: v.id },
            extra: countOf(v.questionIds.length, 'question'),
          })),
        },
      ],
    },
    {
      id: 'routing',
      title: `Routing rules (${def.routing.rules.length})`,
      section: false,
      lists: [
        {
          rows: def.routing.rules.map((r) => ({
            key: `routingRule:${r.domain}`,
            text: labelOf(r.domain),
            sel: { area: 'routingRule', id: r.domain },
            extra: r.mode === 'manual' ? 'By hand' : undefined,
          })),
        },
      ],
    },
    {
      id: 'doors',
      title: `IT domains (${def.domains.length})`,
      section: false,
      lists: [
        ...def.domains.map((d): OutlineList => {
          const own = doors.filter((r) => r.domain === d.id);
          return {
            label: d.label,
            rows: [
              {
                key: `doorProfile:${d.id}`,
                text: `What ${d.label} needs`,
                sel: { area: 'door', id: d.id },
                extra: countOf(own.length, 'requirement'),
              },
              ...own.map((r): OutlineRow => ({
                key: `doorRequirement:${r.id}`,
                text: r.label,
                sel: { area: 'doorRequirement', id: r.id },
                extra: r.status === 'active' ? 'On' : 'Off',
              })),
            ],
          };
        }),
        {
          heading: `Document kinds (${kinds.length})`,
          rows: [
            {
              key: 'documentKinds',
              text: 'All document kinds',
              sel: { area: 'documentKinds' },
            },
            ...kinds.map((k): OutlineRow => ({
              key: `documentKind:${k.id}`,
              text: k.label,
              sel: { area: 'documentKind', id: k.id },
            })),
          ],
        },
        {
          rows: [
            {
              key: 'library',
              text: 'Import from library',
              sel: { area: 'library' },
            },
          ],
        },
      ],
    },
    {
      id: 'workflow',
      title: 'Workflow and rubric',
      section: false,
      lists: [
        {
          rows: [
            {
              key: 'workflow',
              text: `Workflow (${countOf(def.workflow.stages.length, 'stage')})`,
              sel: { area: 'workflow' },
              extra: 'Read only',
            },
            {
              key: 'rubric:',
              text: `Rubric (${def.rubrics.length})`,
              sel: { area: 'rubric' },
              extra: 'Read only',
            },
          ],
        },
      ],
    },
  ];
}

/** Only the rows with the words in them, and only the groups that have one. */
export function searchOutline(groups: readonly OutlineGroup[], term: string): OutlineGroup[] {
  const words = term.trim().toLowerCase();
  if (words === '') return [...groups];
  const has = (text: string): boolean => text.toLowerCase().includes(words);
  return groups
    .map((g) => ({
      ...g,
      lists: g.lists.map((l) => (l.label !== undefined && has(l.label) ? l : { ...l, rows: l.rows.filter((r) => has(r.text)) })).filter((l) => l.rows.length > 0),
    }))
    .filter((g) => g.lists.length > 0);
}

export const rowsOf = (g: OutlineGroup): OutlineRow[] => g.lists.flatMap((l) => l.rows);

/** The groups that must be open for the selected item to be seen: a question has two (Questions, and its section). */
export function holdersOf(groups: readonly OutlineGroup[], s: Selection | null): string[] {
  if (s === null) return [];
  if (s.area === 'newQuestion') return [QUESTIONS];
  const key = keyOfSelection(s);
  const g = groups.find((x) => rowsOf(x).some((r) => r.key === key));
  return g ? (g.section ? [QUESTIONS, g.id] : [g.id]) : [];
}

/** The words for what is open, for the one line a small window folds the outline to. */
export function nameOfSelection(s: Selection, def: Definition): string {
  if (s.area === 'question') return def.questions.find((q) => q.id === s.id)?.label ?? 'A question';
  if (s.area === 'view') return def.views.find((v) => v.id === s.id)?.title ?? 'A page';
  if (s.area === 'routingRule') return `Routing: ${def.domains.find((d) => d.id === s.id)?.label ?? s.id ?? ''}`;
  if (s.area === 'newQuestion') return 'Add a question';
  return AREA_NAMES[s.area];
}
