import type { AnswerValue, Question } from '@intake/shared/definitions/types';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { mediaQuery } from '../../theme/density.ts';
import { AppEvidenceLink, EvidenceProvider, RequestTextProvider, requestAnswers, type RequestGroup } from '../evidence/index.ts';
import { AppAnswerList } from '../reviewer/AppAnswerList.tsx';
import { AppDetailsCorner, AppRequestPane } from './index.ts';

const q = (id: string, label: string, shortLabel?: string): Question => ({ id, sectionId: 's', label, type: 'longText', groups: [], ...(shortLabel === undefined ? {} : { shortLabel }) }) as Question;
const PROBLEM = q('q.problem', 'What problem are you solving?', 'Problem');
const GOAL = q('q.goal', 'What is the goal of this request, in your own words?');
const ANSWERS: Record<string, AnswerValue | undefined> = { 'q.problem': 'Nurses spend hours phoning patients every week.', 'q.goal': 'Fewer calls.' };
const GROUPS: RequestGroup[] = [{ id: 'request', title: 'Your request', questions: [PROBLEM, GOAL] }];

function setLayout(twoPanes: boolean): void {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === mediaQuery.desk ? twoPanes : false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }));
}
afterEach(() => vi.unstubAllGlobals());

function Desk({ startShort }: { startShort?: boolean }) {
  return (
    <main>
      <RequestTextProvider answers={requestAnswers([PROBLEM, GOAL], ANSWERS)}>
        <EvidenceProvider>
          <div data-testid="pane" style={{ overflowY: 'auto' }}>
            <AppRequestPane groups={GROUPS} answers={ANSWERS} heading="The request" {...(startShort === undefined ? {} : { startShort })} />
          </div>
          <AppEvidenceLink claimId="c1" quote="spend hours phoning" questionId="q.problem" />
        </EvidenceProvider>
      </RequestTextProvider>
    </main>
  );
}

describe('AppAnswerList and AppRequestReader without the option', () => {
  it('draws the full question, as before, even when a short label exists', () => {
    render(<AppAnswerList questions={[PROBLEM, GOAL]} answers={ANSWERS} />);
    expect(screen.getByText('What problem are you solving?')).toBeInTheDocument();
    expect(screen.queryByText('Problem')).toBeNull();
  });
  it('short: uses the short label, and the full question where there is none', () => {
    render(<AppAnswerList questions={[PROBLEM, GOAL]} answers={ANSWERS} short />);
    expect(screen.getByText('Problem')).toBeInTheDocument();
    expect(screen.queryByText('What problem are you solving?')).toBeNull();
    expect(screen.getByText('What is the goal of this request, in your own words?')).toBeInTheDocument();
  });
});

describe('AppRequestPane', () => {
  it('starts short, and the toggle switches to the full questions and back', async () => {
    setLayout(true);
    const user = userEvent.setup();
    renderWithProviders(<Desk />);
    const toggle = screen.getByRole('button', { name: 'Show full questions' });
    expect(screen.getByText('Problem')).toBeInTheDocument();
    await user.click(toggle);
    expect(toggle).toHaveAccessibleName('Show short questions');
    expect(screen.getByText('What problem are you solving?')).toBeInTheDocument();
    expect(screen.queryByText('Problem')).toBeNull();
    expect(toggle).toHaveFocus();
  });

  it('draws no toggle when no answered question has a short label that differs from its question', () => {
    setLayout(true);
    const plain = [q('q.a', 'First?'), q('q.b', 'Second?', 'Second?'), q('q.c', 'Third question here?', 'Third')];
    renderWithProviders(<AppRequestPane groups={[{ id: 'g', title: 'Your request', questions: plain }]} answers={{ 'q.a': 'x', 'q.b': 'y' }} heading="The request" />);
    // q.c has a different short label but is not answered, so it is not drawn.
    expect(screen.queryByRole('button', { name: /questions/ })).toBeNull();
    expect(screen.getByText('First?')).toBeInTheDocument();
  });

  it('can start with the full questions', () => {
    setLayout(true);
    renderWithProviders(<Desk startShort={false} />);
    expect(screen.getByText('What problem are you solving?')).toBeInTheDocument();
  });

  it('the toggle keeps the mark and says nothing new', async () => {
    setLayout(true);
    const user = userEvent.setup();
    const { container } = renderWithProviders(<Desk />);
    await user.click(screen.getByRole('button', { name: /Show in the request/ }));
    const before = container.querySelector('mark');
    expect(before?.textContent).toBe('spend hours phoning');
    // The line is spoken a moment after the press: wait for it, press the toggle, wait longer than the delay, and see that nothing was written again.
    await waitFor(() => expect(screen.getByRole('status').textContent).toMatch(/Marked in the request/));
    const said = screen.getByRole('status').textContent;
    const writes: string[] = [];
    const watch = new MutationObserver(() => writes.push(screen.getByRole('status').textContent ?? ''));
    watch.observe(screen.getByRole('status'), { childList: true, characterData: true, subtree: true });
    await user.click(screen.getByRole('button', { name: 'Show full questions' }));
    await new Promise((r) => setTimeout(r, 400));
    watch.disconnect();
    expect(container.querySelector('mark')).toBe(before);
    expect(screen.getByRole('status').textContent).toBe(said);
    expect(writes).toEqual([]);
  });

  it('the toggle keeps the reading place: the row at the top of the pane stays where it was', async () => {
    setLayout(true);
    const user = userEvent.setup();
    renderWithProviders(<Desk />);
    const pane = screen.getByTestId('pane');
    // Full questions make the first row 30 px taller: the rows below it move down by 30.
    const shiftNow = (): number => (screen.queryByRole('button', { name: 'Show full questions' }) === null ? 30 : 0);
    const real = HTMLElement.prototype.getBoundingClientRect;
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const r = real.call(this);
      const top = this === pane ? 0 : this.dataset['questionId'] === 'q.goal' ? 100 + shiftNow() : this.dataset['questionId'] === 'q.problem' ? -40 + shiftNow() : r.top;
      const height = this === pane ? 200 : this.dataset['questionId'] === undefined ? 0 : 60;
      return { ...r, top, bottom: top + height, height, left: 0, right: 0, width: 0, x: 0, y: top, toJSON: () => ({}) } as DOMRect;
    });
    pane.scrollTop = 10;
    await user.click(screen.getByRole('button', { name: 'Show full questions' }));
    // The top row in view is q.problem (bottom 20 + 0 > 0), 30 lower than before: the pane scrolls down by 30 to keep it.
    expect(pane.scrollTop).toBe(40);
    vi.restoreAllMocks();
  });

  it('has no axe violations', async () => {
    setLayout(true);
    const { container } = renderWithProviders(<Desk />);
    expect(await axe(container)).toHaveNoViolations();
  });
});

function Page({ onOther }: { onOther?: () => void }) {
  return (
    <div>
      <AppDetailsCorner hint="2 similar requests">
        <h3>Similar requests</h3>
        <p>Request A</p>
        <button type="button" onClick={onOther}>
          Export PDF
        </button>
      </AppDetailsCorner>
      <button type="button">After</button>
    </div>
  );
}

describe('AppAnswerList pairs and the toggle slot (the coordinator page)', () => {
  const YES = q('q.yes', 'Is it hosted by the University?', 'Hosted');
  const answers = { ...ANSWERS, 'q.yes': 'Yes' };

  it('with `pairs`, a short answer sits beside its question and a long one stays under it', () => {
    render(<AppAnswerList questions={[PROBLEM, YES]} answers={answers} pairs />);
    expect(screen.getByText('Yes').closest('div')).toHaveAttribute('data-pair', 'true');
    expect(screen.getByText(ANSWERS['q.problem'] as string).closest('div')).not.toHaveAttribute('data-pair');
  });

  it('without `pairs`, nothing is a pair (as before)', () => {
    render(<AppAnswerList questions={[PROBLEM, YES]} answers={answers} />);
    expect(screen.getByText('Yes').closest('div')).not.toHaveAttribute('data-pair');
  });

  it('`toggleSlot`: the button is drawn in the slot the page gives, not above the list', async () => {
    const slot = document.createElement('div');
    document.body.appendChild(slot);
    render(<AppRequestPane groups={GROUPS} answers={ANSWERS} heading="The request" toggleSlot={slot} />);
    expect(within(slot).getByRole('button', { name: 'Show full questions' })).toBeInTheDocument();
    slot.remove();
  });
});

describe('AppDetailsCorner: closing while words typed in it would be lost (QA F6b)', () => {
  it('with a guard that gives a sentence, Close and Escape keep the box open and say it', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <AppDetailsCorner guard={() => 'Send or cancel the open step first. What you wrote in it is kept.'}>
        <p>Inside</p>
      </AppDetailsCorner>,
    );
    await user.click(screen.getByRole('button', { name: /^Details/ }));
    await user.click(await screen.findByRole('button', { name: 'Close' }));
    expect(await screen.findByText('Send or cancel the open step first. What you wrote in it is kept.')).toBeInTheDocument();
    expect(screen.getByText('Inside')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.getByText('Inside')).toBeInTheDocument();
  });

  it('with a guard that says nothing, it closes as before', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <AppDetailsCorner guard={() => null}>
        <p>Inside</p>
      </AppDetailsCorner>,
    );
    await user.click(screen.getByRole('button', { name: /^Details/ }));
    await user.click(await screen.findByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByText('Inside')).toBeNull());
  });
});

describe('AppDetailsCorner: quiet, with a mark', () => {
  it('the name still starts with "Details"; the mark is said in words and only drawn when asked for', () => {
    const { unmount } = renderWithProviders(
      <AppDetailsCorner quiet mark>
        x
      </AppDetailsCorner>,
    );
    const button = screen.getByRole('button', { name: /^Details/ });
    expect(button.textContent).toMatch(/Details, worth a look/);
    expect(button.dataset['variant']).toBe('ghost');
    expect(button.querySelector('svg')).not.toBeNull();
    unmount();
    renderWithProviders(<AppDetailsCorner>x</AppDetailsCorner>);
    expect(screen.getByRole('button', { name: 'Details' }).querySelector('svg')).toBeNull();
  });
});

describe('AppDetailsCorner: closed by what is inside it', () => {
  it('a function as children gets `close(then)`: the box goes first, then `then` runs, and nothing is open by then', async () => {
    const user = userEvent.setup();
    let seen: boolean | null = null;
    renderWithProviders(
      <AppDetailsCorner>
        {({ close }) => (
          <button
            type="button"
            onClick={() =>
              close(() => {
                seen = document.querySelector('[role="dialog"]') !== null;
              })
            }
          >
            Move away
          </button>
        )}
      </AppDetailsCorner>,
    );
    await user.click(screen.getByRole('button', { name: /^Details/ }));
    await user.click(await screen.findByRole('button', { name: 'Move away' }));
    await vi.waitFor(() => expect(seen).toBe(false));
  });

  it('`buttonRef` is the Details button, so the page can put the cursor back on it', async () => {
    const ref = { current: null as HTMLButtonElement | null };
    renderWithProviders(<AppDetailsCorner buttonRef={ref}>x</AppDetailsCorner>);
    expect(ref.current).toBe(screen.getByRole('button', { name: 'Details' }));
  });
});

describe('AppDetailsCorner', () => {
  it('names the button with its visible words first, and opens a box holding what the page gives it', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Page />);
    const open = screen.getByRole('button', { name: /^Details/ });
    expect(open).toHaveAccessibleName(/^Details ?, 2 similar requests$/);
    expect(open).toHaveAttribute('aria-haspopup', 'dialog');
    expect(screen.queryByText('Request A')).toBeNull();
    await user.click(open);
    const box = await screen.findByRole('dialog', { name: 'Details' });
    expect(box).toHaveTextContent('Request A');
    expect(screen.getByRole('button', { name: 'Export PDF' })).toBeInTheDocument();
  });

  it('closes with Escape and gives focus back to the button', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Page />);
    const open = screen.getByRole('button', { name: /^Details/ });
    await user.click(open);
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await vi.waitFor(() => expect(open).toHaveFocus());
  });

  it('closes with its own Close button', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Page />);
    await user.click(screen.getByRole('button', { name: /^Details/ }));
    await user.click(await screen.findByRole('button', { name: 'Close' }));
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('works without a hint', () => {
    renderWithProviders(<AppDetailsCorner>x</AppDetailsCorner>);
    expect(screen.getByRole('button', { name: 'Details' })).toBeInTheDocument();
  });

  it('has no axe violations, closed or open', async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(<Page />);
    expect(await axe(container)).toHaveNoViolations();
    await user.click(screen.getByRole('button', { name: /^Details/ }));
    await screen.findByRole('dialog');
    await act(async () => undefined);
    expect(await axe(document.body)).toHaveNoViolations();
  });
});
