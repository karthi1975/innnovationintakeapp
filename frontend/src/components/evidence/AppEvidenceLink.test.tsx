import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { has } from '../../test/cssOf.ts';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { mediaQuery } from '../../theme/density.ts';
import { AppEvidenceLink } from './AppEvidenceLink.tsx';
import { EvidenceProvider, useEvidence } from './EvidenceContext.tsx';
import { RequestTextProvider } from './RequestTextContext.tsx';
import type { RequestAnswer } from './requestText.ts';

const ANSWERS: RequestAnswer[] = [
  { questionId: 'q.problem', label: 'What problem are you solving?', text: 'Nurses spend hours phoning patients every week.' },
  { questionId: 'q.a', label: 'Uses patient data?', text: 'Yes' },
  { questionId: 'q.b', label: 'In the cloud?', text: 'Yes' },
  { questionId: 'q.c', label: 'Vendor?', text: 'Yes' },
];

/** Two panes when `twoPanes`; matchMedia answers only the desk query. */
function setLayout(twoPanes: boolean): void {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === mediaQuery.desk ? twoPanes : false, media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));
}

function ActiveProbe() {
  const ev = useEvidence();
  return <p data-testid="active">{ev?.active ? `${ev.active.claimId}|${ev.active.questionId}|${ev.active.label}` : 'none'}</p>;
}

function page(link: React.ReactElement, answers: RequestAnswer[] = ANSWERS) {
  return renderWithProviders(
    <main>
      <RequestTextProvider answers={answers}>
        <EvidenceProvider>
          <ActiveProbe />
          {link}
        </EvidenceProvider>
      </RequestTextProvider>
    </main>,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('AppEvidenceLink outside a provider', () => {
  it('draws nothing', () => {
    const { container } = renderWithProviders(<AppEvidenceLink claimId="c1" quote="spend hours" questionId="q.problem" />);
    expect(container.firstElementChild).toBeEmptyDOMElement();
  });

  it('draws nothing with only the evidence provider, or only the text provider', () => {
    const a = renderWithProviders(<EvidenceProvider><AppEvidenceLink claimId="c1" quote="spend hours" /></EvidenceProvider>);
    expect(a.container.firstElementChild).toBeEmptyDOMElement();
    a.unmount();
    const b = renderWithProviders(<RequestTextProvider answers={ANSWERS}><AppEvidenceLink claimId="c1" quote="spend hours" /></RequestTextProvider>);
    expect(b.container.firstElementChild).toBeEmptyDOMElement();
  });
});

describe('AppEvidenceLink in two panes', () => {
  it('shows the words on one press, keeps focus on the button and changes its label', async () => {
    setLayout(true);
    const user = userEvent.setup();
    page(<AppEvidenceLink claimId="c1" quote="spend hours phoning" questionId="q.problem" />);
    const button = screen.getByRole('button', { name: 'Show in the request: What problem are you solving?' });
    expect(button).not.toHaveAttribute('aria-expanded');
    await user.click(button);
    expect(screen.getByTestId('active')).toHaveTextContent('c1|q.problem|What problem are you solving?');
    const after = screen.getByRole('button', { name: 'Shown in the request: What problem are you solving?' });
    expect(after).toBe(button);
    expect(after).toHaveFocus();
    await user.keyboard('{Tab}{Shift>}{Tab}{/Shift}');
    expect(after).toHaveFocus();
  });

  it('clears on Escape and the label goes back', async () => {
    setLayout(true);
    const user = userEvent.setup();
    page(<AppEvidenceLink claimId="c1" quote="spend hours phoning" questionId="q.problem" />);
    await user.click(screen.getByRole('button'));
    await user.keyboard('{Escape}');
    expect(screen.getByTestId('active')).toHaveTextContent('none');
    expect(screen.getByRole('button', { name: /^Show in the request/ })).toBeInTheDocument();
  });

  it('is not "shown" when another claim is the active one', async () => {
    setLayout(true);
    const user = userEvent.setup();
    page(<><AppEvidenceLink claimId="c1" quote="spend hours" questionId="q.problem" /><AppEvidenceLink claimId="c2" quote="phoning patients" questionId="q.problem" /></>);
    const [one, two] = screen.getAllByRole('button') as [HTMLElement, HTMLElement];
    await user.click(one);
    await user.click(two);
    expect(one).toHaveAccessibleName(/^Show in the request/);
    expect(two).toHaveAccessibleName(/^Shown in the request/);
  });

  it('keeps both labels in one grid cell, one of them hidden from everyone', async () => {
    setLayout(true);
    const user = userEvent.setup();
    page(<AppEvidenceLink claimId="c1" quote="spend hours" questionId="q.problem" />);
    const button = screen.getByRole('button');
    const show = within(button).getByText('Show in the request');
    const shown = within(button).getByText('Shown in the request');
    expect(show.parentElement).toBe(shown.parentElement);
    expect(has(show.parentElement as Element, 'display', '(inline-)?grid')).toBe(true);
    expect(has(show, 'grid-area', '1\\s*/\\s*1')).toBe(true);
    // Both words start at the left of the cell: the shorter one is not centred, so it stands at the text's own left edge.
    expect(has(show.parentElement as Element, 'justify-items', 'start')).toBe(true);
    expect(has(shown, 'grid-area', '1\\s*/\\s*1')).toBe(true);
    expect(shown).toHaveAttribute('aria-hidden', 'true');
    expect(has(shown, 'visibility', 'hidden')).toBe(true);
    await user.click(button);
    expect(show).toHaveAttribute('aria-hidden', 'true');
    expect(has(show, 'visibility', 'hidden')).toBe(true);
    expect(shown).not.toHaveAttribute('aria-hidden');
  });

  it('opens the stored answer when the same words are in three answers, and says how many others', async () => {
    setLayout(true);
    const user = userEvent.setup();
    page(<AppEvidenceLink claimId="c1" quote="Yes" questionId="q.b" />);
    expect(screen.getByText('The same words are in 2 other answers.')).toBeInTheDocument();
    await user.click(screen.getByRole('button'));
    expect(screen.getByTestId('active')).toHaveTextContent('c1|q.b|In the cloud?');
  });

  it('says "1 other answer" in the singular and says nothing when there are none', () => {
    setLayout(true);
    const two: RequestAnswer[] = [ANSWERS[1] as RequestAnswer, ANSWERS[2] as RequestAnswer];
    const a = page(<AppEvidenceLink claimId="c1" quote="Yes" questionId="q.a" />, two);
    expect(screen.getByText('The same words are in 1 other answer.')).toBeInTheDocument();
    a.unmount();
    page(<AppEvidenceLink claimId="c1" quote="spend hours" questionId="q.problem" />);
    expect(screen.queryByText(/The same words/)).toBeNull();
  });

  it('opens the answer it found when the id names an answer that no longer holds the words', async () => {
    setLayout(true);
    const user = userEvent.setup();
    page(<AppEvidenceLink claimId="c1" quote="phoning patients" questionId="q.a" />);
    await user.click(screen.getByRole('button'));
    expect(screen.getByTestId('active')).toHaveTextContent('c1|q.problem|');
  });

  it('has no axe violations, before and after', async () => {
    setLayout(true);
    const user = userEvent.setup();
    const { container } = page(<AppEvidenceLink claimId="c1" quote="spend hours" questionId="q.problem" />);
    expect(await axe(container)).toHaveNoViolations();
    await user.click(screen.getByRole('button'));
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('AppEvidenceLink in one column', () => {
  it('is a disclosure: the question and the answer, marked, open under the button, and nothing is shown in a pane', async () => {
    setLayout(false);
    const user = userEvent.setup();
    const { container } = page(<AppEvidenceLink claimId="c1" quote="spend hours phoning" questionId="q.problem" />);
    const button = screen.getByRole('button', { name: 'Show in the request: What problem are you solving?' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(container.querySelector('mark')).toBeNull();
    await user.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(button).toHaveFocus();
    const region = document.getElementById(button.getAttribute('aria-controls') as string) as HTMLElement;
    expect(region).toBeInTheDocument();
    expect(within(region).getByText('What problem are you solving?')).toBeInTheDocument();
    expect(region.querySelector('mark')?.textContent).toBe('spend hours phoning');
    expect(region).toHaveTextContent('Nurses spend hours phoning patients every week.');
    expect(screen.getByTestId('active')).toHaveTextContent('none');
    await user.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(container.querySelector('mark')).toBeNull();
  });

  it('marks the whole answer when only the whole answer can be marked', async () => {
    setLayout(false);
    const user = userEvent.setup();
    const { container } = page(<AppEvidenceLink claimId="c1" quote="is $1,500 – $2,000" questionId="q.m" />, [
      { questionId: 'q.m', label: 'Budget?', text: '$1,500 to $2,000', serverText: 'Budget is $1,500 – $2,000' },
    ]);
    await user.click(screen.getByRole('button'));
    expect(container.querySelector('mark')?.textContent).toBe('$1,500 to $2,000');
  });

  it('has no axe violations closed and open', async () => {
    setLayout(false);
    const user = userEvent.setup();
    const { container } = page(<AppEvidenceLink claimId="c1" quote="spend hours" questionId="q.problem" />);
    expect(await axe(container)).toHaveNoViolations();
    await user.click(screen.getByRole('button'));
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('AppEvidenceLink when the words cannot be opened', () => {
  it('draws only the given sentence, and no button, when the words are gone', async () => {
    setLayout(true);
    const { container } = page(<AppEvidenceLink claimId="c1" quote="words nobody wrote" questionId="q.problem" goneText="These words are no longer in the request." />);
    expect(screen.getByText('These words are no longer in the request.')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
    expect(container.querySelector('mark')).toBeNull();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('draws nothing when the words are gone and no sentence is given (the card says it once)', () => {
    setLayout(true);
    page(<AppEvidenceLink claimId="c1" quote="words nobody wrote" />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByText(/no longer/)).toBeNull();
  });

  it('says the answer is not on this page, with no link, when the id names a question that is not shown', async () => {
    setLayout(true);
    const { container } = page(<AppEvidenceLink claimId="c1" quote="spend hours" questionId="q.hidden" goneText="should not appear" />);
    expect(screen.getByText('These words are from an answer this page does not show.')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByText('should not appear')).toBeNull();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('works out the place again when the answers change, so a mark never sits on changed text', async () => {
    setLayout(false);
    const user = userEvent.setup();
    function Harness() {
      const [text, setText] = useState('we spend hours');
      return (
        <main>
          <button type="button" onClick={() => setText('we spend days')}>edit the request</button>
          <RequestTextProvider answers={[{ questionId: 'q.p', label: 'Problem?', text }]}>
            <EvidenceProvider>
              <AppEvidenceLink claimId="c1" quote="spend hours" questionId="q.p" goneText="Gone." />
            </EvidenceProvider>
          </RequestTextProvider>
        </main>
      );
    }
    renderWithProviders(<Harness />);
    await user.click(screen.getByRole('button', { name: /Show in the request/ }));
    expect(screen.getByRole('button', { name: /Show in the request/ })).toHaveAttribute('aria-expanded', 'true');
    await user.click(screen.getByRole('button', { name: 'edit the request' }));
    expect(screen.queryByRole('button', { name: /Show in the request/ })).toBeNull();
    expect(screen.getByText('Gone.')).toBeInTheDocument();
  });
});
