import { renderHook } from '@testing-library/react';
import { MemoryRouter, useNavigate } from 'react-router';
import { act } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { openedFor, peekOpened, rememberOpened, resetGuard, survives, useOpenedRowGuard } from './openedRow.ts';

let oid: string | undefined = 'a';
vi.mock('./queries/useMe.ts', () => ({ useMe: () => ({ data: oid ? { oid } : undefined }) }));

describe('the opened row is held only for the way back from that request', () => {
  beforeEach(() => {
    oid = 'a';
    resetGuard();
  });

  it('survives on the request pages and on the arrival at its list from them, and nowhere else', () => {
    const row = { id: 'r1', following: [], list: '/', who: 'a' };
    expect(survives(row, '/', '/submissions/r1/workspace')).toBe(true);
    expect(survives(row, '/submissions/r1/workspace', '/submissions/r1/governance')).toBe(true);
    expect(survives(row, '/submissions/r1/governance', '/')).toBe(true);
    expect(survives(row, '/submissions/r1/workspace', '/home')).toBe(false);
    expect(survives(row, '/home', '/')).toBe(false);
    expect(survives(row, null, '/')).toBe(false);
    expect(survives(row, '/submissions/r2/workspace', '/')).toBe(false);
  });

  const setup = (start: string) => {
    let nav!: ReturnType<typeof useNavigate>;
    const hook = renderHook(
      () => {
        nav = useNavigate();
        useOpenedRowGuard();
      },
      { wrapper: ({ children }) => <MemoryRouter initialEntries={[start]}>{children}</MemoryRouter> },
    );
    return { hook, go: (to: string) => act(() => void nav(to)) };
  };

  it('a press in the menu clears it', () => {
    const { go } = setup('/');
    rememberOpened('r1', [], '/', 'a');
    go('/submissions/r1/workspace');
    expect(peekOpened('/')).not.toBeNull();
    go('/home');
    expect(peekOpened('/')).toBeNull();
  });

  it('the way back keeps it for the list to read', () => {
    const { go } = setup('/');
    rememberOpened('r1', [], '/', 'a');
    go('/submissions/r1/workspace');
    go('/');
    expect(peekOpened('/')).not.toBeNull();
  });

  it('a list opened by somebody else reads nothing', () => {
    rememberOpened('r1', [], '/', 'a');
    expect(openedFor('/', 'b')).toBeNull();
  });

  it('a different person signing in clears it', () => {
    const { hook } = setup('/');
    rememberOpened('r1', [], '/', 'a');
    oid = 'b';
    hook.rerender();
    expect(peekOpened('/')).toBeNull();
  });
});
