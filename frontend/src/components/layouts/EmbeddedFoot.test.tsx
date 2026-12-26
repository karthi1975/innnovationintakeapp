import { FluentProvider } from '@fluentui/react-components';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { innovationDefinition } from '../../test/fakeAdminApi.ts';
import { utahHealthTheme } from '../../theme/utahHealthTheme.ts';
import { AppFormRenderer } from '../renderer/AppFormRenderer.tsx';

const def = innovationDefinition();
const paged = def.views.find((v) => v.layout.kind === 'paged');
const view = (embedded: boolean) => (
  <FluentProvider theme={utahHealthTheme}>
    <AppFormRenderer definition={def} viewId={paged?.id ?? ''} answers={{}} phiWarning={false} embedded={embedded} onChange={() => undefined} />
  </FluentProvider>
);

describe('A preview inside another page', () => {
  it('has no main (red) button of its own: its foot only ends the preview', () => {
    const { container } = render(view(true));
    expect(container.querySelectorAll('button').length).toBeGreaterThan(0);
    expect(container.querySelector('button[data-variant="primary"]')).toBeNull();
  });

  it('keeps the main button when the form is the page itself', () => {
    const { container } = render(view(false));
    expect(container.querySelector('button[data-variant="primary"]')).not.toBeNull();
  });
});
