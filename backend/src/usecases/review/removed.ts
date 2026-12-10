// "Is this domain still part of the request?" The rule lives in the shared policy (so `can()` applies it too); this
// re-export keeps the use-cases' import. A review closed because its domain left the routing (a resolved misroute flag)
// is removed: its reviewer no longer sees the request. A review closed by the decision is not.
export { isRemovedReview } from '@intake/shared/policy/index';
