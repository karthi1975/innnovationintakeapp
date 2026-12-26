import { act, render, screen, waitFor } from '@testing-library/react';
import { createBrowserRouter, RouterProvider, useSearchParams } from 'react-router';
import { afterEach, expect, it } from 'vitest';
import '../router/index.tsx';
import { useBeforeBack } from './beforeBack.ts';

const seen: (string | null)[] = [];
const look = (): void => void seen.push(document.querySelector('p')?.textContent ?? null);
function Page() {
  const [params] = useSearchParams();
  useBeforeBack(look);
  return <p>{params.get('item')}</p>;
}
afterEach(() => window.history.replaceState(null, '', '/'));

it('runs while the page before is still drawn, with the real browser router', async () => {
  window.history.replaceState(null, '', '/?item=one');
  const router = createBrowserRouter([{ path: '/', element: <Page /> }]);
  const view = render(<RouterProvider router={router} />);
  await act(async () => void (await router.navigate('/?item=two')));
  expect(screen.getByText('two')).toBeInTheDocument();
  act(() => window.history.back());
  await waitFor(() => expect(screen.getByText('one')).toBeInTheDocument());
  expect(seen).toEqual(['two']);
  view.unmount();
  router.dispose();
});
