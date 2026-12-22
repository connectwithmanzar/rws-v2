import { z } from 'zod';

export const ProgramKindSchema = z.enum(['worker', 'client', 'recruiter']);
export type ProgramKind = z.infer<typeof ProgramKindSchema>;

const NullableDateString = z
  .union([z.string(), z.date(), z.null()])
  .transform((v) => (v instanceof Date ? v.toISOString() : v));

export const ReferralProgramPublicSchema = z.object({
  id: z.uuid(),
  slug: z.string().min(1).max(100),
  name: z.string().min(2).max(200),
  programKind: ProgramKindSchema,
  hiresFor: z.string().nullable(),
  payoutText: z.string().min(1),
  whoCanRefer: z.string().nullable(),
  geography: z.string().nullable(),
  programUrl: z.url(),
  termsUrl: z.url().nullable(),
  membershipRequired: z.boolean().nullable(),
  affiliateUrl: z.url().nullable(),
  termsCheckedAt: NullableDateString,
  updatedAt: NullableDateString,
  companySlug: z.string(),
  companyName: z.string(),
});
export type ReferralProgramPublic = z.infer<typeof ReferralProgramPublicSchema>;
