// What the page says of the files behind a draft score. The reviewer must see when a file was not read whole.
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { draftScore, FakeAiStaffApi } from '../../../test/fakeAiStaffApi.ts';
import { renderAi } from '../../../test/renderAi.tsx';
import { AppDraftAnalysis } from './AppDraftAnalysis.tsx';

let fake: FakeAiStaffApi;
beforeEach(() => {
  fake = new FakeAiStaffApi();
  fake.install();
});
afterEach(() => fake.uninstall());

const open = () => renderAi(<AppDraftAnalysis submissionId="r1" domain="security" requestName="INN-2026-0007" />);

describe('the files behind a draft score', () => {
  it('says how a file was read when it was not read whole, once for each file that has such a note', async () => {
    const now = draftScore();
    fake.score.draft = {
      ...now,
      documents: [
        { ref: 'D1', name: 'HECVAT file 1', read: true, note: 'read the first 2000 rows of each sheet' },
        { ref: 'D2', name: 'HECVAT file 2', read: true, note: 'Formulas that give 0 were left out, because the text did not fit with them.' },
        { ref: 'D3', name: 'HECVAT file 3', read: true },
        ...now.documents.filter((d) => !d.read),
      ],
    };
    open();
    await screen.findByText('Draft, not confirmed');
    expect(screen.getByText('How HECVAT file 1 was read: read the first 2000 rows of each sheet.')).toBeInTheDocument();
    expect(screen.getByText('How HECVAT file 2 was read: Formulas that give 0 were left out, because the text did not fit with them.')).toBeInTheDocument();
    expect(screen.getAllByText(/^How .* was read:/)).toHaveLength(2);
  });
});
