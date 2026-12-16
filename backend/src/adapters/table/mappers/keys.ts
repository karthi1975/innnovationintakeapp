// Every pk, sk and GSI key of the single table, built in one place (ARCH "Data model (DynamoDB)").
//
//   kind                  pk                  sk                        GSI1 byUser             GSI2 byStage                 GSI3 byDomain                     GSI4 activity              GSI5 attention
//   catalog entry         CATALOG             RTYPE#<typeId>
//   definition draft      DEF#<typeId>        DRAFT                                                                                                                                      ATTN#ROLE#admin / <updatedAt>#<typeId>  (while dirty)
//   published definition  DEF#<typeId>        V#<000001>
//   definition event      DEF#<typeId>        EVT#<at>#<ulid>
//   submission root       SUB#<id>            AGG#META                  USER#<oid>/<upd>#<id>   STAGE#<t>#<stage>/<enter>#<id>                                                       ATTN#<target> / <stageEnteredAt>#<id>  (when someone must act)
//   domain review         SUB#<id>            AGG#DOMAIN#<domainId>                                                           DOMAIN#<t>#<d>#<status>/<opened>#<id>                  ATTN#<target> / <openedAt>#<id>  (awaiting, needsReReview)
//   misroute flag         SUB#<id>            FLAG#<ulid>                                                                                                                                      ATTN#<target> / <at>#<id>  (while open)
//   history event         SUB#<id>            EVT#<at>#<ulid>                                                                                                  ACT#<t>#<yyyy-mm>/<at>#<id>
//   door answers          SUB#<id>            DOOR#ANSWERS
//   door requirement      SUB#<id>            DOOR#REQ#<requirementId>
//   document snapshot     SUB#<id>            DOCSNAP#<requirementId>#<seq6>   (immutable)
//   attachment            SUB#<id>            ATT#<ulid>   (+ ttl while uploading)
//   reference pointer     REF#<reference>     REF
//   reference counter     COUNTER             REF#<typeId>#<yyyy>
//   sponsor               SPONSORS            SPONSOR#<sponsorId>   (no GSI)
//   sponsor email guard   SPONSORS            EMAIL#<emailKey>      (unique email; no GSI)
//   sponsor event         SPONSORS            EVT#<sponsorId>#<at>#<ulid>   (no GSI)
//   intake contact        SETTINGS            INTAKE_CONTACT        (no GSI)
//   retrieval META        SIMIDX#<corpusKey>  META                  (no GSI; corpusKey e.g. REQ#<typeId>; count, version, model)
//   retrieval entry       SIMIDX#<corpusKey>  ENTRY#<entryId>       (no GSI; one per sent request, terms and vector, never text)
//   "Not similar" mark    SUB#<id>            SIMNOT#<otherId>#<audience>   (no GSI; audience = coordinator | domain:<d>; ids only)
import type { DomainId, StageId, TypeId } from '@intake/shared/definitions/types';
import type { ItemKey } from '../ItemTable.ts';

const pad = (n: number): string => String(n).padStart(6, '0');

export const keys = {
  catalogPrefix: 'RTYPE#',
  catalog: (typeId: TypeId): ItemKey => ({ pk: 'CATALOG', sk: `RTYPE#${typeId}` }),
  draft: (typeId: TypeId): ItemKey => ({ pk: `DEF#${typeId}`, sk: 'DRAFT' }),
  definitionPk: (typeId: TypeId): string => `DEF#${typeId}`,
  versionPrefix: 'V#',
  version: (typeId: TypeId, version: number): ItemKey => ({ pk: `DEF#${typeId}`, sk: `V#${pad(version)}` }),
  parseVersion: (sk: string): number => Number.parseInt(sk.slice(2), 10),
  definitionEvent: (typeId: TypeId, at: string, ulid: string): ItemKey => ({ pk: `DEF#${typeId}`, sk: `EVT#${at}#${ulid}` }),

  submissionPk: (id: string): string => `SUB#${id}`,
  root: (id: string): ItemKey => ({ pk: `SUB#${id}`, sk: 'AGG#META' }),
  aggregatePrefix: 'AGG#',
  domainReview: (id: string, domain: DomainId): ItemKey => ({ pk: `SUB#${id}`, sk: `AGG#DOMAIN#${domain}` }),
  flagPrefix: 'FLAG#',
  flag: (id: string, flagId: string): ItemKey => ({ pk: `SUB#${id}`, sk: `FLAG#${flagId}` }),
  /** Counts the flags ever raised on a request (never decremented), so a write can prove no flag appeared since it read them. */
  flagSeq: (id: string): ItemKey => ({ pk: `SUB#${id}`, sk: 'FLAGSEQ' }),
  doorPrefix: 'DOOR#',
  doorAnswers: (id: string): ItemKey => ({ pk: `SUB#${id}`, sk: 'DOOR#ANSWERS' }),
  doorRequirementPrefix: 'DOOR#REQ#',
  doorRequirement: (id: string, requirementId: string): ItemKey => ({ pk: `SUB#${id}`, sk: `DOOR#REQ#${requirementId}` }),
  snapshotPrefix: 'DOCSNAP#',
  snapshotRequirementPrefix: (requirementId: string): string => `DOCSNAP#${requirementId}#`,
  snapshot: (id: string, requirementId: string, seq: number): ItemKey => ({ pk: `SUB#${id}`, sk: `DOCSNAP#${requirementId}#${pad(seq)}` }),
  attachmentPrefix: 'ATT#',
  attachment: (id: string, attachmentId: string): ItemKey => ({ pk: `SUB#${id}`, sk: `ATT#${attachmentId}` }),
  eventPrefix: 'EVT#',
  event: (id: string, at: string, eventId: string): ItemKey => ({ pk: `SUB#${id}`, sk: `EVT#${at}#${eventId}` }),
  referencePointer: (reference: string): ItemKey => ({ pk: `REF#${reference}`, sk: 'REF' }),
  referenceCounter: (typeId: TypeId, year: number): ItemKey => ({ pk: 'COUNTER', sk: `REF#${typeId}#${year}` }),

  sponsorsPk: 'SPONSORS',
  sponsorPrefix: 'SPONSOR#',
  sponsor: (id: string): ItemKey => ({ pk: 'SPONSORS', sk: `SPONSOR#${id}` }),
  sponsorEmail: (emailKey: string): ItemKey => ({ pk: 'SPONSORS', sk: `EMAIL#${emailKey}` }),
  sponsorEventPrefix: (sponsorId: string): string => `EVT#${sponsorId}#`,
  sponsorEvent: (sponsorId: string, at: string, ulid: string): ItemKey => ({ pk: 'SPONSORS', sk: `EVT#${sponsorId}#${at}#${ulid}` }),
  intakeContactSetting: { pk: 'SETTINGS', sk: 'INTAKE_CONTACT' } as ItemKey,

  simIndexPrefix: 'SIMIDX#',
  simIndexPk: (corpusKey: string): string => `SIMIDX#${corpusKey}`,
  simIndexMeta: (corpusKey: string): ItemKey => ({ pk: `SIMIDX#${corpusKey}`, sk: 'META' }),
  simIndexEntryPrefix: 'ENTRY#',
  simIndexEntry: (corpusKey: string, entryId: string): ItemKey => ({ pk: `SIMIDX#${corpusKey}`, sk: `ENTRY#${entryId}` }),
  simMarkPrefix: 'SIMNOT#',
  simMark: (id: string, otherId: string, audience: string): ItemKey => ({ pk: `SUB#${id}`, sk: `SIMNOT#${otherId}#${audience}` }),

  // Index keys: each returns the partition and sort value of one GSI.
  byUser: (oid: string, updatedAt: string, id: string) => ({ pk: `USER#${oid}`, sk: `${updatedAt}#${id}` }),
  byStage: (typeId: TypeId, stage: StageId, stageEnteredAt: string, id: string) => ({ pk: `STAGE#${typeId}#${stage}`, sk: `${stageEnteredAt}#${id}` }),
  byStagePk: (typeId: TypeId, stage: StageId): string => `STAGE#${typeId}#${stage}`,
  byDomain: (typeId: TypeId, domain: DomainId, status: string, openedAt: string, id: string) => ({ pk: `DOMAIN#${typeId}#${domain}#${status}`, sk: `${openedAt}#${id}` }),
  byDomainPk: (typeId: TypeId, domain: DomainId, status: string): string => `DOMAIN#${typeId}#${domain}#${status}`,
  activity: (typeId: TypeId, at: string, id: string) => ({ pk: `ACT#${typeId}#${at.slice(0, 7)}`, sk: `${at}#${id}` }),
  attentionPk: (target: string): string => `ATTN#${target}`,
  attention: (target: string, since: string, id: string) => ({ pk: `ATTN#${target}`, sk: `${since}#${id}` }),
} as const;
