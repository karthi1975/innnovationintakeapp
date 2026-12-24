import type { AnswerValue, Question } from '@intake/shared/definitions/types';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { mediaQuery } from '../../theme/density.ts';
import { AppAnswerList } from '../reviewer/AppAnswerList.tsx';
import { AppEvidenceLink } from './AppEvidenceLink.tsx';
import { EvidenceProvider } from './EvidenceContext.tsx';
import { scrollPaneTo } from './paneScroll.ts';
import { AppRequestReader, type RequestGroup } from './AppRequestReader.tsx';
import { requestAnswers } from './requestAnswers.ts';
import { RequestTextProvider } from './RequestTextContext.tsx';

vi.mock('./paneScroll.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('./paneScroll.ts')>();
  return { ...real, scrollPaneTo: vi.fn(() => () => undefined) };
});
const scrolled = vi.mocked(scrollPaneTo);

const q = (id: string, label: string, type: Question['type'] = 'longText'): Question => ({ id, sectionId: 's', label, type, groups: [] }) as Question;
const PROBLEM = q('q.problem', 'What problem are you solving?');
const GOAL = q('q.goal', 'What is the goal?');
const MORE = q('q.more', 'Anything to add?');
const OWNER = q('q.owner', 'Who owns it?', 'person');

const ANSWERS: Record<string, AnswerValue | undefined> = {
  'q.problem': 'Nurses spend hours phoning patients every week.',
  'q.goal': 'Nurses spend hours less on the phone.',
  'q.more': 'A late addition.',
  'q.owner': { displayName: 'A Person' } as AnswerValue,
};

const ONE: RequestGroup[] = [{ id: 'request', title: 'Your request', questions: [PROBLEM, GOAL, OWNER] }];
const TWO: RequestGroup[] = [...ONE, { id: 'more', title: 'More information', questions: [MORE] }];

function setLayout(twoPanes: boolean): void {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === mediaQuery.desk ? twoPanes : false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }));
}

const titleFor = (t: string): string => (t === 'Your request' ? 'The request' : t);

interface DeskProps {
  groups?: RequestGroup[];
  heading?: string;
  initial?: Record<string, AnswerValue | undefined>;
  claims?: { id: string; quote: string; questionId?: string }[];
  /** The server's form of an answer, where it differs from what the page draws. */
  serverTexts?: Record<string, string>;
}

/** A pane that scrolls on its own, the reader in it, and the claims on the other side. */
function Desk({ groups = ONE, heading, initial = ANSWERS, claims = [{ id: 'c1', quote: 'spend hours phoning', questionId: 'q.problem' }], serverTexts = {} }: DeskProps) {
  const [answers, setAnswers] = useState(initial);
  const questions = groups.flatMap((g) => g.questions);
  return (
    <main>
      <RequestTextProvider answers={requestAnswers(questions, answers).map((a) => (serverTexts[a.questionId] === undefined ? a : { ...a, serverText: serverTexts[a.questionId] as string }))}>
        <EvidenceProvider>
          <div data-testid="pane" style={{ overflowY: 'auto' }}>
            <AppRequestReader groups={groups} answers={answers} titleFor={titleFor} {...(heading === undefined ? {} : { heading })} />
          </div>
          <div>
            {claims.map((c) => (
              <AppEvidenceLink key={c.id} claimId={c.id} quote={c.quote} questionId={c.questionId} />
            ))}
            <button type="button" onClick={() => setAnswers({ ...answers, 'q.problem': 'Rewritten: it is about days now.' })}>re-read</button>
            <button type="button" onClick={() => setAnswers({ ...answers, 'q.problem': `Edited. ${answers['q.problem'] as string}` })}>re-read, same words</button>
          </div>
        </EvidenceProvider>
      </RequestTextProvider>
    </main>
  );
}

const status = (): HTMLElement => screen.getByRole('status');

beforeEach(() => scrolled.mockClear());
afterEach(() => vi.unstubAllGlobals());

describe('AppRequestReader layout', () => {
  it('two panes, one group named like the region: the group is open, not named again, and counted once', () => {
    setLayout(true);
    const { container } = renderWithProviders(<Desk heading="The request" />);
    expect(screen.queryByText('The request')).toBeNull();
    expect(screen.queryByText('Your request')).toBeNull();
    const details = container.querySelector('details') as HTMLDetailsElement;
    expect(details.open).toBe(true);
    expect(screen.getByText('What problem are you solving?')).toBeInTheDocument();
    expect(screen.getByText('Nurses spend hours phoning patients every week.')).toBeInTheDocument();
  });

  it('one column, one group named like the region: folded, with a line that does not repeat the region name', () => {
    setLayout(false);
    const { container } = renderWithProviders(<Desk heading="The request" />);
    expect(screen.queryByText('The request')).toBeNull();
    expect((container.querySelector('details') as HTMLDetailsElement).open).toBe(false);
    expect(screen.getByText('Answers (3)')).toBeInTheDocument();
  });

    it('two groups: each is named through titleFor and counted, open in two panes', () => {
    setLayout(true);
    const { container } = renderWithProviders(<Desk groups={TWO} heading="The request" />);
    expect(screen.getByText('The request (3)')).toBeInTheDocument();
    expect(screen.getByText('More information (1)')).toBeInTheDocument();
    const all = Array.from(container.querySelectorAll('details'));
    expect(all).toHaveLength(2);
    expect(all.every((d) => d.open)).toBe(true);
  });

  it('two groups in one column are folded', () => {
    setLayout(false);
    const { container } = renderWithProviders(<Desk groups={TWO} heading="The request" />);
    expect(Array.from(container.querySelectorAll('details')).every((d) => !d.open)).toBe(true);
  });

  it('without a heading, a single group is named as any other', () => {
    setLayout(true);
    renderWithProviders(<Desk />);
    expect(screen.getByText('The request (3)')).toBeInTheDocument();
  });

  it('leaves out a group nobody answered, and says so when nothing is answered', () => {
    setLayout(true);
    renderWithProviders(<Desk groups={TWO} initial={{ 'q.problem': 'Only this.' }} heading="The request" />);
    expect(screen.queryByText(/More information/)).toBeNull();
    expect(screen.getByText('Answers (1)')).toBeInTheDocument();
  });

  it('says there is nothing when nothing is answered', () => {
    setLayout(true);
    renderWithProviders(<Desk initial={{}} />);
    expect(screen.getByText('Nothing has been answered yet.')).toBeInTheDocument();
  });

  it('holds no text box, and nothing that is edited', async () => {
    setLayout(true);
    const user = userEvent.setup();
    renderWithProviders(<Desk />);
    await user.click(screen.getByRole('button', { name: /Show in the request/ }));
    const region = screen.getByTestId('pane');
    expect(region.querySelector('input, textarea, select, [contenteditable]')).toBeNull();
  });

  it('has no axe violations in either layout', async () => {
    setLayout(true);
    const a = renderWithProviders(<Desk groups={TWO} heading="The request" />);
    expect(await axe(a.container)).toHaveNoViolations();
    a.unmount();
    setLayout(false);
    const b = renderWithProviders(<Desk groups={TWO} heading="The request" />);
    expect(await axe(b.container)).toHaveNoViolations();
  });
});

describe('AppRequestReader showing the words', () => {
  it('marks exactly the words, in the answer the claim rests on, and nowhere else', async () => {
    setLayout(true);
    const user = userEvent.setup();
    const { container } = renderWithProviders(<Desk />);
    expect(container.querySelector('mark')).toBeNull();
    await user.click(screen.getByRole('button', { name: /Show in the request/ }));
    const marks = container.querySelectorAll('mark');
    expect(marks).toHaveLength(1);
    expect(marks[0]?.textContent).toBe('spend hours phoning');
    expect(screen.getByTestId('pane')).toContainElement(marks[0] as HTMLElement);
  });

  it('moves the pane to the MARKED WORDS, not to the answer, and moves only the pane', async () => {
    setLayout(true);
    const user = userEvent.setup();
    const windowScroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    const { container } = renderWithProviders(<Desk />);
    await user.click(screen.getByRole('button', { name: /Show in the request/ }));
    expect(scrolled).toHaveBeenCalledTimes(1);
    const [pane, target] = scrolled.mock.calls[0] as [HTMLElement, HTMLElement];
    expect(pane).toBe(screen.getByTestId('pane'));
    expect(target).toBe(container.querySelector('mark'));
    expect(windowScroll).not.toHaveBeenCalled();
  });

  it("with 'whole', marks all of the answer and moves to the top of the answer", async () => {
    setLayout(true);
    const user = userEvent.setup();
    const { container } = renderWithProviders(
      <Desk serverTexts={{ 'q.problem': 'Nurses spend hours phoning patients every week. Extra words.' }} claims={[{ id: 'c1', quote: 'every week. extra words', questionId: 'q.problem' }]} />,
    );
    await user.click(screen.getByRole('button', { name: /Show in the request/ }));
    expect(container.querySelector('mark')?.textContent).toBe('Nurses spend hours phoning patients every week.');
    const [, target] = scrolled.mock.calls[0] as [HTMLElement, HTMLElement];
    expect(target.dataset['questionId']).toBe('q.problem');
    expect(target).toContainElement(container.querySelector('mark'));
  });

  it('opens a group that was folded, before it measures, and keeps the place of the button', async () => {
    setLayout(true);
    const user = userEvent.setup();
    const { container } = renderWithProviders(<Desk groups={TWO} heading="The request" claims={[{ id: 'c9', quote: 'late addition', questionId: 'q.more' }]} />);
    const folded = screen.getByText('More information (1)');
    await user.click(folded);
    const details = folded.closest('details') as HTMLDetailsElement;
    expect(details.open).toBe(false);
    scrolled.mockImplementation(() => {
      expect(details.open).toBe(true);
      return () => undefined;
    });
    const button = screen.getByRole('button', { name: /Show in the request/ });
    await user.click(button);
    expect(details.open).toBe(true);
    expect(scrolled).toHaveBeenCalledTimes(1);
    expect(container.querySelector('mark')?.textContent).toBe('late addition');
    expect(button).toHaveFocus();
  });

  it('says one polite line naming the question, then the words around them', async () => {
    setLayout(true);
    const user = userEvent.setup();
    renderWithProviders(<Desk />);
    expect(status()).toHaveAttribute('aria-live', 'polite');
    expect(status()).toBeEmptyDOMElement();
    await user.click(screen.getByRole('button', { name: /Show in the request/ }));
    await waitFor(() => expect(status()).toHaveTextContent('Marked in the request, under \u201CWhat problem are you solving?\u201D. Nurses spend hours phoning patients every week.'));
  });

  it('says it once per press, and again when the same claim is pressed again', async () => {
    setLayout(true);
    const user = userEvent.setup();
    renderWithProviders(<Desk />);
    const button = screen.getByRole('button', { name: /Show in the request/ });
    const seen: string[] = [];
    const watch = new MutationObserver(() => seen.push(status().textContent ?? ''));
    watch.observe(status(), { childList: true, characterData: true, subtree: true });
    await user.click(button);
    await waitFor(() => expect(status()).not.toBeEmptyDOMElement());
    await user.click(button);
    await waitFor(() => expect(seen.filter((s) => s.startsWith('Marked')).length).toBe(2));
    watch.disconnect();
    expect(seen.filter((s) => s.startsWith('Marked'))).toHaveLength(2);
  });

  it('brings the words back when the same claim is pressed after the reader scrolled away', async () => {
    setLayout(true);
    const user = userEvent.setup();
    renderWithProviders(<Desk />);
    const button = screen.getByRole('button', { name: /Shown|Show in the request/ });
    await user.click(button);
    expect(scrolled).toHaveBeenCalledTimes(1);
    screen.getByTestId('pane').scrollTop = 500; // the person scrolled away
    await user.click(button);
    expect(scrolled).toHaveBeenCalledTimes(2);
  });

  it('moves to the other claim and marks its words instead', async () => {
    setLayout(true);
    const user = userEvent.setup();
    const claims = [
      { id: 'c1', quote: 'spend hours phoning', questionId: 'q.problem' },
      { id: 'c2', quote: 'hours less', questionId: 'q.goal' },
    ];
    const { container } = renderWithProviders(<Desk claims={claims} />);
    const [one, two] = screen.getAllByRole('button', { name: /Show in the request/ }) as [HTMLElement, HTMLElement];
    await user.click(one);
    await user.click(two);
    const marks = container.querySelectorAll('mark');
    expect(marks).toHaveLength(1);
    expect(marks[0]?.textContent).toBe('hours less');
  });

  it('Escape clears the mark and the line', async () => {
    setLayout(true);
    const user = userEvent.setup();
    const { container } = renderWithProviders(<Desk />);
    await user.click(screen.getByRole('button', { name: /Show in the request/ }));
    await waitFor(() => expect(status()).not.toBeEmptyDOMElement());
    await user.keyboard('{Escape}');
    expect(container.querySelector('mark')).toBeNull();
    await waitFor(() => expect(status()).toBeEmptyDOMElement());
  });

  it('when the request is re-read and the words moved, the mark follows them, with no new move and no new line', async () => {
    setLayout(true);
    const user = userEvent.setup();
    const { container } = renderWithProviders(<Desk />);
    await user.click(screen.getByRole('button', { name: /Show in the request/ }));
    await waitFor(() => expect(status()).not.toBeEmptyDOMElement());
    const before = status().textContent;
    scrolled.mockClear();
    await user.click(screen.getByRole('button', { name: 're-read, same words' }));
    expect(container.querySelector('mark')?.textContent).toBe('spend hours phoning');
    expect(scrolled).not.toHaveBeenCalled();
    expect(status().textContent).toBe(before);
  });

  it('when the request is re-read and the words are gone, no stale mark, no second move and no second line', async () => {
    setLayout(true);
    const user = userEvent.setup();
    const { container } = renderWithProviders(<Desk />);
    await user.click(screen.getByRole('button', { name: /Show in the request/ }));
    await waitFor(() => expect(status()).not.toBeEmptyDOMElement());
    scrolled.mockClear();
    const lines: string[] = [];
    const watch = new MutationObserver(() => lines.push(status().textContent ?? ''));
    watch.observe(status(), { childList: true, characterData: true, subtree: true });
    await user.click(screen.getByRole('button', { name: 're-read' }));
    await act(async () => new Promise((r) => setTimeout(r, 80)));
    watch.disconnect();
    expect(container.querySelector('mark')).toBeNull();
    expect(scrolled).not.toHaveBeenCalled();
    expect(lines.filter((l) => l.startsWith('Marked'))).toHaveLength(0);
    expect(screen.getByText('Rewritten: it is about days now.')).toBeInTheDocument();
  });

  it('in one column it marks nothing and moves nothing: the claim opens the words under its own button', async () => {
    setLayout(false);
    const user = userEvent.setup();
    renderWithProviders(<Desk />);
    await user.click(screen.getByRole('button', { name: /Show in the request/ }));
    const reader = screen.getByTestId('pane');
    expect(within(reader).queryByText('spend hours phoning')).toBeNull();
    expect(reader.querySelector('mark')).toBeNull();
    expect(scrolled).not.toHaveBeenCalled();
    await new Promise((r) => setTimeout(r, 400)); // longer than the line's delay: "nothing was said" is only true if it stays empty after it
    expect(status()).toBeEmptyDOMElement();
  });

  it('has no axe violations while a mark is shown', async () => {
    setLayout(true);
    const user = userEvent.setup();
    const { container } = renderWithProviders(<Desk groups={TWO} heading="The request" />);
    await user.click(screen.getByRole('button', { name: /Show in the request/ }));
    await waitFor(() => expect(status()).not.toBeEmptyDOMElement());
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('AppAnswerList option for marks', () => {
  const questions = [PROBLEM, GOAL];

  it('without the option draws exactly what it did: no ids, no marks', () => {
    const { container } = renderWithProviders(<AppAnswerList questions={questions} answers={ANSWERS} />);
    expect(container.querySelector('[data-question-id]')).toBeNull();
    expect(container.querySelector('mark')).toBeNull();
    expect(container.querySelectorAll('dt')).toHaveLength(2);
    expect(container.querySelector('dd')?.textContent).toBe('Nurses spend hours phoning patients every week.');
  });

  it('with the option and a mark, marks the range of the named answer only', () => {
    const marked = { questionId: 'q.problem', text: ANSWERS['q.problem'] as string, range: { start: 7, end: 26 } };
    const { container } = renderWithProviders(<AppAnswerList questions={questions} answers={ANSWERS} marked={marked} />);
    expect(container.querySelectorAll('[data-question-id]')).toHaveLength(2);
    expect(container.querySelectorAll('mark')).toHaveLength(1);
    expect(container.querySelector('mark')?.textContent).toBe('spend hours phoning');
  });

  it('with the option and null, tags the answers and marks nothing', () => {
    const { container } = renderWithProviders(<AppAnswerList questions={questions} answers={ANSWERS} marked={null} />);
    expect(container.querySelectorAll('[data-question-id]')).toHaveLength(2);
    expect(container.querySelector('mark')).toBeNull();
  });

  it('never marks when the text on screen is not the text the range was found in', () => {
    const marked = { questionId: 'q.problem', text: 'some other text', range: { start: 0, end: 4 } };
    const { container } = renderWithProviders(<AppAnswerList questions={questions} answers={ANSWERS} marked={marked} />);
    expect(container.querySelector('mark')).toBeNull();
  });
});
