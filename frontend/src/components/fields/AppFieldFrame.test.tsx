import { FluentProvider, webLightTheme } from '@fluentui/react-components';
import type { Question } from '@intake/shared/definitions/types';
import { fireEvent, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { AppFieldFrame, HelpOpenContext, HelpSummaryContext } from './AppFieldFrame.tsx';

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
