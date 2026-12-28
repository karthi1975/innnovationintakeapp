// Where focus is when a page's title is drawn, and when the loaded page's title takes the place of the one shown while it read.
import { act, screen } from '@testing-library/react';
import { StrictMode, useLayoutEffect, useState, type ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { AppPageTitle } from './AppPageTitle.tsx';

const TITLE = 'Medication robot for inpatient rooms';
const page = (key: string, { id = 'r1', to = '/', focus = true } = {}) => (
  <div key={key}>
    <button type="button">{`In ${key}`}</button>
    <AppPageTitle title={TITLE} back={{ to, label: 'Work queue' }} travelId={id} focus={focus} />
  </div>
);
/** Draws `first`; `next` puts another page in its place in one drawing, as a loaded page takes the place of the loading one. */
function start(first: ReactNode, strict = false): { next: (page: ReactNode) => void } {
  let set!: (page: ReactNode) => void;
  function Host() {
    const [shown, setShown] = useState(first);
    set = setShown;
    return shown;
  }
  renderWithProviders(strict ? <StrictMode><Host /></StrictMode> : <Host />);
  return { next: (page) => act(() => set(page)) };
}
const link = () => screen.getByRole('link', { name: /Work queue/ });
const heading = () => screen.getByRole('heading', { level: 1 });

describe('AppPageTitle: focus', () => {
  it('a person who reached the way back before the heading took focus stays there', () => {
    // Runs after the page is drawn and before the heading takes focus: the moment in which the press was lost.
    function QuickPerson() {
      useLayoutEffect(() => link().focus(), []);
      return null;
    }
    renderWithProviders(
      <>
        <AppPageTitle title={TITLE} back={{ to: '/', label: 'Work queue' }} focus />
        <QuickPerson />
      </>,
    );
    expect(link()).toHaveFocus();
  });

  it('otherwise the heading takes focus, also with no way back', () => {
    renderWithProviders(<AppPageTitle title={TITLE} focus />);
    expect(heading()).toHaveFocus();
  });

  it.each([true, false])('the way back keeps focus when the loaded page takes the place of the loading one (heading asks for focus: %s)', (focus) => {
    const { next } = start(page('loading'));
    const before = link();
    before.focus();
    next(page('loaded', { focus }));
    expect(link()).not.toBe(before);
    expect(link()).toHaveFocus();
  });

  it('the same when React runs effects twice', () => {
    const { next } = start(page('loading'), true);
    link().focus();
    next(page('loaded'));
    expect(link()).toHaveFocus();
  });

  it.each([
    ['the heading had it', () => heading().focus(), {}],
    ['a button of the page had it', () => screen.getByRole('button').focus(), {}],
    ['the way back had it, on the page of another request', () => link().focus(), { id: 'r2' }],
    ['the way back had it, on a page of the request that goes back elsewhere', () => link().focus(), { to: '/submissions/r1/workspace' }],
  ])('the heading takes focus when %s', (_, put, other) => {
    const { next } = start(page('first'));
    put();
    next(page('second', other));
    expect(heading()).toHaveFocus();
  });

  it('a page opened again later starts at its heading', async () => {
    const { next } = start(page('first'));
    link().focus();
    next(<p key="list">The list</p>);
    await Promise.resolve();
    next(page('again'));
    expect(heading()).toHaveFocus();
  });
});
