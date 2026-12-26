import { FluentProvider, webLightTheme } from '@fluentui/react-components';
import type { Question } from '@intake/shared/definitions/types';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { AppFieldFrame, HelpAsIconContext, HelpOpenContext, HelpSummaryContext } from './AppFieldFrame.tsx';

const question = (help?: string): Question => ({ id: 'q1', sectionId: 's1', label: 'Problem', type: 'longText', groups: [], ...(help ? { help } : {}) });

const frame = (q: Question, wrap?: (n: ReactNode) => ReactNode) => {
  const node = (
    <FluentProvider theme={webLightTheme}>
      <AppFieldFrame question={q} required={false}>
        {() => <input aria-label="x" />}
      </AppFieldFrame>
    </FluentProvider>
  );
  return render(wrap ? wrap(node) : node);
};

const details = (c: HTMLElement) => c.querySelector('details');

describe('AppFieldFrame help (HelpOpenContext)', () => {
  it('is closed by default', () => {
    const { container } = frame(question('Because'));
    expect(details(container)?.open).toBe(false);
  });

  it('starts open when the context is true, and the person can close it', () => {
    const { container, getByText } = frame(question('Because'), (n) => <HelpOpenContext.Provider value>{n}</HelpOpenContext.Provider>);
    expect(details(container)?.open).toBe(true);
    fireEvent.click(getByText('Why we ask, and an example'));
    expect(details(container)?.open).toBe(false);
  });

  it('shows nothing when no help is written, even when the context is true', () => {
    const { container, queryByText } = frame(question(), (n) => <HelpOpenContext.Provider value>{n}</HelpOpenContext.Provider>);
    expect(details(container)).toBeNull();
    expect(queryByText('Why we ask, and an example')).toBeNull();
  });

  it('names the help by the summary the page gives for that question only, and keeps the default for the others', () => {
    const named = frame(question('Because'), (n) => <HelpSummaryContext.Provider value={{ q1: 'See an example' }}>{n}</HelpSummaryContext.Provider>);
    expect(named.getByText('See an example')).toBeInTheDocument();
    expect(named.queryByText('Why we ask, and an example')).toBeNull();
    named.unmount();
    const other = frame(question('Because'), (n) => <HelpSummaryContext.Provider value={{ other: 'See an example' }}>{n}</HelpSummaryContext.Provider>);
    expect(other.getByText('Why we ask, and an example')).toBeInTheDocument();
  });
});

describe('AppFieldFrame help behind an icon (HelpAsIconContext)', () => {
  const asIcon = (help?: string, wrap: (n: ReactNode) => ReactNode = (n) => n) =>
    frame(question(help), (n) => <HelpAsIconContext.Provider value>{wrap(n)}</HelpAsIconContext.Provider>);

  it('stays with "(optional)", without a line break between them', () => {
    asIcon('Because');
    const together = screen.getByRole('button', { name: 'Why we ask: Problem' }).parentElement!;
    expect(together).toHaveTextContent('(optional)');
    expect(together).not.toHaveTextContent('Problem');
    expect(getComputedStyle(together).flexWrap).not.toBe('wrap');
  });

  it('is a real button named after the question; the text opens under the question and closes again, by keyboard', async () => {
    const user = userEvent.setup();
    const { container, getByText } = asIcon('Why we ask: capacity is limited.\nExample: ten beds.');
    const why = screen.getByRole('button', { name: 'Why we ask: Problem' });
    // The lead words are the button's own, so the text does not say them again.
    const text = getByText(/^Capacity is limited\./);
    expect(why).toHaveAttribute('aria-expanded', 'false');
    expect(text).not.toBeVisible();
    await user.tab();
    expect(why).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(why).toHaveAttribute('aria-expanded', 'true');
    expect(why).toHaveAttribute('aria-controls', text.id);
    await waitFor(() => expect(text).toBeVisible());
    expect(text.compareDocumentPosition(screen.getByRole('textbox')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(details(container)).toBeNull();
    expect(await axe(container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
    await user.keyboard(' ');
    expect(why).toHaveAttribute('aria-expanded', 'false');
  });

  it('is not part of the name of the answer box', () => {
    asIcon('Because');
    expect(screen.getByText('Problem').closest('label')).toHaveTextContent(/^Problem$/);
  });

  it('starts open where the page asks for it, and takes the name the page gives', () => {
    asIcon('Because', (n) => (
      <HelpOpenContext.Provider value>
        <HelpSummaryContext.Provider value={{ q1: 'See an example' }}>{n}</HelpSummaryContext.Provider>
      </HelpOpenContext.Provider>
    ));
    expect(screen.getByRole('button', { name: 'See an example: Problem' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Because')).toBeVisible();
  });

  it('shows no icon when no help is written', () => {
    asIcon();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
