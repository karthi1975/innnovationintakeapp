import type { SponsorListDto, SponsorOptionDto } from '@intake/shared/api/sponsors';
import type { AnswerValue, PersonAnswer, Question } from '@intake/shared/definitions/types';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { formatAnswer } from './registry.ts';
import { AppSponsorField, formatSponsor } from './AppSponsorField.tsx';
import { SponsorProvider, type SponsorValue } from './SponsorContext.tsx';

const NO_COLOUR = { rules: { 'color-contrast': { enabled: false } } };

const question = { id: 'q.sample', sectionId: 's1', label: 'Who is the executive sponsor?', help: 'Help text.', type: 'approvedSponsor', groups: [1] } as Question;

const A: SponsorOptionDto = { id: 'sp-1', name: 'Ada Example', email: 'ada@example.org', department: 'Surgery', title: 'Chief of Surgery' };
const B: SponsorOptionDto = { id: 'sp-2', name: 'Ben Sample', email: 'ben@example.org', department: 'Pharmacy', title: 'Director' };
const C: SponsorOptionDto = { id: 'sp-3', name: 'Cy Testcase', email: 'cy@example.org', department: 'Surgery', title: 'Nurse Manager' };

const CONTACT = { name: 'Intake Team', email: 'intake@example.org' };
const list = (items: SponsorOptionDto[], contact: SponsorListDto['contact'] = CONTACT): SponsorListDto => ({ items, contact });

const snapshot = (s: SponsorOptionDto): PersonAnswer => ({ sponsorId: s.id, displayName: s.name, mail: s.email, title: s.title, department: s.department });

function Harness({ initial, error, onChange }: { initial?: AnswerValue; error?: string; onChange?: (v: AnswerValue | undefined) => void }) {
  const [value, setValue] = useState<AnswerValue | undefined>(initial);
  return (
    <AppSponsorField
      question={question}
      value={value}
      required
      phiWarning={false}
      error={error}
      onChange={(v) => {
        setValue(v);
        onChange?.(v);
      }}
    />
  );
}

function setup(source: SponsorValue['source'], harness: Parameters<typeof Harness>[0] = {}, directoryForTesting = false) {
  return renderWithProviders(
    <SponsorProvider value={{ source, directoryForTesting }}>
      <Harness {...harness} />
    </SponsorProvider>,
  );
}
const fake = (dto: SponsorListDto) => ({ list: vi.fn(() => Promise.resolve(dto)) });
const combo = () => screen.findByRole('combobox');
const status = () => screen.getByRole('status');

const CONTACT_SET =
  'Only sponsors on the approved list can be chosen. To have your sponsor added, contact Intake Team at intake@example.org. You cannot send this request until your sponsor is on the list. Your answers are saved, so you can come back and finish later.';
const CONTACT_NULL =
  'Only sponsors on the approved list can be chosen. To have your sponsor added, contact the intake team. You cannot send this request until your sponsor is on the list. Your answers are saved, so you can come back and finish later.';
const textOf = (el: HTMLElement): string => (el.textContent ?? '').replace(/\s+/g, ' ').trim();

describe('AppSponsorField states (ARCH-approved-sponsors 3.7)', () => {
  it('says it is loading, then shows the empty state with its hint, the button and a closed disclosure', async () => {
    let resolve: (d: SponsorListDto) => void = () => {};
    setup({ list: () => new Promise<SponsorListDto>((r) => (resolve = r)) });
    expect(await screen.findByText('Loading the approved sponsors…')).toBeInTheDocument();
    resolve(list([A, B]));
    const box = await combo();
    const hint = 'Type a name, title or department, or open the list. Only approved sponsors are listed.';
    expect(screen.getByText(hint)).toBeInTheDocument();
    expect(box.getAttribute('aria-describedby')).toContain(screen.getByText(hint).id);
    expect(screen.getByRole('button', { name: 'Show all approved sponsors' })).toBeInTheDocument();
    const disclosure = screen.getByText('My sponsor is not on the list').closest('details');
    expect(disclosure).not.toBeNull();
    expect(disclosure?.open).toBe(false);
  });

  it('lists all sponsors in order with a count, two lines per option and a full accessible name', async () => {
    const user = userEvent.setup();
    setup(fake(list([A, B, C])));
    await combo();
    await user.click(screen.getByRole('button', { name: 'Show all approved sponsors' }));
    const options = await screen.findAllByRole('option');
    expect(options.map((o) => o.getAttribute('aria-label'))).toEqual([
      'Ada Example, Chief of Surgery, Surgery, ada@example.org',
      'Ben Sample, Director, Pharmacy, ben@example.org',
      'Cy Testcase, Nurse Manager, Surgery, cy@example.org',
    ]);
    expect(textOf(options[0]!)).toBe('Ada ExampleChief of Surgery, Surgery · ada@example.org');
    expect(status()).toHaveTextContent('3 approved sponsors. Type to narrow the list.');
    expect(screen.getByRole('combobox')).toHaveFocus();
  });

  it('says "1 approved sponsor." for a one-item list', async () => {
    const user = userEvent.setup();
    setup(fake(list([A])));
    await combo();
    await user.click(screen.getByRole('button', { name: 'Show all approved sponsors' }));
    expect(await screen.findByText('1 approved sponsor.')).toBeInTheDocument();
  });

  it('filters on name, title, department and email, with no minimum length', async () => {
    const user = userEvent.setup();
    setup(fake(list([A, B, C])));
    const box = await combo();
    await user.type(box, 'p');
    expect(screen.getAllByRole('option')).toHaveLength(3); // one letter is enough to filter
    await user.clear(box);
    await user.type(box, 'pharm');
    expect(screen.getAllByRole('option').map((o) => o.getAttribute('aria-label')?.split(',')[0])).toEqual(['Ben Sample']);
    expect(status()).toHaveTextContent('1 sponsor matches.');
    await user.clear(box);
    await user.type(box, 'SURGERY');
    expect(screen.getAllByRole('option')).toHaveLength(2);
    expect(status()).toHaveTextContent('2 sponsors match.');
    await user.clear(box);
    await user.type(box, 'ben@example');
    expect(screen.getAllByRole('option')).toHaveLength(1);
    await user.clear(box);
    await user.type(box, 'nurse');
    expect(screen.getAllByRole('option')).toHaveLength(1);
  });

  it('chooses with a click and stores the snapshot, then shows the chip with Remove and Change', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    setup(fake(list([A, B])), { onChange });
    await combo();
    await user.click(screen.getByRole('button', { name: 'Show all approved sponsors' }));
    await user.click(await screen.findByRole('option', { name: /Ben Sample/ }));
    expect(onChange).toHaveBeenCalledWith(snapshot(B));
    expect(screen.getByText('Ben Sample · Director, Pharmacy · ben@example.org')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove Ben Sample' })).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Change' }));
    expect(onChange).toHaveBeenLastCalledWith(undefined);
    expect(await combo()).toHaveFocus();
  });

  it('removes the choice with the icon button', async () => {
    const user = userEvent.setup();
    setup(fake(list([A])), { initial: snapshot(A) });
    await user.click(await screen.findByRole('button', { name: 'Remove Ada Example' }));
    expect(await combo()).toBeInTheDocument();
  });

  it('shows no match with the text, and the contact message open', async () => {
    const user = userEvent.setup();
    setup(fake(list([A, B])));
    await user.type(await combo(), 'zzz');
    expect(status()).toHaveTextContent('No approved sponsor matches “zzz”. Check the spelling, or try their title or department.');
    const disclosure = screen.getByText('My sponsor is not on the list').closest('details')!;
    expect(disclosure.open).toBe(true);
    expect(textOf(within(disclosure).getByText(/Only sponsors on the approved list/))).toBe(CONTACT_SET);
    expect(within(disclosure).getByRole('link', { name: 'intake@example.org' })).toHaveAttribute('href', 'mailto:intake@example.org');
  });

  it('says the contact message with no name or email when the contact is not set', async () => {
    const user = userEvent.setup();
    setup(fake(list([A], null)));
    await combo();
    await user.click(screen.getByText('My sponsor is not on the list'));
    expect(screen.getByText(CONTACT_NULL)).toBeInTheDocument();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('says there are no approved sponsors yet, with the contact message open', async () => {
    setup(fake(list([])));
    expect(await screen.findByText('There are no approved sponsors yet.')).toBeInTheDocument();
    expect(screen.getByText('My sponsor is not on the list').closest('details')!.open).toBe(true);
    expect(screen.getByText(/Only sponsors on the approved list/)).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('says the list could not be loaded, offers Try again, and loads on the retry', async () => {
    const user = userEvent.setup();
    const src = { list: vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValue(list([A])) };
    setup(src);
    expect(await screen.findByText('The sponsor list could not be loaded.')).toBeInTheDocument();
    expect(screen.getByText('Your answers are saved. You can come back and choose a sponsor later.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await combo()).toBeInTheDocument();
    expect(src.list).toHaveBeenCalledTimes(2);
  });

  it('marks a chosen sponsor that is no longer on the list, in words, and shows the inline error', async () => {
    const gone: PersonAnswer = { sponsorId: 'sp-9', displayName: 'Dee Gone', mail: 'dee@example.org', title: 'Chair', department: 'Radiology' };
    const msg = 'Dee Gone is no longer an approved sponsor. Choose another sponsor from the list.';
    setup(fake(list([A])), { initial: gone, error: msg });
    expect(await screen.findByText('No longer an approved sponsor')).toBeInTheDocument();
    expect(screen.getByText('Dee Gone · Chair, Radiology · dee@example.org')).toBeInTheDocument();
    expect(screen.getAllByText(msg).length).toBeGreaterThan(0);
  });

  it('does not mark a chosen sponsor that is still on the list', async () => {
    setup(fake(list([A])), { initial: snapshot(A) });
    await screen.findByText(/Ada Example/);
    await waitFor(() => expect(screen.queryByText('No longer an approved sponsor')).toBeNull());
  });

  it('keeps an old typed answer as a chip with "(Not checked against the directory)" and its inline error', async () => {
    const typed: PersonAnswer = { displayName: 'Sam Typed', mail: 'sam@example.org', manual: true };
    const msg = '“Sam Typed” is not on the approved list. Choose your sponsor from the list.';
    setup(fake(list([A])), { initial: typed, error: msg });
    expect(await screen.findByText(/Sam Typed · sam@example\.org/)).toBeInTheDocument();
    expect(screen.getByText(/Not checked against the directory/)).toBeInTheDocument();
    expect(screen.getAllByText(msg).length).toBeGreaterThan(0);
  });

  it('shows the mock note and the person field in mock directory mode, and never loads the list', async () => {
    const src = fake(list([A]));
    setup(src, {}, true);
    expect(await screen.findByText('Directory search (mock testing only). Turn it off in Test controls to use the approved list.')).toBeInTheDocument();
    expect(screen.getByText('Start typing a name or email. We search the University directory.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Show all approved sponsors' })).toBeNull();
    expect(src.list).not.toHaveBeenCalled();
  });
});

describe('AppSponsorField keyboard (ARCH-approved-sponsors 3.8)', () => {
  it('has the combobox roles and moves the highlight without moving focus', async () => {
    const user = userEvent.setup();
    setup(fake(list([A, B, C])));
    const box = await combo();
    expect(box).toHaveAttribute('aria-autocomplete', 'list');
    expect(box).toHaveAttribute('aria-expanded', 'false');
    box.focus();
    await user.keyboard('{ArrowDown}');
    expect(box).toHaveAttribute('aria-expanded', 'true');
    expect(box.getAttribute('aria-controls')).toBe(screen.getByRole('listbox').id);
    const opts = screen.getAllByRole('option');
    expect(box.getAttribute('aria-activedescendant')).toBe(opts[0]!.id);
    await user.keyboard('{ArrowDown}');
    expect(box.getAttribute('aria-activedescendant')).toBe(opts[1]!.id);
    await user.keyboard('{ArrowUp}{ArrowUp}');
    expect(box.getAttribute('aria-activedescendant')).toBe(opts[2]!.id); // wraps up
    await user.keyboard('{ArrowDown}');
    expect(box.getAttribute('aria-activedescendant')).toBe(opts[0]!.id); // wraps down
    expect(box).toHaveFocus();
  });

  it('opens with Alt+Down without moving, and Enter chooses the highlighted option', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    setup(fake(list([A, B])), { onChange });
    const box = await combo();
    box.focus();
    await user.keyboard('{Alt>}{ArrowDown}{/Alt}');
    expect(box).toHaveAttribute('aria-expanded', 'true');
    expect(box.getAttribute('aria-activedescendant')).toBeNull();
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}');
    expect(onChange).toHaveBeenCalledWith(snapshot(B));
  });

  it('puts focus on Change after choosing by keyboard (WCAG 2.4.3), and in the box after Change and after Remove', async () => {
    const user = userEvent.setup();
    setup(fake(list([A, B])));
    const box = await combo();
    box.focus();
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}');
    const change = screen.getByRole('button', { name: 'Change' });
    expect(document.activeElement).toBe(change);
    await user.keyboard('{Enter}');
    expect(document.activeElement).toBe(await combo());
    await user.keyboard('{ArrowDown}{Enter}');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Change' }));
    await user.click(screen.getByRole('button', { name: 'Remove Ada Example' }));
    expect(document.activeElement).toBe(await combo());
  });

  it('puts focus on Change after choosing with the mouse, and never moves focus while typing', async () => {
    const user = userEvent.setup();
    setup(fake(list([A, B])));
    const box = await combo();
    await user.type(box, 'be');
    expect(document.activeElement).toBe(box);
    await user.click(screen.getByRole('option', { name: /Ben Sample/ }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Change' }));
  });

  it('closes on Escape, clears the text on a second Escape, and Tab leaves without choosing', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    setup(fake(list([A, B])), { onChange });
    const box = await combo();
    await user.type(box, 'ben');
    expect(box).toHaveAttribute('aria-expanded', 'true');
    await user.keyboard('{Escape}');
    expect(box).toHaveAttribute('aria-expanded', 'false');
    expect(box).toHaveValue('ben');
    await user.keyboard('{Escape}');
    expect(box).toHaveValue('');
    await user.type(box, 'ben');
    await user.keyboard('{ArrowDown}{Tab}');
    expect(onChange).not.toHaveBeenCalled();
    expect(box).not.toHaveFocus();
  });
});

describe('AppSponsorField accessibility (axe)', () => {
  it('has no violations in the empty, open, no-match, empty-list, failed, chosen and mock states', async () => {
    const user = userEvent.setup();
    const empty = setup(fake(list([A, B])));
    await combo();
    expect(await axe(empty.container, NO_COLOUR)).toHaveNoViolations();
    await user.click(screen.getByRole('button', { name: 'Show all approved sponsors' }));
    await screen.findAllByRole('option');
    expect(await axe(empty.container, NO_COLOUR)).toHaveNoViolations();
    await user.type(screen.getByRole('combobox'), 'zzz');
    expect(await axe(empty.container, NO_COLOUR)).toHaveNoViolations();
    empty.unmount();

    const none = setup(fake(list([])));
    await screen.findByText('There are no approved sponsors yet.');
    expect(await axe(none.container, NO_COLOUR)).toHaveNoViolations();
    none.unmount();

    const failed = setup({ list: () => Promise.reject(new Error('down')) });
    await screen.findByText('The sponsor list could not be loaded.');
    expect(await axe(failed.container, NO_COLOUR)).toHaveNoViolations();
    failed.unmount();

    const chosen = setup(fake(list([A])), { initial: { ...snapshot(B) }, error: 'Ben Sample is no longer an approved sponsor. Choose another sponsor from the list.' });
    await screen.findByText('No longer an approved sponsor');
    expect(await axe(chosen.container, NO_COLOUR)).toHaveNoViolations();
    chosen.unmount();

    const mock = setup(fake(list([A])), {}, true);
    await screen.findByText(/Directory search \(mock testing only\)/);
    expect(await axe(mock.container, NO_COLOUR)).toHaveNoViolations();
  });
});

describe('formatSponsor', () => {
  it('reads "Name · email" for a sponsor with an id', () => {
    expect(formatSponsor(question, snapshot(A))).toBe('Ada Example · ada@example.org');
    expect(formatAnswer(question, snapshot(A))).toBe('Ada Example · ada@example.org');
  });
  it('reads an old typed answer as the person field does', () => {
    expect(formatSponsor(question, { displayName: 'Sam Typed', mail: 'sam@example.org', manual: true })).toBe('Sam Typed · sam@example.org (Not checked against the directory)');
    expect(formatSponsor(question, { displayName: 'Dir Person', mail: 'd@example.org', oid: 'o1' })).toBe('Dir Person · d@example.org');
  });
  it('reads a name with no email as just the name', () => {
    expect(formatSponsor(question, { sponsorId: 'sp-1', displayName: 'Ada Example' })).toBe('Ada Example');
  });
  it('reads nothing for a value that is not a person', () => {
    expect(formatSponsor(question, 'x')).toBe('');
  });
});

describe('names with letters a person may not have on their keyboard (QA-known-problems 11)', () => {
  it.each(['Lukasz', 'Luk', 'wojcik'])('"%s" finds Łukasz Wójcik', async (typed) => {
    const user = userEvent.setup();
    setup(fake(list([A, B, { id: 'sp-9', name: 'Łukasz Wójcik', email: 'lw@example.org', department: 'Patient Services', title: 'Director' }])));
    await user.type(await combo(), typed);
    expect(screen.getAllByRole('option')).toHaveLength(1);
    expect(screen.getByRole('option', { name: /^Łukasz Wójcik/ })).toBeInTheDocument();
  });
});
