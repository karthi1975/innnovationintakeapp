/** The editor as a workspace of three panes: the outline's sections, search, links, history and "Go to it". Sizes and scrolling are checked in the browser (e2e/editor.look.spec.ts). */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { LintIssue } from '@intake/shared/lint/index';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { chooseTab, editorRegion, installFakeAdmin, nav, openEditor, railPanel, selectQuestion } from '../../test/adminHarness.tsx';

const { fake } = installFakeAdmin();
type User = ReturnType<typeof userEvent.setup>;
const closed = { groups: 'closed' } as const;
const COST = '?area=question&item=q.cost';
const head = (name: RegExp) => within(nav()).getByRole('button', { name });
const search = () => within(nav()).getByRole('searchbox', { name: 'Search the definition' });
const cost = /^What will it cost\?/;
const warning: LintIssue = {
  rule: 'unknown-fact',
  severity: 'warning',
  path: 'views.1',
  message: 'Look at this page.',
  entity: { kind: 'view', id: 'v2' },
};

/** The server's checks, with the warning above in them. */
async function checkedByServer(user: User): Promise<void> {
  fake().extraServerWarnings = [warning];
  await user.click(within(railPanel('Checks')).getByRole('button', { name: 'Check with the server' }));
  await within(railPanel('Checks')).findByRole('button', { name: /^Go to it, view/ });
}

async function reword(user: User): Promise<void> {
  const box = within(editorRegion()).getByRole('textbox', {
    name: /^Question/,
  });
  await user.clear(box);
  await user.type(box, 'What will it cost in total?');
  await user.tab();
  await screen.findByText(/^Saved /);
}

describe('The outline: sections that open and close', () => {
  it('opens only the section of the open item on a first visit, and shows every other heading', async () => {
    await openEditor(fake(), COST, closed);
    expect(head(/^Questions \(9\)/)).toHaveAttribute('aria-expanded', 'true');
    expect(head(/^Basics \(4\)/)).toHaveAttribute('aria-expanded', 'true');
    for (const n of [/^Risk \(5\)/, /^Pages \(2\)/, /^Routing rules/, /^Workflow and rubric/]) expect(head(n)).toHaveAttribute('aria-expanded', 'false');
    expect(within(nav()).getByRole('button', { name: cost })).toHaveAttribute('aria-current', 'true');
    // each heading is a button inside a heading, naming the list it controls
    const risk = head(/^Risk \(5\)/);
    expect(risk.closest('h3')).not.toBeNull();
    expect(document.getElementById(risk.getAttribute('aria-controls')!)).not.toBeVisible();
  });

  it('opens all and closes all with one control, and lets several be open', async () => {
    const user = userEvent.setup();
    await openEditor(fake(), COST, closed);
    await user.click(head(/^Risk/));
    expect(head(/^Basics/)).toHaveAttribute('aria-expanded', 'true');
    await user.click(head(/^Expand all$/));
    expect(within(nav()).queryAllByRole('button', { expanded: false })).toEqual([]);
    await user.click(head(/^Collapse all$/));
    // the names of the sections stay: that is the outline
    expect(head(/^Basics/)).toHaveAttribute('aria-expanded', 'false');
    expect(head(/^Pages/)).toHaveAttribute('aria-expanded', 'false');
    expect(within(nav()).queryByRole('button', { name: cost })).toBeNull();
  });

  it('says in words which closed section holds the open item', async () => {
    const user = userEvent.setup();
    await openEditor(fake(), COST, closed);
    await user.click(head(/^Basics/));
    expect(head(/^Basics/)).toHaveTextContent('Selected');
    expect(head(/^Risk/)).not.toHaveTextContent('Selected');
    await user.click(head(/^Questions/));
    expect(head(/^Questions/)).toHaveTextContent('Selected');
  });

  it('remembers what was open for the browser session, per request type', async () => {
    const user = userEvent.setup();
    const first = await openEditor(fake(), COST, closed);
    await user.click(head(/^Pages/));
    first.unmount();
    await openEditor(fake(), COST, closed);
    expect(head(/^Pages/)).toHaveAttribute('aria-expanded', 'true');
    expect(head(/^Risk/)).toHaveAttribute('aria-expanded', 'false');
  });

  it('works when the browser keeps nothing', async () => {
    const user = userEvent.setup();
    const spies = (['getItem', 'setItem'] as const).map((m) => {
      const real = Storage.prototype[m] as (...a: string[]) => unknown;
      return vi.spyOn(Storage.prototype, m).mockImplementation(function (this: Storage, ...a: string[]) {
        if (a[0]!.includes('outline')) throw new Error('blocked');
        return real.apply(this, a) as never;
      });
    });
    await openEditor(fake(), COST, closed);
    await user.click(head(/^Pages/));
    expect(head(/^Pages/)).toHaveAttribute('aria-expanded', 'true');
    for (const s of spies) s.mockRestore();
  });
});

describe('The outline: search', () => {
  it('looks inside closed sections, hides those without a match, counts, and puts everything back', async () => {
    const user = userEvent.setup();
    await openEditor(fake(), COST, closed);
    await user.type(search(), 'vendor');
    expect(within(nav()).getByRole('button', { name: /Is a vendor involved/ })).toBeInTheDocument();
    expect(within(nav()).queryByRole('button', { name: /^Basics/ })).toBeNull();
    expect(within(nav()).queryByRole('button', { name: /^Pages/ })).toBeNull();
    const rows = nav().querySelectorAll('li').length;
    expect(within(nav()).getByRole('status')).toHaveTextContent(new RegExp(`^${rows} results?$`));
    await user.clear(search());
    expect(head(/^Risk/)).toHaveAttribute('aria-expanded', 'false');
    expect(head(/^Basics/)).toHaveAttribute('aria-expanded', 'true');
  });

  it('gives way when an item outside the results is opened from the checks', async () => {
    const user = userEvent.setup();
    await openEditor(fake(), COST, closed);
    await user.type(search(), 'cost');
    await chooseTab(user, 'Checks');
    await checkedByServer(user);
    await user.click(
      await within(railPanel('Checks')).findByRole('button', {
        name: /^Go to it, view/,
      }),
    );
    expect(search()).toHaveValue('');
    expect(within(nav()).getByRole('button', { current: true })).toHaveTextContent('Round 2');
  });
});

describe('Links, history and "Go to it"', () => {
  it('opens the item, its closed section and the asked tab from a link', async () => {
    await openEditor(fake(), '?area=view&item=v2&tab=changes', closed);
    expect(head(/^Pages/)).toHaveAttribute('aria-expanded', 'true');
    expect(within(nav()).getByRole('button', { current: true })).toHaveTextContent('Round 2');
    expect(screen.getByRole('tab', { name: /^Changes/ })).toHaveAttribute('aria-selected', 'true');
  });

  it('goes to the item, opens its section again, puts the keyboard on its heading and stays on Checks', async () => {
    const user = userEvent.setup();
    await openEditor(fake(), COST, closed);
    await chooseTab(user, 'Checks');
    await checkedByServer(user);
    const go = () =>
      within(railPanel('Checks')).findByRole('button', {
        name: /^Go to it, view/,
      });
    await user.click(await go());
    await waitFor(() => expect(within(editorRegion()).getByRole('heading', { name: 'Round 2' })).toHaveFocus());
    expect(head(/^Pages/)).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('tab', { name: /^Checks/ })).toHaveAttribute('aria-selected', 'true');
    // the same warning again, after its section was closed by hand
    await user.click(head(/^Pages/));
    await user.click(await go());
    expect(head(/^Pages/)).toHaveAttribute('aria-expanded', 'true');
  });

  it('Back and Forward go through the items, and open their sections', async () => {
    const user = userEvent.setup();
    const app = await openEditor(fake(), COST, closed);
    await user.click(head(/^Risk/));
    await user.click(within(nav()).getByRole('button', { name: /^Is a vendor involved/ }));
    await user.click(head(/^Basics/));
    await chooseTab(user, 'Changes');
    await act(async () => void (await app.router.navigate(-1)));
    expect(within(nav()).getByRole('button', { name: cost })).toHaveAttribute('aria-current', 'true');
    await act(async () => void (await app.router.navigate(1)));
    expect(within(nav()).getByRole('button', { name: /^Is a vendor involved/ })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('tab', { name: /^Changes/ })).toHaveAttribute('aria-selected', 'true');
  });

  it('saves words still being typed when the browser goes Back', async () => {
    const user = userEvent.setup();
    const app = await openEditor(fake(), '?area=view&item=v1', closed);
    await selectQuestion(user, 'What will it cost?');
    await user.type(within(editorRegion()).getByRole('textbox', { name: /Why we ask/ }), 'Budget');
    expect(fake().edits()).toHaveLength(0);
    // the browser tells the page first, then the page moves
    await act(async () => {
      fireEvent.popState(window);
      await app.router.navigate(-1);
    });
    await waitFor(() => expect(fake().edits()).toHaveLength(1));
    expect(fake().edits()[0]!.edit).toMatchObject({
      op: 'update',
      id: 'q.cost',
      set: { help: 'Budget' },
    });
  });

  it('keeps a new question half written when another item is looked at', async () => {
    const user = userEvent.setup();
    await openEditor(fake(), COST, closed);
    await user.click(head(/^Add a question$/));
    await user.type(within(editorRegion()).getByRole('textbox', { name: /^Question/ }), 'Who pays?');
    await user.click(within(nav()).getByRole('button', { name: cost }));
    await user.click(head(/^Add a question$/));
    expect(within(editorRegion()).getByRole('textbox', { name: /^Question/ })).toHaveValue('Who pays?');
  });
});

describe('Publish and Version history open in the middle pane', () => {
  it('gives way to an item chosen in the outline, and keeps the note', async () => {
    const user = userEvent.setup();
    await openEditor(fake(), COST, closed);
    await reword(user);
    await user.click(screen.getByRole('button', { name: 'Publish…' }));
    const step = await screen.findByRole('region', {
      name: 'Publish Innovation version 2',
    });
    expect(within(editorRegion()).queryByRole('textbox', { name: /^Short name/ })).toBeNull();
    await user.type(within(step).getByRole('textbox', { name: /Notes/ }), 'Clearer');
    await user.click(
      within(nav()).getByRole('button', {
        name: /^What will it cost in total/,
      }),
    );
    expect(screen.queryByRole('region', { name: 'Publish Innovation version 2' })).toBeNull();
    expect(within(editorRegion()).getByRole('textbox', { name: /^Short name/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Publish…' }));
    const again = await screen.findByRole('region', {
      name: 'Publish Innovation version 2',
    });
    expect(within(again).getByRole('textbox', { name: /Notes/ })).toHaveValue('Clearer');
    expect(
      within(again).getByRole('heading', {
        name: 'Publish Innovation version 2',
      }),
    ).toHaveFocus();
  });

  it('comes back when the publish it was left with was refused', async () => {
    const user = userEvent.setup();
    await openEditor(fake(), COST, closed);
    await reword(user);
    await user.click(screen.getByRole('button', { name: 'Publish…' }));
    const step = await screen.findByRole('region', {
      name: 'Publish Innovation version 2',
    });
    fake().publishLost = 'before';
    fireEvent.click(
      within(step).getByRole('button', {
        name: 'Publish Innovation version 2',
      }),
    );
    fireEvent.click(
      within(nav()).getByRole('button', {
        name: /^What will it cost in total/,
      }),
    );
    expect(await screen.findByText('We could not tell whether it was published.')).toBeVisible();
  });

  it('puts the keyboard on the heading of the versions, and back on the button', async () => {
    const user = userEvent.setup();
    await openEditor(fake(), COST, closed);
    const button = screen.getByRole('button', { name: 'Version history' });
    await user.click(button);
    expect(await screen.findByRole('heading', { name: 'Versions' })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(button).toHaveFocus();
  });
});

describe('A window with room for two panes', () => {
  const original = window.matchMedia;
  afterEach(() => {
    window.matchMedia = original;
  });
  it('opens the third with a button that says how many errors and warnings there are, and goes back', async () => {
    const user = userEvent.setup();
    window.matchMedia = ((query: string) => ({
      matches: query.includes('min-width: 900px') && query.includes('max-width'),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })) as unknown as typeof window.matchMedia;
    await openEditor(fake(), `${COST}&tab=checks`, closed);
    expect(screen.queryByRole('tab', { name: /^Checks/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Preview and checks: 0 errors, 0 warnings' }));
    expect(screen.getByRole('tab', { name: /^Checks/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('textbox', { name: /^Short name/ })).toBeNull();
    await checkedByServer(user);
    await user.click(within(railPanel('Checks')).getByRole('button', { name: /^Go to it, view/ }));
    await waitFor(() => expect(within(editorRegion()).getByRole('heading', { name: 'Round 2' })).toHaveFocus());
    expect(screen.queryByRole('tab', { name: /^Checks/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Preview and checks: 0 errors, 1 warning' }));
    await user.click(screen.getByRole('button', { name: 'Back to the editor' }));
    expect(within(editorRegion()).getByRole('heading', { name: 'Round 2' })).toBeInTheDocument();
  });
});
