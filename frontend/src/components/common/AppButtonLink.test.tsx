import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { AppButtonLink } from './AppButtonLink.tsx';

const Where = () => <p data-testid="where">{useLocation().pathname}</p>;

describe('AppButtonLink', () => {
  it('is a link that looks like the button: it goes somewhere in the app without loading the page again', async () => {
    renderWithProviders(
      <>
        <AppButtonLink to="/there" variant="primary">
          Record decision
        </AppButtonLink>
        <Routes>
          <Route path="*" element={<Where />} />
        </Routes>
      </>,
    );
    const link = screen.getByRole('link', { name: 'Record decision' });
    expect(link).toHaveAttribute('href', '/there');
    expect(link).toHaveAttribute('data-variant', 'primary');
    await userEvent.click(link);
    expect(screen.getByTestId('where')).toHaveTextContent('/there');
  });

  it('a modified press (new tab) is left to the browser', async () => {
    renderWithProviders(
      <>
        <AppButtonLink to="/there">Open</AppButtonLink>
        <Routes>
          <Route path="*" element={<Where />} />
        </Routes>
      </>,
    );
    const user = userEvent.setup();
    await user.keyboard('{Control>}');
    await user.click(screen.getByRole('link', { name: 'Open' }));
    await user.keyboard('{/Control}');
    expect(screen.getByTestId('where')).toHaveTextContent('/');
    expect(screen.getByTestId('where')).not.toHaveTextContent('/there');
  });

  it('has no axe violations', async () => {
    const { container } = renderWithProviders(<AppButtonLink to="/x">Go</AppButtonLink>);
    expect(await axe(container)).toHaveNoViolations();
  });
});
