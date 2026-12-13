// Request envelopes for the sponsor routes (the pipeline turns a failure into 400 + fieldErrors keyed by field).
// Text is trimmed before the length rules run, so "   " is empty.
import { z } from 'zod';
import type { CreateSponsorRequest, PutIntakeContactRequest, UpdateSponsorRequest } from '@intake/shared/api/sponsors';

const text = (what: string) => z.string(`Enter the ${what}.`).trim().min(1, `Enter the ${what}.`).max(120, 'Use 120 characters or fewer.');
const email = z
  .string('Enter a work email, for example name@example.org.')
  .trim()
  .max(254, 'Use 254 characters or fewer.')
  .pipe(z.email('Enter a work email, for example name@example.org.'));

export const sponsorParams = z.object({ sponsorId: z.string().min(1).max(64) });

const fields = {
  name: text("sponsor's name"),
  email,
  department: text('department'),
  title: text('title'),
  active: z.boolean('Choose whether this sponsor is active.'),
};

export const createSponsorBody: z.ZodType<CreateSponsorRequest> = z.object(fields);
export const updateSponsorBody: z.ZodType<UpdateSponsorRequest> = z.object({ ...fields, expectedVersion: z.number().int().min(1) });

export const putIntakeContactBody: z.ZodType<PutIntakeContactRequest> = z.object({
  contact: z.object({ name: text('contact name'), email }).nullable(),
  expectedVersion: z.number().int().min(0),
});
