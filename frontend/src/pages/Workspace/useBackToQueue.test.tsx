import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetTravel, useLastOpened, useTravel } from '../../components/motion/index.ts';
import { AppPageTitle } from '../../components/layout/AppPageTitle.tsx';
import { recordStep, resetSteps } from '../../hooks/stepRecord.ts';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { useBackToQueue } from './useBackToQueue.ts';

function Page() {
  const last = useLastOpened();
  const go = useTravel();
  const onClick = useBackToQueue('r1');
  return (
    <>
      <output data-testid="last">{last ?? 'none'}</output>
      <button onClick={() => go('r1', () => {})}>opened from the queue</button>
      <AppPageTitle title="Portal refresh" number="INN-1" back={{ to: '/', label: 'Work queue', onClick }} travelId="r1" stay={false} />
    </>
  );
}
const press = (init: MouseEventInit = {}): boolean => {
  renderWithProviders(<Page />);
  return fireEvent.click(screen.getByRole('link', { name: /Work queue/ }), init);
};

beforeEach(() => {
  resetSteps();
  resetTravel();
});

describe('"‹ Work queue" on a request\'s page', () => {
  it('a plain press goes through the travelling title: the request is the one the list meets', () => {
    press();
    expect(screen.getByTestId('last')).toHaveTextContent('r1');
  });
  it('a press with a modifier key is left to the browser: nothing travels, and the link is not stopped', () => {
    expect(press({ ctrlKey: true })).toBe(true);
    expect(screen.getByTestId('last')).toHaveTextContent('none');
  });
  it('after a step on this request the title does not travel: the list moves the row instead', () => {
    recordStep('r1', 5);
    renderWithProviders(<Page />);
    // The person came from the queue (the row is the one to meet) and then did a step: the heading must not fly to a row that is about to move.
    fireEvent.click(screen.getByRole('button', { name: 'opened from the queue' }));
    expect(screen.getByTestId('last')).toHaveTextContent('r1');
    fireEvent.click(screen.getByRole('link', { name: /Work queue/ }));
    expect(screen.getByTestId('last')).toHaveTextContent('none');
  });
});
