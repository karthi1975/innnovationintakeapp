// S4 (ARCH-all-screens ADR-S2): the five shapes, the bars and the state words. Props use the `DomainState` shape of the document.
import { render, screen, within } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { statusTint } from '../../theme/colors.ts';
import { surface, text } from '../../theme/semantic.ts';
import { AppDomainBars, AppDomainStates, AppStateMark, countsSentence, domainWord, type DomainStateLike, type StateName } from './index.ts';

const NOW = new Date('2026-12-23T12:00:00Z');
const STATES: StateName[] = ['signedOff', 'working', 'waiting', 'again'];

const lum = (hex: string): number => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
};
const ratio = (a: string, b: string): number => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};
const d = (over: Partial<DomainStateLike> & { domain: string }): DomainStateLike => ({ label: over.domain, state: 'waiting', since: '2026-12-20T09:00:00Z', ...over });

/** The drawing with every colour taken out: what is left is the geometry, which is all a reader without colour has. */
const geometry = (svg: Element): string => svg.outerHTML.replace(/(fill|stroke)="[^"]*"/g, '').replace(/ class="[^"]*"/g, '').replace(/ style="[^"]*"/g, '');

// The days in these words are the reader's own: the fixtures are written for a reader in UTC, so the test says so.
const was = process.env['TZ'];
beforeAll(() => {
  process.env['TZ'] = 'UTC';
});
afterAll(() => {
  if (was === undefined) delete process.env['TZ'];
  else process.env['TZ'] = was;
});

describe('AppStateMark: five shapes that differ without colour', () => {
  const marks: [string, boolean][] = [...STATES.map((s) => [s, false] as [string, boolean]), ['waiting', true]];

  it('draws a different geometry for each state, and the open-flag mark makes a fifth', () => {
    const shapes = new Set<string>();
    for (const [state, flagged] of marks) {
      const { container, unmount } = render(<AppStateMark state={state as StateName} flagged={flagged} />);
      shapes.add(geometry(container.querySelector('svg')!));
      unmount();
    }
    expect(shapes.size).toBe(5);
  });

  it('a flag is a mark on top of any state: the shape under it stays that state\'s own', () => {
    const plain = render(<AppStateMark state="working" />);
    const plainGeo = geometry(plain.container.querySelector('svg')!);
    plain.unmount();
    const flagged = render(<AppStateMark state="working" flagged />);
    expect(geometry(flagged.container.querySelector('svg')!)).toContain(plainGeo.replace('</svg>', ''));
  });

  it('is hidden from screen readers beside its word, and is a named image when given a label', () => {
    const { container, rerender } = render(<AppStateMark state="signedOff" />);
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    rerender(<AppStateMark state="signedOff" label="Signed off" />);
    expect(screen.getByRole('img', { name: 'Signed off' })).toBeInTheDocument();
  });

  it('every edge that carries meaning is at least 3:1 on a card, and the amber one is the theme\'s', () => {
    for (const edge of [text.muted, statusTint.success.border, statusTint.warning.border]) expect(ratio(edge, surface.card)).toBeGreaterThanOrEqual(3);
    const { container } = render(
      <>
        {marks.map(([s, f], i) => (
          <AppStateMark key={i} state={s as StateName} flagged={f} />
        ))}
      </>,
    );
    const used = new Set(Array.from(container.querySelectorAll('[stroke],[fill]')).flatMap((e) => [e.getAttribute('stroke'), e.getAttribute('fill')]).filter((v): v is string => !!v && v !== 'none'));
    for (const colour of used) expect([text.muted, statusTint.success.border, statusTint.warning.border, surface.card].map((c) => c.toUpperCase())).toContain(colour.toUpperCase());
  });

  it.each([...marks])('passes axe: %s flagged=%s', async (state, flagged) => {
    const { container } = render(
      <p>
        <AppStateMark state={state as StateName} flagged={flagged} /> Word
      </p>,
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('countsSentence and AppDomainBars', () => {
  it('says the counts in one sentence, in the document\'s words and order', () => {
    expect(countsSentence({ signedOff: 1, working: 1, waiting: 3, again: 0 })).toBe('5 IT domains: 1 signed off, 1 working on it, 3 waiting');
    expect(countsSentence({ signedOff: 0, working: 0, waiting: 1, again: 0 })).toBe('1 IT domain: 1 waiting');
    expect(countsSentence({ signedOff: 2, working: 0, waiting: 0, again: 1 })).toBe('3 IT domains: 2 signed off, 1 to look at');
    expect(countsSentence({ signedOff: 0, working: 0, waiting: 0, again: 0 })).toBe('');
  });

  it('is one image with that sentence, and draws nothing for no domains', () => {
    const { container, rerender } = render(<AppDomainBars counts={{ signedOff: 1, working: 1, waiting: 3, again: 0 }} />);
    expect(screen.getByRole('img', { name: '5 IT domains: 1 signed off, 1 working on it, 3 waiting' })).toBeInTheDocument();
    expect(container.querySelectorAll('svg')).toHaveLength(1);
    rerender(<AppDomainBars counts={{ signedOff: 0, working: 0, waiting: 0, again: 0 }} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('draws one part per domain, in the order signed off, to look at, working, waiting, each with its own shape', () => {
    const { container } = render(<AppDomainBars counts={{ signedOff: 1, working: 1, waiting: 1, again: 1 }} />);
    const parts = Array.from(container.querySelectorAll('[data-state]')).map((e) => e.getAttribute('data-state'));
    expect(parts).toEqual(['signedOff', 'again', 'working', 'waiting']);
    const geo = new Set(parts.map((p) => geometry(container.querySelector(`[data-state="${p}"]`)!)));
    expect(geo.size).toBe(4);
  });

  it.each([1, 5, 12])('%s domains fit in 320 px without scrolling', (n) => {
    const { container } = render(<AppDomainBars counts={{ signedOff: 0, working: 0, waiting: n, again: 0 }} />);
    const svg = container.querySelector('svg')!;
    expect(container.querySelectorAll('[data-state]')).toHaveLength(n);
    expect(Number(svg.getAttribute('width'))).toBeLessThanOrEqual(320);
  });

  it('carries no names: a requester gets counts only', () => {
    const { container } = render(<AppDomainBars counts={{ signedOff: 1, working: 0, waiting: 0, again: 0 }} />);
    expect(container.textContent).toBe('');
  });

  it('passes axe for each state alone and all together', async () => {
    for (const s of STATES) {
      const { container, unmount } = render(<AppDomainBars counts={{ signedOff: 0, working: 0, waiting: 0, again: 0, [s]: 2 }} />);
      expect(await axe(container)).toHaveNoViolations();
      unmount();
    }
    const { container } = render(<AppDomainBars counts={{ signedOff: 1, working: 1, waiting: 1, again: 1 }} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('domainWord', () => {
  it('says each state, with days for staff and without for the requester', () => {
    expect(domainWord(d({ domain: 'a', state: 'signedOff', since: '2026-12-20T00:00:00Z' }), { now: NOW })).toBe('Signed off December 20');
    expect(domainWord(d({ domain: 'a', state: 'working' }), { now: NOW })).toBe('Working on it, 3 days');
    expect(domainWord(d({ domain: 'a', state: 'waiting', since: '2026-12-22T09:00:00Z' }), { now: NOW })).toBe('Waiting, 1 day');
    expect(domainWord(d({ domain: 'a', state: 'waiting', since: '2026-12-23T08:00:00Z' }), { now: NOW })).toBe('Waiting, today');
    expect(domainWord(d({ domain: 'a', state: 'again' }), { now: NOW })).toBe('Needs another look');
    expect(domainWord(d({ domain: 'a', state: 'working' }), { now: NOW, requester: true })).toBe('Working on it');
    expect(domainWord(d({ domain: 'a', state: 'waiting' }), { now: NOW, requester: true })).toBe('Asked 3 days ago');
    expect(domainWord(d({ domain: 'a', state: 'waiting', since: '2026-12-23T08:00:00Z' }), { now: NOW, requester: true })).toBe('Asked today');
  });
  it('an open flag says so, whatever the state, and the year shows when it is not this one', () => {
    expect(domainWord(d({ domain: 'a', state: 'working', flagged: true }), { now: NOW })).toBe('Says it is not for them');
    expect(domainWord(d({ domain: 'a', state: 'signedOff', since: '2025-03-02T00:00:00Z' }), { now: NOW })).toBe('Signed off March 2, 2025');
  });
});

describe('AppDomainStates', () => {
  const rows: DomainStateLike[] = [
    d({ domain: 'security', label: 'Security', state: 'signedOff', since: '2026-12-20T00:00:00Z' }),
    d({ domain: 'legal', label: 'Legal', state: 'waiting' }),
    d({ domain: 'data', label: 'Data', state: 'waiting', assigneeName: 'Dana Cho' }),
    d({ domain: 'ai', label: 'AI', state: 'working', flagged: true }),
  ];

  it('groups names under one state word each, open ones first, each with its shape', () => {
    render(<AppDomainStates domains={rows} now={NOW} />);
    const list = screen.getByRole('group', { name: 'IT domains' });
    const terms = within(list).getAllByRole('term').map((t) => t.textContent);
    expect(terms).toEqual(['Says it is not for them', 'Waiting, 3 days', 'Signed off December 20']);
    expect(within(list).getByText('Legal, Data (Dana Cho)')).toBeInTheDocument();
    expect(list.querySelectorAll('svg')).toHaveLength(3);
  });

  it('marks the reader\'s own domain', () => {
    render(<AppDomainStates domains={rows} now={NOW} you="legal" />);
    expect(screen.getByText('Legal (you), Data (Dana Cho)')).toBeInTheDocument();
  });

  it('shows no one\'s name for a reviewer who is not given them, and no flag word without a flag', () => {
    render(<AppDomainStates domains={rows.map((r) => ({ domain: r.domain, label: r.label, state: r.state, since: r.since }))} now={NOW} />);
    expect(screen.queryByText(/Dana Cho/)).toBeNull();
    expect(screen.queryByText('Says it is not for them')).toBeNull();
    expect(screen.getByText('Working on it, 3 days')).toBeInTheDocument();
  });

  it('draws nothing for no domains and passes axe', async () => {
    const empty = render(<AppDomainStates domains={[]} now={NOW} />);
    expect(empty.container).toBeEmptyDOMElement();
    empty.unmount();
    const { container } = render(<AppDomainStates domains={rows} now={NOW} you="security" />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
