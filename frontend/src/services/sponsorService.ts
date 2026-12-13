/** Approved sponsors (`shared/src/api/sponsors.ts`): the list a submitter picks from, and the admin screen's reads and writes. */
import type {
  AdminSponsorDto,
  AdminSponsorListDto,
  CreateSponsorRequest,
  IntakeContactDto,
  PutIntakeContactRequest,
  SponsorHistoryDto,
  SponsorListDto,
  UpdateSponsorRequest,
} from '@intake/shared/api/sponsors';
import { endpoints } from '../config/api.ts';
import { get, post, put } from './api.ts';

export const sponsorService = {
  /** Active sponsors, sorted by name, plus the intake contact. Any signed-in person. */
  list: (): Promise<SponsorListDto> => get<SponsorListDto>(endpoints.sponsors()),
  adminList: (): Promise<AdminSponsorListDto> => get<AdminSponsorListDto>(endpoints.adminSponsors()),
  create: (body: CreateSponsorRequest): Promise<AdminSponsorDto> => post<AdminSponsorDto>(endpoints.adminSponsors(), body),
  update: (sponsorId: string, body: UpdateSponsorRequest): Promise<AdminSponsorDto> => put<AdminSponsorDto>(endpoints.adminSponsor(sponsorId), body),
  history: (sponsorId: string): Promise<SponsorHistoryDto> => get<SponsorHistoryDto>(endpoints.adminSponsorHistory(sponsorId)),
  putIntakeContact: (body: PutIntakeContactRequest): Promise<IntakeContactDto> => put<IntakeContactDto>(endpoints.adminIntakeContact(), body),
};
