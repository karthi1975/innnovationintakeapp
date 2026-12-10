import { act, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { useCursorPages } from '../../hooks/useCursorPages.ts';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { AppPagination } from './AppPagination.tsx';

const ALL = Array.from({ length: 23 }, (_, i) => `Request ${i + 1}`);

/** A server in miniature: opaque cursors, a total, newest first. */
function page(cursor: string | undefined, limit: number) {
  const start = cursor === undefined ? 0 : Number(cursor);
  const items = ALL.slice(start, start + limit);
  const next = start + limit < ALL.length ? String(start + limit) : undefined;
  return { items, cursor: next, total: ALL.length };
}

function Harness({ size = 10, withTotal = true }: { size?: number; withTotal?: boolean }) {
  const pages = useCursorPages();
  const data = page(pages.cursor, size);
  return (
    <div>
      <ul aria-label="the list">
        {data.items.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
      <AppPagination
        label="Requests pages"
        noun="requests"
        pageIndex={pages.pageIndex}
        pageSize={size}
        count={data.items.length}
        total={withTotal ? data.total : undefined}
        hasNext={data.cursor !== undefined}
        onPrevious={pages.previous}
        onNext={() => pages.next(data.cursor)}
      />
    </div>
  );
}

const next = () => screen.getByRole('button', { name: 'Next page of requests' });
const previous = () => screen.getByRole('button', { name: 'Previous page of requests' });

describe('AppPagination: ranges and ends (D-52)', () => {
  it('says which items are shown and how many there are, in words', () => {
    renderWithProviders(<Harness />);
    expect(screen.getByText('Showing 1–10 of 23')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Requests pages' })).toBeInTheDocument();
  });

  it('moves a page at a time, with the right range, ending on a short last page', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />);
    await user.click(next());
    expect(screen.getByText('Showing 11–20 of 23')).toBeInTheDocument();
    expect(screen.getByText('Request 11')).toBeInTheDocument();
    expect(screen.queryByText('Request 10')).toBeNull();
    await user.click(next());
    expect(screen.getByText('Showing 21–23 of 23')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
  });

  it('disables Previous on the first page and Next on the last, and says so to assistive technology', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />);
    expect(previous()).toHaveAttribute('aria-disabled', 'true');
    expect(next()).not.toHaveAttribute('aria-disabled', 'true');
    await user.click(next());
    await user.click(next());
    expect(next()).toHaveAttribute('aria-disabled', 'true');
    expect(previous()).not.toHaveAttribute('aria-disabled', 'true');
  });

  it('a disabled end does nothing when pressed', async () => {
    const user = userEvent.setup();
    const onPrevious = vi.fn();
    renderWithProviders(<AppPagination label="p" noun="requests" pageIndex={0} pageSize={10} count={3} total={3} hasNext={false} onPrevious={onPrevious} onNext={onPrevious} />);
    await user.click(previous());
    await user.click(next());
    expect(onPrevious).not.toHaveBeenCalled();
  });

  it('shows the range without a total when the server does not give one', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness withTotal={false} />);
    expect(screen.getByText('Showing 1–10')).toBeInTheDocument();
    await user.click(next());
    expect(screen.getByText('Showing 11–20')).toBeInTheDocument();
  });

  it('says plainly when there is nothing to show', () => {
    renderWithProviders(<AppPagination label="p" noun="requests" pageIndex={0} pageSize={10} count={0} total={0} hasNext={false} onPrevious={() => {}} onNext={() => {}} />);
    expect(screen.getByText('No requests to show')).toBeInTheDocument();
  });

  it('says Loading while the next page is on its way, and keeps both buttons from firing', async () => {
    const user = userEvent.setup();
    const onNext = vi.fn();
    renderWithProviders(<AppPagination label="p" noun="requests" pageIndex={1} pageSize={10} count={10} total={23} hasNext loading onPrevious={() => {}} onNext={onNext} />);
    expect(screen.getByText('Loading…')).toBeInTheDocument();
    await user.click(next());
    expect(onNext).not.toHaveBeenCalled();
  });
});

describe('AppPagination: cursor stack and focus', () => {
  it('Previous returns to the earlier page with the cursor it was loaded with', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness size={5} />);
    await user.click(next());
    await user.click(next());
    expect(screen.getByText('Showing 11–15 of 23')).toBeInTheDocument();
    await user.click(previous());
    expect(screen.getByText('Showing 6–10 of 23')).toBeInTheDocument();
    expect(screen.getByText('Request 6')).toBeInTheDocument();
    await user.click(previous());
    expect(screen.getByText('Showing 1–5 of 23')).toBeInTheDocument();
    expect(previous()).toHaveAttribute('aria-disabled', 'true');
  });

  it('keeps keyboard focus on the button that was pressed, including when it becomes disabled at the end', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />);
    next().focus();
    await user.keyboard('{Enter}');
    expect(next()).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByText('Showing 21–23 of 23')).toBeInTheDocument();
    expect(next()).toHaveAttribute('aria-disabled', 'true');
    expect(next()).toHaveFocus();
  });

  it('announces the new range politely (a status region whose text is the range)', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />);
    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('aria-live', 'polite');
    expect(status).toHaveTextContent('Showing 1–10 of 23');
    await user.click(next());
    expect(screen.getByRole('status')).toBe(status);
    expect(status).toHaveTextContent('Showing 11–20 of 23');
  });

  it('passes axe', async () => {
    const { container } = renderWithProviders(<Harness />);
    expect(await axe(container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
  });
});

describe('useCursorPages', () => {
  it('starts on the first page with no cursor, pushes the cursor of each next page and pops it back', () => {
    const { result } = renderHook(() => useCursorPages());
    expect(result.current.cursor).toBeUndefined();
    expect(result.current.pageIndex).toBe(0);
    act(() => result.current.next('c2'));
    act(() => result.current.next('c3'));
    expect(result.current.cursor).toBe('c3');
    expect(result.current.pageIndex).toBe(2);
    act(() => result.current.previous());
    expect(result.current.cursor).toBe('c2');
    act(() => result.current.previous());
    expect(result.current.cursor).toBeUndefined();
    act(() => result.current.previous());
    expect(result.current.pageIndex).toBe(0);
  });

  it('ignores a missing next cursor and goes back to the first page on reset', () => {
    const { result } = renderHook(() => useCursorPages());
    act(() => result.current.next(undefined));
    expect(result.current.pageIndex).toBe(0);
    act(() => result.current.next('c2'));
    act(() => result.current.reset());
    expect(result.current.pageIndex).toBe(0);
  });
});
