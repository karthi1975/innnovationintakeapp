// Placeholder barrel. T01 and later tasks replace this with the real exports.
export const WORKSPACE = 'shared' as const;
export * from './definitions/types.ts';
export * from './definitions/registries.ts';
export * from './engine/condition/index.ts';
export { triggerKind, type TriggerKind } from './engine/routing/index.ts';
