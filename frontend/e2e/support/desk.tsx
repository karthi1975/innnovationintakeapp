// A page of its own for `reviewDesk.spec.ts`: the review desk with plain content, so the frame can be measured in a real browser
// before the domain page is built on it. Served by the browser tests' Vite at /e2e/support/desk.html. Not part of the app.
import { FluentProvider, makeStaticStyles } from '@fluentui/react-components';
import { createRoot } from 'react-dom/client';
import { useEffect, useState } from 'react';
import { AppReviewDesk } from '../../src/components/layout/AppReviewDesk.tsx';
import { brand } from '../../src/theme/colors.ts';
import { utahHealthTheme } from '../../src/theme/utahHealthTheme.ts';

const useStatic = makeStaticStyles({ body: { margin: 0, padding: '16px', backgroundColor: brand.background, fontFamily: brand.fontFamily } });

declare global {
  interface Window {
    /** Makes the content above the answer box taller (or shorter, with a negative number) by this many pixels. */
    deskGrow: (by: number) => void;
    /** Makes the sign-off area this many pixels taller. */
    deskSignOff: (by: number) => void;
  }
}

const filler = (n: number, label: string) => Array.from({ length: n }, (_, i) => <p key={i}>{`${label} line ${i + 1}: some words that the reviewer reads.`}</p>);

function Desk() {
  useStatic();
  const [above, setAbove] = useState(0);
  const [signOffExtra, setSignOffExtra] = useState(0);
  useEffect(() => {
    window.deskGrow = (by) => setAbove((v) => Math.max(0, v + by));
    window.deskSignOff = (by) => setSignOffExtra((v) => Math.max(0, v + by));
  }, []);
  return (
    <FluentProvider theme={utahHealthTheme}>
      <AppReviewDesk
        requestHeading="The request"
        requestBody={<div>{filler(60, 'Request')}</div>}
        workHeading="Security review"
        workBody={
          <div>
            <div data-testid="above" style={{ height: above }}>
              {above > 0 ? 'Something arrived above the box.' : null}
            </div>
            {filler(6, 'Why asked')}
            <textarea aria-label="Answer" data-testid="answer" rows={4} style={{ width: '100%' }} />
            {filler(40, 'Below the box')}
          </div>
        }
        signOff={
          <div data-testid="signoff">
            <textarea aria-label="Note" data-testid="note" rows={2} style={{ width: '100%' }} />
            <button type="button">Sign off</button>
            <div style={{ height: signOffExtra }} />
          </div>
        }
      />
    </FluentProvider>
  );
}

const root = document.getElementById('root');
if (!root) throw new Error('no #root');
createRoot(root).render(<Desk />);
