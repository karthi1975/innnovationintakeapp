import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { AppPageTitle } from '../components/layout/AppPageTitle.tsx';
import { resetTravel, useLastOpened, useTravel } from '../components/motion/index.ts';
import { renderWithProviders } from '../test/renderWithProviders.tsx';
import { recordStep, resetSteps, reviewScope } from './stepRecord.ts';
import { useBackToList } from './useBackToList.ts';

function Page({ to, label, scope }: { to: string; label: string; scope?: string }) {
  const last = useLastOpened();
  const go = useTravel();
  const onClick = useBackToList('r1', to, scope);
  return (
    <>
      <output data-testid="last">{last ?? 'none'}</output>
      <button onClick={() => go('r1', () => {})}>opened from the list</button>
      <AppPageTitle title="Portal refresh" number="INN-1" back={{ to, label, onClick }} travelId="r1" stay={false} />
    </>
  );
}
const link = (label: string) => screen.getByRole('link', { name: new RegExp(`^‹ ${label}`) });
const last = () => screen.getByTestId('last');

beforeEach(() => {
  resetSteps();
  resetTravel();
});

describe.each([
  ['the work queue', '/', 'Work queue', undefined, undefined],
  ['a domain review', '/domains', 'Domain queue', reviewScope('security'), reviewScope('security')],
] as const)('the way back from %s', (_name, to, label, scope, recordScope) => {
  const show = () => renderWithProviders(<Page to={to} label={label} {...(scope ? { scope } : {})} />);
  it('a plain press goes through the travelling title: the request is the one the list meets', () => {
    show();
    fireEvent.click(link(label));
    expect(last()).toHaveTextContent('r1');
  });
  it('a press with a modifier key is left to the browser: nothing travels', () => {
    show();
    fireEvent.click(link(label), { ctrlKey: true });
    expect(last()).toHaveTextContent('none');
  });
  it('after a step on this request the title does not travel: the list moves the row instead', () => {
    recordStep('r1', 5, recordScope);
    show();
    fireEvent.click(screen.getByRole('button', { name: 'opened from the list' }));
    expect(last()).toHaveTextContent('r1');
    fireEvent.click(link(label));
    expect(last()).toHaveTextContent('none');
  });
});

describe('the scope of the step record', () => {
  it('a review does not count a step recorded on the request itself', () => {
    recordStep('r1', 3);
    renderWithProviders(<Page to="/domains" label="Domain queue" scope={reviewScope('security')} />);
    fireEvent.click(link('Domain queue'));
    expect(last()).toHaveTextContent('r1');
  });
  it('the work queue does not count a step recorded on a review', () => {
    recordStep('r1', 3, reviewScope('security'));
    renderWithProviders(<Page to="/" label="Work queue" />);
    fireEvent.click(link('Work queue'));
    expect(last()).toHaveTextContent('r1');
  });
});
