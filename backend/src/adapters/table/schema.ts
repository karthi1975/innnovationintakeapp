// The single table and its five GSIs, described once as pure data (ARCH "Data model (DynamoDB)").
// CDK (DataStack), the local table creation and the DynamoDB driver all read this file.
// It imports nothing, so infra can import it without pulling in backend code.

export const TABLE_KEYS = { pk: 'pk', sk: 'sk' } as const;

/** Epoch-seconds attribute. Correctness never depends on TTL deletion. */
export const TTL_ATTRIBUTE = 'ttl';

export const BILLING_MODE = 'PAY_PER_REQUEST';

/** Attributes every GSI projects (with INCLUDE), besides the table and index keys. */
export const SUMMARY_ATTRIBUTES = [
  'id',
  'typeId',
  'reference',
  'title',
  'stage',
  'submitterName',
  'assigneeName',
  'assigneeOid',
  'updatedAt',
  'stageEnteredAt',
  'finalDomains',
  'definitionVersion',
  // The request's version. Not `version`: review and flag items keep their own version under that name.
  'submissionVersion',
] as const;

export type IndexName = 'GSI1' | 'GSI2' | 'GSI3' | 'GSI4' | 'GSI5';

export interface GsiDescription {
  readonly name: IndexName;
  /** The access pattern's name in the ARCH. */
  readonly alias: 'byUser' | 'byStage' | 'byDomain' | 'activity' | 'attention';
  readonly pk: string;
  readonly sk: string;
  readonly projection: 'INCLUDE';
  readonly projectedAttributes: readonly string[];
  /** Sparse indexes only contain items that write both key attributes. */
  readonly sparse: boolean;
}

function gsi(n: 1 | 2 | 3 | 4 | 5, alias: GsiDescription['alias'], sparse: boolean): GsiDescription {
  return { name: `GSI${n}`, alias, pk: `gsi${n}pk`, sk: `gsi${n}sk`, projection: 'INCLUDE', projectedAttributes: SUMMARY_ATTRIBUTES, sparse };
}

/** GSI1 `USER#<oid>` / `<updatedAt>#<id>`; GSI2 `STAGE#<type>#<stage>` / `<stageEnteredAt>#<id>`;
 *  GSI3 `DOMAIN#<type>#<domain>#<status>` / `<openedAt>#<id>`; GSI4 `ACT#<type>#<yyyy-mm>` / `<isoTs>#<id>`;
 *  GSI5 `ATTN#<target>` / `<since>#<id>`. */
export const GSIS: readonly GsiDescription[] = [
  gsi(1, 'byUser', false),
  gsi(2, 'byStage', false),
  gsi(3, 'byDomain', false),
  gsi(4, 'activity', true),
  gsi(5, 'attention', true),
];

export const INDEX_NAMES: readonly IndexName[] = GSIS.map((g) => g.name);

/** `innovation-intake-<stage>-main`. */
export function tableName(stage: string): string {
  return `innovation-intake-${stage}-main`;
}

export function gsiByName(name: IndexName): GsiDescription {
  const found = GSIS.find((g) => g.name === name);
  if (!found) throw new Error(`unknown index ${name}`);
  return found;
}
