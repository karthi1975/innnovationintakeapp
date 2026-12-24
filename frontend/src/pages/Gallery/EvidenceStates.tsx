/**
 * Gallery sections for the Evidence Desk look: the colours by meaning, links and quiet buttons, the buttons in every
 * variant (unavailable too), and the AI draft in both states (ARCH-evidence-desk T17a). T17b adds the evidence states here.
 */
import { Text, makeStyles, tokens } from '@fluentui/react-components';
import { AppBadge, AppButton, AppInlineButton, AppLink } from '../../components/common/index.ts';
import type { AppButtonVariant } from '../../components/common/index.ts';
import { AppAiDraft } from '../../components/ai/AppAiDraft.tsx';
import { border, radius } from '../../components/common/styles.ts';
import { STATE_WORDS } from '../../components/doors/doorWords.ts';
import { density } from '../../theme/density.ts';
import { action, ai, border as edge, danger, evidence, surface, text } from '../../theme/semantic.ts';

const useStyles = makeStyles({
  row: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.field, rowGap: density.gap.inline },
  stack: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field },
  swatches: { display: 'flex', flexWrap: 'wrap', columnGap: density.gap.section, rowGap: density.gap.inline, margin: 0, padding: 0, listStyleType: 'none' },
  swatch: { display: 'flex', alignItems: 'center', columnGap: density.gap.inline },
  chip: { flexShrink: 0, width: tokens.spacingHorizontalXXL, height: tokens.spacingVerticalXXL, ...border(text.muted), ...radius(tokens.borderRadiusMedium) },
  mark: { backgroundColor: evidence.mark, color: text.primary, paddingLeft: tokens.spacingHorizontalXXS, paddingRight: tokens.spacingHorizontalXXS },
});

const VARIANTS: readonly [AppButtonVariant, string][] = [
  ['primary', 'Send to the intake team'],
  ['secondary', 'Save for later'],
  ['danger', 'Delete the draft'],
  ['dangerQuiet', 'Disqualify…'],
  ['ghost', 'Change kind…'],
];

export function ButtonStates() {
  const styles = useStyles();
  return (
    <div className={styles.stack}>
      <div className={styles.row}>
        {VARIANTS.map(([variant, label]) => (
          <AppButton key={variant} variant={variant}>
            {label}
          </AppButton>
        ))}
      </div>
      <Text>Unavailable: the same quiet grey with a solid edge for every variant. The reason always sits beside it, in words.</Text>
      <div className={styles.row}>
        {VARIANTS.map(([variant, label]) => (
          <AppButton key={variant} variant={variant} disabledFocusable>
            {label}
          </AppButton>
        ))}
      </div>
      <Text>Send is unavailable until every answer is saved.</Text>
    </div>
  );
}

export function LinkStates() {
  const styles = useStyles();
  return (
    <div className={styles.stack}>
      <Text>
        A link goes somewhere: <AppLink to="/queue">Open the work queue</AppLink>. A button that reads like a link does something, such as jumping to an unanswered question:{' '}
        <AppInlineButton>Title</AppInlineButton>. Both are dark teal and underlined, so colour is not the only sign.
      </Text>
      <div className={styles.row}>
        <AppButton variant="ghost">Change kind…</AppButton>
        <AppButton variant="dangerQuiet">Remove…</AppButton>
      </div>
    </div>
  );
}

const SWATCHES: readonly [string, string][] = [
  ['Page', surface.page],
  ['Card', surface.card],
  ['Text', text.primary],
  ['Muted text', text.muted],
  ['Quiet border', edge.quiet],
  ['Main button (brand red)', action.main],
  ['Link and quiet button', action.quiet],
  ['Danger outline', danger],
  ['The requester\'s words', evidence.mark],
  ['AI edge', ai.edge],
  ['AI surface', ai.surface],
];

export function ColourStates() {
  const styles = useStyles();
  const word = STATE_WORDS.notStarted;
  return (
    <div className={styles.stack}>
      <ul className={styles.swatches} aria-label="Colour names">
        {SWATCHES.map(([name, value]) => (
          <li key={name} className={styles.swatch}>
            <span className={styles.chip} style={{ backgroundColor: value }} aria-hidden="true" />
            <Text>{`${name} ${value}`}</Text>
          </li>
        ))}
      </ul>
      <Text>Red is for the brand rule, the logo, the current place and the one main button. Links and quiet buttons are dark teal. Danger is outlined dark red.</Text>
      <Text>
        Yellow marks the requester&apos;s words and nothing else: <span className={styles.mark}>Patient names and dates of birth.</span>
      </Text>
      <div className={styles.row}>
        <AppBadge variant={word.variant}>{word.label}</AppBadge>
        <AppBadge variant="warning">Needs attention</AppBadge>
        <Text>Not having started is neutral grey. A warning is an amber outline on white.</Text>
      </div>
    </div>
  );
}

export function AiDraftStates() {
  const styles = useStyles();
  const sample = {
    name: 'Data privacy',
    from: 'From this request, for “What data does it use?”:',
    quote: '“Patient names and dates of birth.”',
    reading: 'AI’s reading: this uses identifiable patient data, so privacy should review it.',
  } as const;
  return (
    <div className={styles.stack}>
      <Text>A dotted edge and the words “AI draft, not checked” mean AI wrote it and nobody has checked it. The requester&apos;s words come first, the reading after.</Text>
      <AppAiDraft {...sample} state="draft" actions={<><AppButton variant="primary">Use</AppButton><AppButton>Edit</AppButton><AppButton variant="ghost">Dismiss</AppButton></>} />
      <Text>A solid edge means a person kept it.</Text>
      <AppAiDraft {...sample} state="kept" keptWords="Added to your sign-off note" />
    </div>
  );
}
