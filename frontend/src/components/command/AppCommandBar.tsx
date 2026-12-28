/**
 * AppCommandBar: a quick way for intake staff and IT domain reviewers to find a request or a page and to go to the step they may take now
 * (ARCH-all-screens §8, ADR-S12). A requester has no control, no shortcut and loads nothing for it.
 *
 * The visible control in the header is the main way in, by touch and by pointer; Ctrl K (⌘K on a Mac) is a short cut to it. It reads only
 * lists the person may already read, only when it opens. Entries are links to the page where the step is; the one write is "Assign to me".
 * Leaving by it is a move to another address, so every guard on the page that holds words (form, reply, step, review, editor) asks as it does
 * for a link in the header. Nothing in the bar is the only way to anything.
 */
import { makeStyles, tokens } from '@fluentui/react-components';
import { Search16Regular } from '@fluentui/react-icons';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { isStaff, useMe } from '../../hooks/queries/useMe.ts';
import { useSessionBehind } from '../../hooks/useAutosaveSession.ts';
import { domainService } from '../../services/domainService.ts';
import { submissionService, toApiFailure } from '../../services/submissionService.ts';
import { AppDialog } from '../common/AppDialog.tsx';
import { AppButton } from '../common/index.ts';
import { density, media, textStyle, visuallyHidden } from '../../theme/density.ts';
import { buildCommands, reviewHref, type Command, type Page } from './commands.ts';
import { CommandPanel } from './CommandPanel.tsx';
import { useCommandAssign, useCommandData, type AssignOutcome } from './useCommandData.ts';

const FINGER = `calc(${tokens.spacingHorizontalXXL} + ${tokens.spacingHorizontalXXL} - ${tokens.spacingHorizontalXS})`;

const useStyles = makeStyles({
  // Always in sight: icon only on a small screen, the words and the key from 1024. By touch it is a finger target (44 x 44).
  control: {
    flexShrink: 0,
    columnGap: tokens.spacingHorizontalS,
    minHeight: density.size.logo,
    paddingTop: 0,
    paddingBottom: 0,
    '@media (pointer: coarse)': { minHeight: FINGER, minWidth: FINGER },
  },
  // Said to a screen reader always (it is the control's name); drawn from 1200 px, where there is room.
  words: {
    ...visuallyHidden,
    [media.wideHeader]: { position: 'static', width: 'auto', height: 'auto', marginTop: 0, marginLeft: 0, overflowX: 'visible', overflowY: 'visible', clipPath: 'none' },
  },
  key: { display: 'none', ...textStyle.small, fontFamily: 'inherit', marginInlineStart: tokens.spacingHorizontalS, [media.keyHint]: { display: 'inline' } },
  wide: { minWidth: density.width.side },
});

/** The key as this device says it: ⌘K on an Apple computer, Ctrl K elsewhere. */
export const isApple = (): boolean =>
  /mac|iphone|ipad|ipod/i.test((navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ?? navigator.platform ?? '');

/** Whether any other dialog is open: the shortcut does nothing then. */
const otherDialogOpen = (): boolean => document.querySelector('[role="dialog"], [role="alertdialog"], dialog[open]') !== null;

const hereOf = (pathname: string): string | undefined => /^\/submissions\/([^/]+)/.exec(pathname)?.[1];
const hereDomainOf = (pathname: string): string | undefined => /^\/submissions\/[^/]+\/domains\/([^/]+)/.exec(pathname)?.[1];

function Bar({ pages }: { pages: readonly Page[] }) {
  const styles = useStyles();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  // Drawn from the first opening on (it then keeps its closing movement and its return of the cursor); a page that never opens it carries nothing of it.
  const [used, setUsed] = useState(false);
  const [outcome, setOutcome] = useState<AssignOutcome | null>(null);
  const [looking, setLooking] = useState<string | null>(null);
  // While the app is hidden behind the sign-in page the bar is shut and does nothing: no lock on the page, no shortcut, no read, and it does not open by itself afterwards.
  const behind = useSessionBehind();
  const me = useMe();
  const data = useCommandData(open && !behind);
  const { assign, busy } = useCommandAssign(data.domainLabels);
  const commands = useMemo(
    () => buildCommands({ work: data.work, reviews: data.reviews, pages, here: hereOf(pathname), hereDomain: hereDomainOf(pathname), domainLabels: data.domainLabels }),
    [data.work, data.reviews, data.domainLabels, pages, pathname],
  );
  // Which look-up or choice is the latest: one that comes back after the bar was closed, or after something else was chosen, goes nowhere.
  const ticket = useRef(0);
  useEffect(() => {
    if (!open) ticket.current += 1;
  }, [open]);
  if (behind && open) setOpen(false); // the session ended: closed now, and it does not open itself again after signing in

  // What had the cursor when the bar opened: it has it again when the bar closes without a move to another page, unless the person has done anything since.
  const opener = useRef<Element | null>(null);
  const show = useCallback((): void => {
    opener.current = document.activeElement;
    setOutcome(null);
    setLooking(null);
    setUsed(true);
    setOpen(true);
  }, []);

  // The shortcut: Command K on an Apple computer, Control K elsewhere (Control K on an Apple keyboard cuts a line of text, so it is left alone).
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (behind || e.key.toLowerCase() !== 'k' || e.shiftKey || e.altKey || e.defaultPrevented || e.isComposing || e.repeat) return;
      if (isApple() ? !e.metaKey || e.ctrlKey : !e.ctrlKey || e.metaKey) return;
      if (open) {
        e.preventDefault();
        setOpen(false);
      } else if (!otherDialogOpen()) {
        e.preventDefault();
        show();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, show, behind]);

  const wasOpen = useRef(false);
  useEffect(() => {
    const closed = wasOpen.current && !open;
    wasOpen.current = open;
    if (!closed) return undefined;
    const events = ['pointerdown', 'keydown', 'touchstart'] as const;
    const stop = (): void => window.clearTimeout(timer);
    const timer = window.setTimeout(() => {
      for (const e of events) document.removeEventListener(e, stop, true);
      const back = opener.current;
      if (back instanceof HTMLElement && back.isConnected && back !== document.activeElement) back.focus();
    }, 450);
    for (const e of events) document.addEventListener(e, stop, { capture: true, passive: true });
    return () => {
      window.clearTimeout(timer);
      for (const e of events) document.removeEventListener(e, stop, true);
    };
  }, [open]);

  // The page behind does not scroll while the bar is open (a phone would otherwise scroll it under the finger), and is as it was after.
  useEffect(() => {
    if (!open || behind) return undefined;
    const root = document.documentElement;
    const was = root.style.overflow;
    root.style.overflow = 'hidden';
    // Every way the bar ends gives the page back: it closes, the session ends, or the bar is taken out of the page (an error in it included).
    return () => {
      root.style.overflow = was;
    };
  }, [open, behind]);

  /** Other words are in the box: what was said goes, and a look-up of the words before them goes nowhere when it comes back. */
  const onTyped = (): void => {
    ticket.current += 1;
    setOutcome(null);
    setLooking(null);
  };

  /** Where a whole reference number opens for this person: staff in the workspace, a reviewer in the review of their own domain, anybody else on the request's own page. */
  const landing = async (id: string): Promise<string> => {
    const roles = me.data?.roles ?? [];
    if (isStaff(roles)) return `/submissions/${id}/workspace`;
    for (const domain of me.data?.domains ?? []) {
      try {
        await domainService.review(id, domain);
        return reviewHref({ id, domain });
      } catch (error) {
        // Only "not a review of this domain" (403, 404) means the next one; any other failure is a failure.
        const status = toApiFailure(error).status;
        if (status !== 403 && status !== 404) throw error;
      }
    }
    return `/submissions/${id}`;
  };

  const choose = async (c: Command): Promise<void> => {
    setOutcome(null);
    const mine = ++ticket.current;
    if (c.does.kind === 'go') {
      opener.current = null; // going to another page: the page it opens decides where the cursor starts
      setOpen(false);
      // The page the person is already on is not opened again: that would drop what its address says (/?view=mine).
      if (c.does.href !== pathname) void navigate(c.does.href);
    } else if (c.does.kind === 'assign') {
      const { item } = c.does;
      const said = await assign(c.does);
      // Other words were typed meanwhile, so other results are on screen: what was done names its request (a failure always does).
      setOutcome(said.ok && ticket.current !== mine ? { ...said, words: `${item.reference ?? item.title}: ${said.words}` } : said);
    } else {
      // A whole reference number: the server checks the right to read it. "No such number" and "not yours" are said the same way.
      const reference = c.does.reference;
      setLooking(reference);
      try {
        const found = await submissionService.byReference(reference);
        const to = await landing(found.id);
        if (ticket.current !== mine) return; // closed, or something else was chosen, while it was asked
        opener.current = null;
        setOpen(false);
        void navigate(to);
      } catch (error) {
        if (ticket.current !== mine) return;
        const status = toApiFailure(error).status;
        setOutcome(
          status === 404 || status === 403
            ? { ok: false, title: `We could not find ${reference}.`, text: 'Check the number, or ask the person who has it.' }
            : { ok: false, title: `We could not look up ${reference}.`, text: 'Nothing changed. Try again in a moment.' },
        );
      } finally {
        if (ticket.current === mine) setLooking(null);
      }
    }
  };

  return (
    <>
      <AppButton
        variant="secondary"
        className={styles.control}
        aria-haspopup="dialog"
        aria-keyshortcuts={isApple() ? 'Meta+K' : 'Control+K'}
        icon={<Search16Regular />}
        onClick={show}
      >
        <span className={styles.words}>Find a request or page</span>
        <kbd className={styles.key} aria-hidden="true">
          {isApple() ? '⌘K' : 'Ctrl K'}
        </kbd>
      </AppButton>
      {used ? (
        <AppDialog open={open} modalType="modal" onOpenChange={(_, d) => setOpen(d.open)}>
          <CommandPanel
            data={data}
            commands={commands}
            onRequest={hereOf(pathname) !== undefined}
            outcome={outcome}
            working={looking !== null ? `Looking for ${looking}…` : busy ? 'Assigning…' : null}
            onChoose={(c) => void choose(c)}
            onTyped={onTyped}
            onClose={() => setOpen(false)}
          />
        </AppDialog>
      ) : null}
    </>
  );
}

/** Only for intake staff and reviewers of an IT domain; for anybody else it draws nothing, listens to nothing and reads nothing. */
export function AppCommandBar({ pages }: { pages: readonly Page[] }) {
  const me = useMe();
  if (!me.data || !(isStaff(me.data.roles) || me.data.domains.length > 0)) return null;
  return <Bar pages={pages} />;
}
