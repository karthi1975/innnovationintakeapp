import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { has } from '../../test/cssOf.ts';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { AppMarkedText } from './AppMarkedText.tsx';

describe('AppMarkedText', () => {
  it('draws plain text, with no mark element, until it is switched on', () => {
    const { container } = renderWithProviders(<p>{<AppMarkedText text="Nurses spend hours" range={{ start: 7, end: 12 }} on={false} />}</p>);
    expect(container.querySelector('mark')).toBeNull();
    expect(container.textContent).toBe('Nurses spend hours');
  });

  it('marks exactly the range, in a native mark, and keeps the text around it', () => {
    const { container } = renderWithProviders(<p><AppMarkedText text="Nurses spend hours" range={{ start: 7, end: 12 }} on /></p>);
    const mark = container.querySelector('mark');
    expect(mark?.textContent).toBe('spend');
    expect(container.textContent).toBe('Nurses spend hours');
  });

  it('marks a range at the very start and the very end', () => {
    const a = renderWithProviders(<p><AppMarkedText text="abc def" range={{ start: 0, end: 3 }} on /></p>);
    expect(a.container.querySelector('mark')?.textContent).toBe('abc');
    a.unmount();
    const b = renderWithProviders(<p><AppMarkedText text="abc def" range={{ start: 4, end: 7 }} on /></p>);
    expect(b.container.querySelector('mark')?.textContent).toBe('def');
  });

  it("marks all of the text for 'whole'", () => {
    const { container } = renderWithProviders(<p><AppMarkedText text="the whole answer" range="whole" on /></p>);
    expect(container.querySelector('mark')?.textContent).toBe('the whole answer');
  });

  it('draws plain text when there is no range', () => {
    const { container } = renderWithProviders(<p><AppMarkedText text="no place" range={null} on /></p>);
    expect(container.querySelector('mark')).toBeNull();
    expect(container.textContent).toBe('no place');
  });

  it('is yellow with a 2 px underline (yellow alone is only 1.2:1), and the underline is not skipped', () => {
    const { container } = renderWithProviders(<p><AppMarkedText text="abc def" range={{ start: 0, end: 3 }} on /></p>);
    const mark = container.querySelector('mark') as HTMLElement;
    expect(has(mark, 'background-color', 'rgb\\(255, 233, 168\\)')).toBe(true);
    expect(has(mark, 'text-decoration-line', 'underline')).toBe(true);
    expect(has(mark, 'text-decoration-skip-ink', 'none')).toBe(true);
  });

  it('has no axe violations on or off', async () => {
    const on = renderWithProviders(<main><p><AppMarkedText text="Nurses spend hours" range={{ start: 7, end: 12 }} on /></p></main>);
    expect(await axe(on.container)).toHaveNoViolations();
    on.unmount();
    const off = renderWithProviders(<main><p><AppMarkedText text="Nurses spend hours" range={{ start: 7, end: 12 }} on={false} /></p></main>);
    expect(await axe(off.container)).toHaveNoViolations();
    expect(screen.getByText('Nurses spend hours')).toBeInTheDocument();
  });
});
