/** A message that appears in a short foot is scrolled into sight with the button that was pressed (QA-known-problems 13). jsdom lays nothing out, so the places are given here; e2e/foot.messages.spec.ts proves it in Chrome. */
import { act, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { scrollFor, useShowsMessages } from './useShowsMessages.ts';

describe('how far to scroll', () => {
  const room = { top: 100, bottom: 300 };
  it.each([
    ['in sight: not at all', { top: 120, bottom: 280 }, 0],
    ['cut at the bottom: the least that shows it', { top: 250, bottom: 340 }, 40],
    ['cut at the top', { top: 70, bottom: 150 }, -30],
    ['taller than the room: its top', { top: 150, bottom: 500 }, 50],
  ])('%s', (_, what, by) => expect(scrollFor(what, room)).toBe(by));
});

/** The foot is 200 tall at the top of the window. Places inside it, before any scrolling: */
const PLACES: Record<string, [number, number]> = { box: [0, 120], go: [130, 160], message: [170, 260], tall: [170, 400] };
function Foot({ message, active = true }: { message?: 'message' | 'tall'; active?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useShowsMessages(ref, active);
  return (
    <div ref={ref} data-testid="foot">
      <textarea data-at="box" />
      <button data-at="go">Go</button>
      {message ? (
        <div role="alert" data-at={message}>
          It was not done.
        </div>
      ) : null}
    </div>
  );
}
const layOut = (): void => {
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(200);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const scrolled = screen.queryByTestId('foot')?.scrollTop ?? 0;
    const [top, bottom] = PLACES[this.dataset['at'] ?? ''] ?? [scrolled, scrolled + 200];
    return { top: top - scrolled, bottom: bottom - scrolled } as DOMRect;
  });
};
afterEach(() => vi.restoreAllMocks());

describe('a message in the foot', () => {
  it('is shown whole with the button, and the cursor stays on the button', async () => {
    layOut();
    const view = render(<Foot />);
    screen.getByRole('button').focus();
    await act(async () => view.rerender(<Foot message="message" />));
    expect(screen.getByTestId('foot').scrollTop).toBe(60);
    expect(screen.getByRole('button')).toHaveFocus();
  });
  it('one that does not fit with the button is shown from its top', async () => {
    layOut();
    const view = render(<Foot />);
    await act(async () => view.rerender(<Foot message="tall" />));
    expect(screen.getByTestId('foot').scrollTop).toBe(170);
  });
  it('nothing scrolls in one column, where the foot does not scroll inside itself', async () => {
    layOut();
    const view = render(<Foot active={false} />);
    await act(async () => view.rerender(<Foot active={false} message="message" />));
    expect(screen.getByTestId('foot').scrollTop).toBe(0);
  });
});
