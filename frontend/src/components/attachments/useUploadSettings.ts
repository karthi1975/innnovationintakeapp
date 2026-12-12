import { useMe } from '../../hooks/queries/useMe.ts';

/**
 * What the signed-in person's settings say about files: whether the patient-information warning is shown (the site's
 * capability; on until it is known to be off). Whether adding or removing is allowed, and whether removing asks for a
 * reason, comes from the server with each list and file.
 */
export function useUploadSettings(): { phiWarning: boolean } {
  const me = useMe();
  return { phiWarning: me.data?.capabilities.phiWarning !== false };
}
