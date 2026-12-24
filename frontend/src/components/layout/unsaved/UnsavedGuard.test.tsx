import { FluentProvider } from '@fluentui/react-components';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLayoutEffect, useState } from 'react';
import { createMemoryRouter, Link, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { LeaveGuard } from '../../submission/LeaveGuard.tsx';
import { useNavigate } from 'react-router';
import { useTravel } from '../../motion/index.ts';
import { utahHealthTheme } from '../../../theme/utahHealthTheme.ts';
import { UnsavedGuard, useHasUnsaved, useUnsaved } from './index.ts';

/** A box that reports to the page's guard, as a real one does. */
function Box({ name, label }: { name: string; label: string }) {
  const [text, setText] = useState('');
  useUnsaved(name, text.trim() !== '');
  return (
    <label>
      {label}
      <input value={text} onChange={(e) => setText(e.target.value)} />
    </label>
  );
}

function Page({ names = ['reason'] }: { names?: string[] }) {
  return (
    <UnsavedGuard>
      <main>
        {names.map((n) => (
          <Box key={n} name={n} label={`Box ${n}`} />
        ))}
        <Link to="/other">Other page</Link>
        <Link to="/?tab=2">Same page</Link>
      </main>
    </UnsavedGuard>
  );
}

function setup(names?: string[]) {
  const router = createMemoryRouter(
    [
      { path: '/', element: <Page {...(names ? { names } : {})} /> },
      { path: '/other', element: <p>The other page</p> },
    ],
    { initialEntries: ['/'] },
  );
  const view = render(
    <FluentProvider theme={utahHealthTheme}>
      <RouterProvider router={router} />
    </FluentProvider>,
  );
  return { router, ...view };
}

afterEach(() => vi.restoreAllMocks());

describe('LeaveGuard (the form) inside a page guard', () => {
  it('adds no second blocker: one warning names the answers and the box together', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const user = userEvent.setup();
    const router = createMemoryRouter(
      [
        {
          path: '/',
          element: (
            <UnsavedGuard>
              <main>
                <LeaveGuard auto={{ unsaved: 2, hasUnsaved: () => true }} />
                <Box name="reason" label="Box reason" />
                <Link to="/other">Other page</Link>
              </main>
            </UnsavedGuard>
          ),
        },
        { path: '/other', element: <p>The other page</p> },
      ],
      { initialEntries: ['/'] },
    );
    render(
      <FluentProvider theme={utahHealthTheme}>
        <RouterProvider router={router} />
      </FluentProvider>,
    );
    await user.type(screen.getByLabelText('Box reason'), 'a');
    await user.click(screen.getByRole('link', { name: 'Other page' }));
    const dialogs = await screen.findAllByRole('alertdialog');
    expect(dialogs).toHaveLength(1);
    expect(within(dialogs[0]!).getByText('Your answer and your reason are not saved.')).toBeInTheDocument();
    expect(warn.mock.calls.filter((c) => /one blocker/i.test(String(c[0])))).toHaveLength(0);
  });
});

describe('UnsavedGuard with the travelling title', () => {
  it('a step that would travel (a view transition) is held like any other, and goes on when the person leaves', async () => {
    (document as unknown as { startViewTransition: () => void }).startViewTransition = () => undefined;
    function Opener() {
      const go = useTravel();
      const navigate = useNavigate();
      return (
        <button type="button" onClick={() => go('r1', () => navigate('/other'))}>
          Open r1
        </button>
      );
    }
    const user = userEvent.setup();
    const router = createMemoryRouter(
      [
        {
          path: '/',
          element: (
            <UnsavedGuard>
              <main>
                <Box name="reason" label="Box reason" />
                <Opener />
              </main>
            </UnsavedGuard>
          ),
        },
        { path: '/other', element: <p>The other page</p> },
      ],
      { initialEntries: ['/'] },
    );
    render(
      <FluentProvider theme={utahHealthTheme}>
        <RouterProvider router={router} />
      </FluentProvider>,
    );
    await user.type(screen.getByLabelText('Box reason'), 'a');
    await user.click(screen.getByRole('button', { name: 'Open r1' }));
    expect(await screen.findAllByRole('alertdialog')).toHaveLength(1);
    expect(router.state.location.pathname).toBe('/');
    await user.click(screen.getByRole('button', { name: 'Leave' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/other'));
    delete (document as unknown as { startViewTransition?: () => void }).startViewTransition;
  });
});

describe('useHasUnsaved', () => {
  function Reader({ sink }: { sink: (ask: () => boolean) => void }) {
    const ask = useHasUnsaved();
    useLayoutEffect(() => sink(ask));
    return null;
  }
  it('answers live whether any box holds something, and false outside a guard', async () => {
    let outside: () => boolean = () => true;
    render(<Reader sink={(f) => (outside = f)} />);
    expect(outside()).toBe(false);
    const user = userEvent.setup();
    let inside: () => boolean = () => false;
    const router = createMemoryRouter([
      {
        path: '/',
        element: (
          <UnsavedGuard>
            <main>
              <Reader sink={(f) => (inside = f)} />
              <Box name="reason" label="Box reason" />
            </main>
          </UnsavedGuard>
        ),
      },
    ]);
    render(
      <FluentProvider theme={utahHealthTheme}>
        <RouterProvider router={router} />
      </FluentProvider>,
    );
    expect(inside()).toBe(false);
    await user.type(screen.getByLabelText('Box reason'), 'a');
    expect(inside()).toBe(true);
    await user.clear(screen.getByLabelText('Box reason'));
    expect(inside()).toBe(false);
  });
});

describe('UnsavedGuard: two boxes with the same name', () => {
  function Twin() {
    const [shown, setShown] = useState(true);
    return (
      <UnsavedGuard>
        <main>
          <Box name="reason" label="First" />
          {shown ? <Box name="reason" label="Second" /> : null}
          <button type="button" onClick={() => setShown(false)}>
            Close second
          </button>
          <Link to="/other">Other page</Link>
        </main>
      </UnsavedGuard>
    );
  }
  const twin = () => {
    const router = createMemoryRouter(
      [
        { path: '/', element: <Twin /> },
        { path: '/other', element: <p>The other page</p> },
      ],
      { initialEntries: ['/'] },
    );
    render(
      <FluentProvider theme={utahHealthTheme}>
        <RouterProvider router={router} />
      </FluentProvider>,
    );
    return router;
  };

  it('closing the second box does not remove what the first one reported', async () => {
    const user = userEvent.setup();
    const router = twin();
    await user.type(screen.getByLabelText('First'), 'a');
    await user.type(screen.getByLabelText('Second'), 'b');
    await user.click(screen.getByRole('button', { name: 'Close second' }));
    await user.click(screen.getByRole('link', { name: 'Other page' }));
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
  });

  it('says the name once, however many boxes have it', async () => {
    const user = userEvent.setup();
    twin();
    await user.type(screen.getByLabelText('First'), 'a');
    await user.type(screen.getByLabelText('Second'), 'b');
    await user.click(screen.getByRole('link', { name: 'Other page' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Your reason is not saved.')).toBeInTheDocument();
    expect(within(dialog).getByRole('heading')).toHaveTextContent('Leave and lose your reason?');
  });

  it('the first box alone keeps the page guarded after the second was emptied', async () => {
    const user = userEvent.setup();
    twin();
    await user.type(screen.getByLabelText('First'), 'a');
    await user.type(screen.getByLabelText('Second'), 'b');
    await user.clear(screen.getByLabelText('Second'));
    const closing = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(closing);
    expect(closing.defaultPrevented).toBe(true);
  });
});

describe('UnsavedGuard: one warning per page', () => {
  it('lets a link go at once when nothing is unsaved, and holds no tab-close warning', async () => {
    const add = vi.spyOn(window, 'addEventListener');
    const user = userEvent.setup();
    const { router } = setup();
    expect(add.mock.calls.filter(([t]) => t === 'beforeunload')).toHaveLength(0);
    await user.click(screen.getByRole('link', { name: 'Other page' }));
    expect(router.state.location.pathname).toBe('/other');
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('stops a link while a box has text, and names what would be lost in words', async () => {
    const user = userEvent.setup();
    const { router } = setup();
    await user.type(screen.getByLabelText('Box reason'), 'Because');
    await user.click(screen.getByRole('link', { name: 'Other page' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Your reason is not saved.')).toBeInTheDocument();
    expect(within(dialog).getByRole('heading')).toHaveTextContent('Leave and lose your reason?');
    expect(router.state.location.pathname).toBe('/');
  });

  it('Stay keeps the page and the text, and Leave goes where the link goes', async () => {
    const user = userEvent.setup();
    const { router } = setup();
    await user.type(screen.getByLabelText('Box reason'), 'Because');
    await user.click(screen.getByRole('link', { name: 'Other page' }));
    await user.click(await screen.findByRole('button', { name: 'Stay' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.getByLabelText('Box reason')).toHaveValue('Because');
    await user.click(screen.getByRole('link', { name: 'Other page' }));
    await user.click(await screen.findByRole('button', { name: 'Leave' }));
    expect(router.state.location.pathname).toBe('/other');
  });

  it('is only a change of page that is stopped: a change of the address on the same page goes through', async () => {
    const user = userEvent.setup();
    const { router } = setup();
    await user.type(screen.getByLabelText('Box reason'), 'Because');
    await user.click(screen.getByRole('link', { name: 'Same page' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(router.state.location.search).toBe('?tab=2');
  });

  it('after Stay the page is readable again: nothing behind the warning stays hidden from screen readers', async () => {
    const user = userEvent.setup();
    const { container } = setup();
    await user.type(screen.getByLabelText('Box reason'), 'a');
    await user.click(screen.getByRole('link', { name: 'Other page' }));
    await user.click(await screen.findByRole('button', { name: 'Stay' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(container.closest('[aria-hidden="true"], [inert]')).toBeNull();
    expect(screen.getByRole('textbox')).toBeInTheDocument();
  });

  it('with two unsaved boxes there is ONE warning, and it names both', async () => {
    const user = userEvent.setup();
    setup(['reason', 'note']);
    await user.type(screen.getByLabelText('Box reason'), 'a');
    await user.type(screen.getByLabelText('Box note'), 'b');
    await user.click(screen.getByRole('link', { name: 'Other page' }));
    const dialogs = await screen.findAllByRole('alertdialog');
    expect(dialogs).toHaveLength(1);
    expect(within(dialogs[0]!).getByText('Your reason and your note are not saved.')).toBeInTheDocument();
  });

  it('names only the boxes that hold something', async () => {
    const user = userEvent.setup();
    setup(['reason', 'note']);
    await user.type(screen.getByLabelText('Box note'), 'b');
    await user.click(screen.getByRole('link', { name: 'Other page' }));
    expect(await screen.findByText('Your note is not saved.')).toBeInTheDocument();
  });

  it('registers one blocker only: the router never says it supports one at a time, however many boxes there are', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const user = userEvent.setup();
    setup(['reason', 'note', 'comment']);
    await user.type(screen.getByLabelText('Box reason'), 'a');
    await user.type(screen.getByLabelText('Box note'), 'b');
    await user.click(screen.getByRole('link', { name: 'Other page' }));
    await screen.findByRole('alertdialog');
    expect(warn.mock.calls.map((c) => String(c[0])).filter((m) => /one blocker/i.test(m))).toHaveLength(0);
  });

  it('warns for closing the tab once, only while something is unsaved, and stops when the text is cleared', async () => {
    const user = userEvent.setup();
    setup(['reason', 'note']);
    const closing = (): { prevented: boolean } => {
      const e = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(e);
      return { prevented: e.defaultPrevented };
    };
    expect(closing().prevented).toBe(false);
    await user.type(screen.getByLabelText('Box reason'), 'a');
    await user.type(screen.getByLabelText('Box note'), 'b');
    expect(closing().prevented).toBe(true);
    await user.clear(screen.getByLabelText('Box reason'));
    await user.clear(screen.getByLabelText('Box note'));
    expect(closing().prevented).toBe(false);
  });

  it('keeps the page where it is while the warning is open', async () => {
    const user = userEvent.setup();
    const { router } = setup();
    await user.type(screen.getByLabelText('Box reason'), 'a');
    await user.click(screen.getByRole('link', { name: 'Other page' }));
    await screen.findByRole('alertdialog');
    expect(router.state.location.pathname).toBe('/');
  });

  it('the browser back button is stopped the same way', async () => {
    const user = userEvent.setup();
    const router = createMemoryRouter(
      [
        { path: '/', element: <p>Start</p> },
        { path: '/page', element: <Page /> },
      ],
      { initialEntries: ['/', '/page'], initialIndex: 1 },
    );
    render(
      <FluentProvider theme={utahHealthTheme}>
        <RouterProvider router={router} />
      </FluentProvider>,
    );
    await user.type(screen.getByLabelText('Box reason'), 'a');
    await act(async () => {
      void router.navigate(-1);
    });
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/page');
  });

  it('a box outside any guard does nothing and does not fail', () => {
    render(<Box name="x" label="Alone" />);
    expect(screen.getByLabelText('Alone')).toBeInTheDocument();
  });

  it('passes axe with the warning open', async () => {
    const user = userEvent.setup();
    const { baseElement } = setup();
    await user.type(screen.getByLabelText('Box reason'), 'a');
    await user.click(screen.getByRole('link', { name: 'Other page' }));
    await screen.findByRole('alertdialog');
    expect(await axe(baseElement)).toHaveNoViolations();
  });
});

describe('useHasUnsaved can leave named boxes out (F17: an answer that failed to save is not an open step)', () => {
  function Probe({ onAsk }: { onAsk: (ask: (except?: readonly string[]) => boolean) => void }) {
    const ask = useHasUnsaved();
    useLayoutEffect(() => onAsk(ask), [ask, onAsk]);
    return null;
  }
  const mount = (names: string[]) => {
    const result = { all: () => false, withoutAnswer: () => false };
    const router = createMemoryRouter([
      {
        path: '/',
        element: (
          <UnsavedGuard>
            {names.map((n) => (
              <Box key={n} name={n} label={`Box ${n}`} />
            ))}
            <Probe
              onAsk={(ask) => {
                result.all = () => ask();
                result.withoutAnswer = () => ask(['answer']);
              }}
            />
          </UnsavedGuard>
        ),
      },
    ]);
    render(<RouterProvider router={router} />);
    return result;
  };

  it('an unsaved answer alone counts for the leave warning but not when answers are left out', async () => {
    const user = userEvent.setup();
    const r = mount(['answer']);
    await user.type(screen.getByLabelText('Box answer'), 'x');
    expect(r.all()).toBe(true);
    expect(r.withoutAnswer()).toBe(false);
  });

  it('a typed reason still counts when answers are left out', async () => {
    const user = userEvent.setup();
    const r = mount(['answer', 'reason']);
    await user.type(screen.getByLabelText('Box reason'), 'x');
    expect(r.withoutAnswer()).toBe(true);
  });
});
