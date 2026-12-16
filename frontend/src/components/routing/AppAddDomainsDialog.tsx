/**
 * AppAddDomainsDialog: "Add IT domains…" (D-77). One dialog takes several IT domains with ONE reason: a checkbox for each domain that
 * is not routed, each with the reason it was not routed beside it (recognition, not recall), one reason box and one confirm. The
 * history gets one entry per domain with the same reason. The single "Add <domain>…" of a kept check opens this same dialog with that
 * domain already ticked. Escape cancels; the caller returns focus to the button that opened it.
 */
import { Checkbox, makeStyles } from '@fluentui/react-components';
import { useId, useState } from 'react';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppReasonDialog } from '../reviewer/AppReasonDialog.tsx';

export interface AddableDomain {
  domain: string;
  label: string;
  /** Why it is not routed, in the routing's own words. */
  reason: string;
}

export interface AppAddDomainsDialogProps {
  requestName: string;
  domains: readonly AddableDomain[];
  /** Ticked when it opens (the domain a kept check offered). */
  preselected?: readonly string[];
  /** True while the IT domains are reviewing: said once, so nobody is surprised that a review opens at once. */
  reviewing?: boolean;
  describeError: (error: unknown) => string;
  onCancel: () => void;
  onAdd: (domains: string[], reason: string) => Promise<void>;
}

const useStyles = makeStyles({
  note: { margin: 0, ...textStyle.body },
  group: { margin: 0, padding: 0, border: 'none', display: 'flex', flexDirection: 'column', rowGap: density.gap.tight, minWidth: 0 },
  legend: { padding: 0, ...textStyle.labelDense },
  why: { margin: 0, marginLeft: density.gap.page, ...textStyle.small, color: brand.slateGray },
});

export function AppAddDomainsDialog({ requestName, domains, preselected = [], reviewing, describeError, onCancel, onAdd }: AppAddDomainsDialogProps) {
  const styles = useStyles();
  const uid = useId();
  const [chosen, setChosen] = useState<readonly string[]>(() => preselected.filter((d) => domains.some((x) => x.domain === d)));
  const names = domains.filter((d) => chosen.includes(d.domain)).map((d) => d.label);
  const confirmLabel = names.length === 1 ? `Add ${names[0]}` : names.length > 1 ? `Add ${names.length} IT domains` : 'Add IT domains';
  const reasonLabel = names.length === 1 ? `Why should ${names[0]} review it?` : 'Why should these IT domains review it?';
  return (
    <AppReasonDialog
      title={`Add IT domains: ${requestName}`}
      intro={
        <p className={styles.note}>
          {`Choose the IT domains that should also review this request. Your reason is recorded for each one, and the requester sees it.${reviewing ? ' Each review opens at once. Domains that already signed off are not affected.' : ''}`}
        </p>
      }
      beforeReason={
        <fieldset className={styles.group}>
          <legend className={styles.legend}>IT domains to add</legend>
          {domains.map((d) => (
            <div key={d.domain}>
              <Checkbox
                label={d.label}
                checked={chosen.includes(d.domain)}
                aria-describedby={`${uid}-${d.domain}`}
                onChange={(_, data) => setChosen((c) => (data.checked ? [...c, d.domain] : c.filter((x) => x !== d.domain)))}
              />
              <p id={`${uid}-${d.domain}`} className={styles.why}>
                {d.reason}
              </p>
            </div>
          ))}
        </fieldset>
      }
      validate={() => (chosen.length === 0 ? 'Choose at least one IT domain to add.' : null)}
      reasonLabel={reasonLabel}
      confirmLabel={confirmLabel}
      describeError={describeError}
      onCancel={onCancel}
      onConfirm={(reason) => onAdd(domains.filter((d) => chosen.includes(d.domain)).map((d) => d.domain), reason)}
    />
  );
}
