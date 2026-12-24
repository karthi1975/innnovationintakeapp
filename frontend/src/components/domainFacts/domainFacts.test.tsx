// S11 (ARCH-all-screens, "New shared parts", ADR-S3): the box behind an IT domain's name. It says why, who has it, and what it said, from the record.
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { rulesFor } from '../../test/cssOf.ts';
import { AppDomainName, type AppDomainNameProps, type DomainReasonRef, type RequesterDomainFacts, type StaffDomainFacts } from './index.ts';

const NOW = new Date('2026-12-23T12:00:00Z');
const noContrast = { rules: { 'color-contrast': { enabled: false } } };

const rule: StaffDomainFacts = {
  audience: 'staff',
  label: 'Security',
  why: {
    by: 'rule',
    answers: [
      { questionId: 'hosted', label: 'Hosted by the University', answer: 'No' },
      { questionId: 'phi', label: 'Includes patient data', answer: 'Yes' },
    ],
  },
  state: { domain: 'security', label: 'Security', state: 'waiting', since: '2026-12-20T09:00:00Z' },
};
const signed: StaffDomainFacts = {
  ...rule,
  state: { domain: 'security', label: 'Security', state: 'signedOff', since: '2026-12-22T09:00:00Z', assigneeName: 'Mo Tanaka' },
  signOff: { by: 'Mo Tanaka', comment: 'Fine with the vendor review.', said: [{ question: 'Is a vendor review done?', answer: 'Yes' }] },
};
const mine: RequesterDomainFacts = {
  audience: 'requester',
  label: 'Security',
  why: { by: 'rule', answers: [{ questionId: 'hosted', label: 'Hosted by the University', answer: 'No' }] },
  state: { domain: 'security', label: 'Security', state: 'working', since: '2026-12-20T09:00:00Z' },
};

const name = () => screen.getByRole('button', { name: /^Security/ });
const open = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(name());
  return screen.findByRole('dialog');
};

describe('AppDomainName: opens by press and by keyboard, and gives the cursor back', () => {
  it('shows the name as a button that names a dialog, and the dialog is closed at first', () => {
    render(<AppDomainName facts={rule} now={NOW} />);
    expect(name()).toHaveAttribute('aria-haspopup', 'dialog');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('opens on a press, with the rule written as "Question: answer"', async () => {
    const user = userEvent.setup();
    render(<AppDomainName facts={rule} now={NOW} />);
    const box = await open(user);
    expect(within(box).getByText(/Asked because of/)).toBeInTheDocument();
    expect(box).toHaveTextContent('Hosted by the University: No');
    expect(box).toHaveTextContent('Includes patient data: Yes');
  });

  it('opens on Enter and on Space', async () => {
    const user = userEvent.setup();
    render(<AppDomainName facts={rule} now={NOW} />);
    name().focus();
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    name().focus();
    await user.keyboard(' ');
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('closes on Escape and puts the cursor back on the name', async () => {
    const user = userEvent.setup();
    render(<AppDomainName facts={rule} now={NOW} />);
    await open(user);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(name()).toHaveFocus();
  });

  it('closes with its own Close button and puts the cursor back on the name', async () => {
    const user = userEvent.setup();
    render(<AppDomainName facts={rule} now={NOW} />);
    const box = await open(user);
    await user.click(within(box).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(name()).toHaveFocus());
  });

  it('puts the cursor in the box when it opens, so a keyboard reader starts at the title', async () => {
    const user = userEvent.setup();
    render(<AppDomainName facts={rule} now={NOW} />);
    const box = await open(user);
    expect(box.contains(document.activeElement)).toBe(true);
  });

  it('starts the accessible name with the words that are drawn', () => {
    render(<AppDomainName facts={rule} now={NOW} />);
    const n = name();
    expect(n.getAttribute('aria-label')?.startsWith(n.textContent ?? '?')).toBe(true);
  });

  it('names the box by its title', async () => {
    const user = userEvent.setup();
    render(<AppDomainName facts={rule} now={NOW} />);
    const box = await open(user);
    expect(box).toHaveAccessibleName('Security');
  });
});

describe('AppDomainFacts: why, who has it, what it said', () => {
  it('lets a press on a reason go to the page, and closes the box', async () => {
    const user = userEvent.setup();
    const seen: DomainReasonRef[] = [];
    render(<AppDomainName facts={rule} now={NOW} onReason={(r) => seen.push(r)} />);
    const box = await open(user);
    await user.click(within(box).getByRole('button', { name: 'Hosted by the University: No' }));
    expect(seen).toEqual([{ kind: 'answer', questionId: 'hosted' }]);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('draws a reason as plain words when the page gave no callback', async () => {
    const user = userEvent.setup();
    render(<AppDomainName facts={rule} now={NOW} />);
    const box = await open(user);
    expect(within(box).queryByRole('button', { name: /Hosted/ })).toBeNull();
  });

  it('says honestly when a rule names no answer, with no invented words', async () => {
    const user = userEvent.setup();
    render(<AppDomainName facts={{ ...rule, why: { by: 'rule', answers: [] } }} now={NOW} />);
    const box = await open(user);
    expect(box).toHaveTextContent('The record does not say why it was asked.');
    expect(box.textContent).not.toMatch(/late|probably|likely|because of the/i);
  });

  it('says the same when nothing is known about why', async () => {
    const user = userEvent.setup();
    render(<AppDomainName facts={{ ...rule, why: undefined }} now={NOW} />);
    expect(await open(user)).toHaveTextContent('The record does not say why it was asked.');
  });

  it('says how many other domains are involved when the rule counts them', async () => {
    const user = userEvent.setup();
    const why = {
      by: 'rule' as const,
      answers: [],
      byCount: {
        domains: [
          { domain: 'a', label: 'Legal' },
          { domain: 'b', label: 'Privacy' },
        ],
      },
    };
    render(<AppDomainName facts={{ ...rule, why }} now={NOW} />);
    expect(await open(user)).toHaveTextContent('2 other IT domains are involved: Legal, Privacy.');
  });

  it("shows a person's stored reason with who and when", async () => {
    const user = userEvent.setup();
    const why = {
      by: 'person' as const,
      person: 'Bea Lin',
      at: '2026-12-21T10:00:00Z',
      reason: 'It stores health data.',
    };
    render(<AppDomainName facts={{ ...rule, why }} now={NOW} />);
    const box = await open(user);
    expect(box).toHaveTextContent('Added by Bea Lin, December 21');
    expect(box).toHaveTextContent('It stores health data.');
  });

  it("shows the AI quote as the requester's words and the AI reading only inside the AI draft", async () => {
    const user = userEvent.setup();
    const why = {
      by: 'ai' as const,
      quote: 'we keep patient records',
      reading: 'Patient records point to Security.',
    };
    render(<AppDomainName facts={{ ...rule, why }} now={NOW} onReason={() => {}} />);
    const box = await open(user);
    expect(box).toHaveTextContent('Added automatically by AI. The request says');
    expect(within(box).getByRole('button', { name: '\u201Cwe keep patient records\u201D' })).toBeInTheDocument();
    const draft = within(box).getByRole('group', {
      name: /AI draft for: Security/,
    });
    expect(draft).toHaveTextContent('AI draft, not checked');
    expect(draft).toHaveTextContent('Patient records point to Security.');
    // every word the AI wrote is in the draft, and nowhere else
    expect(box.textContent?.split('Patient records point to Security.').length).toBe(2);
    expect(box.querySelector('[data-ai-state] ')?.textContent).toContain('Patient records point to Security.');
  });

  it('says who has it, and when nobody does', async () => {
    const user = userEvent.setup();
    const { unmount } = render(
      <AppDomainName
        facts={{
          ...rule,
          state: { ...rule.state, state: 'working', assigneeName: 'Mo Tanaka' },
        }}
        now={NOW}
      />,
    );
    expect(await open(user)).toHaveTextContent('Mo Tanaka has it.');
    unmount();
    render(<AppDomainName facts={rule} now={NOW} />);
    expect(await open(user)).toHaveTextContent('Nobody has taken it yet.');
  });

  it('says a flag in its own words', async () => {
    const user = userEvent.setup();
    render(
      <AppDomainName
        facts={{
          ...rule,
          state: { ...rule.state, flagged: true },
          flaggedBy: 'Mo Tanaka',
        }}
        now={NOW}
      />,
    );
    const box = await open(user);
    expect(box).toHaveTextContent('Mo Tanaka says it is not for them.');
  });

  it('shows the state in words, with its shape hidden from screen readers', async () => {
    const user = userEvent.setup();
    render(<AppDomainName facts={rule} now={NOW} />);
    const box = await open(user);
    expect(box).toHaveTextContent('Waiting, 3 days');
    expect(box.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('shows who signed off, when, what it said, and its answers', async () => {
    const user = userEvent.setup();
    render(<AppDomainName facts={signed} now={NOW} />);
    const box = await open(user);
    expect(box).toHaveTextContent('Signed off by Mo Tanaka, December 22');
    expect(box).toHaveTextContent('Fine with the vendor review.');
    expect(box).toHaveTextContent('Is a vendor review done?');
  });
});

describe('before the request is sent', () => {
  it('says "Not sent yet", with no days and nobody to hold it', async () => {
    const user = userEvent.setup();
    render(<AppDomainName facts={{ ...rule, notSent: true }} now={NOW} />);
    const box = await open(user);
    expect(box).toHaveTextContent('Not sent yet');
    expect(box.textContent).not.toMatch(/days|has it|Nobody/);
  });
});

describe('the name is calm', () => {
  it('is dark and regular, with a quiet underline: no teal, no bold', () => {
    render(<AppDomainName facts={rule} now={NOW} />);
    const css = rulesFor(name()).map((r) => r.css).join(';');
    expect(css).not.toMatch(/font-weight:\s*var\(--fontWeightSemibold\)|font-weight:\s*600/);
    expect(css).not.toContain('rgb(31, 74, 80)');
    expect(css).toMatch(/text-decoration-line:\s*underline/);
  });
});

describe('three small things', () => {
  it('tells a requester "where it stands", never "who has it"', () => {
    render(<AppDomainName facts={mine} now={NOW} />);
    expect(name()).toHaveAccessibleName('Security: why, and where it stands');
  });

  it('keeps two answers with the same question words apart', async () => {
    const user = userEvent.setup();
    const said = [{ question: 'Is it done?', answer: 'Yes' }, { question: 'Is it done?', answer: 'No' }];
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<AppDomainName facts={{ ...signed, signOff: { by: 'Mo Tanaka', said } }} now={NOW} />);
    await open(user);
    expect(errors.mock.calls.filter((c) => String(c[0]).includes('same key'))).toEqual([]);
    errors.mockRestore();
  });

  it('puts the request\'s words in quotation marks the same way, pressed or not', async () => {
    const user = userEvent.setup();
    const why = { by: 'ai' as const, quote: 'we keep patient records' };
    const { unmount } = render(<AppDomainName facts={{ ...rule, why }} now={NOW} />);
    expect(await open(user)).toHaveTextContent('\u201Cwe keep patient records\u201D');
    unmount();
    render(<AppDomainName facts={{ ...rule, why }} now={NOW} onReason={() => {}} />);
    const box = await open(user);
    expect(within(box).getByRole('button', { name: '\u201Cwe keep patient records\u201D' })).toBeInTheDocument();
  });
});

describe("the requester's version", () => {
  it('says "you answered", and leaves out who, how long, and any flag', async () => {
    const user = userEvent.setup();
    render(<AppDomainName facts={mine} now={NOW} />);
    const box = await open(user);
    expect(box).toHaveTextContent('Asked because you answered');
    expect(box).toHaveTextContent('Hosted by the University: No');
    expect(box).toHaveTextContent('Working on it');
    expect(box.textContent).not.toMatch(/has it|days|not for them|Nobody/);
  });

  it('shows the AI quote with no AI reading at all', async () => {
    const user = userEvent.setup();
    render(<AppDomainName facts={{ ...mine, why: { by: 'ai', quote: 'we keep patient records' } }} now={NOW} />);
    const box = await open(user);
    expect(box).toHaveTextContent('Added automatically by AI. Your request says');
    expect(box.querySelector('[data-ai-state]')).toBeNull();
  });

  it('cannot be given staff data (type test)', () => {
    expectTypeOf<AppDomainNameProps['facts']>().extract<{ audience: 'requester' }>().toEqualTypeOf<RequesterDomainFacts>();
    // @ts-expect-error a staff state carries who has it, which a requester never receives
    const a: RequesterDomainFacts['state'] = rule.state;
    // @ts-expect-error a staff reason carries the AI's reading
    const b: RequesterDomainFacts['why'] = { by: 'ai', quote: 'x', reading: 'y' };
    // @ts-expect-error the sign-off comment is staff only
    const c: RequesterDomainFacts = { ...mine, signOff: { comment: 'x' } };
    expect([a, b, c]).toHaveLength(3);
  });
});

describe('looks', () => {
  it('has no axe faults, closed and open', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <main>
        <AppDomainName facts={rule} now={NOW} onReason={() => {}} />
      </main>,
    );
    expect(await axe(container, noContrast)).toHaveNoViolations();
    const box = await open(user);
    expect(await axe(box.parentElement ?? box, noContrast)).toHaveNoViolations();
  });
});
