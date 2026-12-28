export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

/** The look of the sign-in page and the promises around it (ARCH-all-screens 8, S35). Its words and answers are in `hosted.test.tsx`. */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { renderWithProviders } from '../../../test/renderWithProviders.tsx';
import { SignInPage } from './SignInPage.tsx';
import { HOSTED_WORDS } from './words.ts';

afterEach(() => vi.unstubAllGlobals());

const reply = (status: number) => new Response(status === 204 ? null : '{}', { status });
/** A server that answers only when told to. */
function heldServer() {
  const answers: ((r: Response) => void)[] = [];
  const fetch = vi.fn(() => new Promise<Response>((resolve) => answers.push(resolve)));
  vi.stubGlobal('fetch', fetch);
  return { fetch, answer: (status: number) => act(async () => answers.shift()!(reply(status))) };
}
const page = (props: Partial<Parameters<typeof SignInPage>[0]> = {}) => {
  const onSignedIn = vi.fn();
  return { onSignedIn, ...renderWithProviders(<SignInPage expired={false} onSignedIn={onSignedIn} {...props} />) };
};
const fill = async (u: ReturnType<typeof userEvent.setup>) => {
  await u.type(screen.getByLabelText('User name'), 'tester-one');
  await u.type(screen.getByLabelText('Password'), 'fake-pass-1');
};

describe('sign-in page: the look', () => {
  it('shows the logo, the product, one heading, the two boxes, one main button and then the help, in that order', async () => {
    const { container } = page();
    const main = screen.getByRole('main');
    const inOrder = [
      within(main).getByRole('img', { name: 'University of Utah Health' }),
      within(main).getByText('Innovation Intake'),
      within(main).getByRole('heading', { level: 1, name: 'Sign in to the test site' }),
      within(main).getByLabelText('User name'),
      within(main).getByLabelText('Password'),
      within(main).getByRole('button', { name: 'Sign in' }),
      within(main).getByText(HOSTED_WORDS.signInHelp),
    ];
    inOrder.slice(1).forEach((el, i) => expect(inOrder[i]!.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy());
    expect(screen.getAllByRole('heading')).toHaveLength(1);
    expect(main.querySelectorAll('[data-variant="primary"]')).toHaveLength(1);
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(await axe(container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
  });

  it('says why the person is here again before the boxes', () => {
    page({ expired: true, byHour: true, kept: true });
    const box = screen.getByLabelText('User name');
    for (const words of [HOSTED_WORDS.expired, HOSTED_WORDS.kept]) {
      expect(screen.getByText(words).compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });
});

describe('sign-in page: sending', () => {
  it('two sends in the same moment reach the server once', async () => {
    const server = heldServer();
    const u = userEvent.setup();
    const { onSignedIn, container } = page();
    await fill(u);
    const form = container.querySelector('form')!;
    act(() => {
      fireEvent.submit(form);
      fireEvent.submit(form);
    });
    expect(server.fetch).toHaveBeenCalledTimes(1);
    await server.answer(204);
    await waitFor(() => expect(onSignedIn).toHaveBeenCalledTimes(1));
  });

  it('while it waits the button is unavailable but keeps the focus, and Enter or a press sends nothing more', async () => {
    const server = heldServer();
    const u = userEvent.setup();
    page();
    await fill(u);
    const button = screen.getByRole('button', { name: 'Sign in' });
    await u.click(button);
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveFocus();
    await u.click(button);
    await u.type(screen.getByLabelText('Password'), '{Enter}');
    expect(server.fetch).toHaveBeenCalledTimes(1);
  });

  it('a wrong try can be followed by another, and the problem takes the focus each time', async () => {
    const server = heldServer();
    const u = userEvent.setup();
    page();
    await fill(u);
    await u.keyboard('{Enter}');
    await server.answer(401);
    expect(await screen.findByRole('alert')).toHaveTextContent(HOSTED_WORDS.wrong);
    await waitFor(() => expect(screen.getByRole('alert')).toHaveFocus());
    await u.type(screen.getByLabelText('Password'), 'again{Enter}');
    expect(server.fetch).toHaveBeenCalledTimes(2);
    await server.answer(401);
    await waitFor(() => expect(screen.getByRole('alert')).toHaveFocus());
  });
});
