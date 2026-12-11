import { z } from 'zod';

export const AlertSubscribeBodySchema = z.object({
  email: z.email('Please enter a valid email address.').max(254),
  interests: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
  consentChecked: z.literal(true, {
    error: 'Please tick the consent box to confirm weekly email alerts.',
  }),
  consentVersion: z.string().trim().min(1).max(40),
  turnstileToken: z
    .string()
    .trim()
    .min(1, 'Please complete the human verification check.')
    .max(4096),
});
export type AlertSubscribeBody = z.infer<typeof AlertSubscribeBodySchema>;

export const DigestRoleItemSchema = z.object({
  id: z.uuid(),
  slug: z.string().min(1),
  title: z.string().min(2),
  companyName: z.string().min(1),
  workTypeLabel: z.string().min(1),
  locationLabel: z.string().min(1),
  payLabel: z.string().min(1),
  summary: z.string().min(1),
  roleUrl: z.url(),
  applyRedirectUrl: z.url(),
});
export type DigestRoleItem = z.infer<typeof DigestRoleItemSchema>;

export const DigestIssueStatusSchema = z.enum(['draft', 'approved', 'sent', 'cancelled']);
export type DigestIssueStatus = z.infer<typeof DigestIssueStatusSchema>;

export const AdminDigestIssueSchema = z.object({
  id: z.uuid(),
  weekStart: z.string(),
  status: DigestIssueStatusSchema,
  subject: z.string().min(3).max(150),
  intro: z.string().nullable(),
  jobIds: z.array(z.uuid()),
  approvedBy: z.string().nullable(),
  approvedAt: z.string().nullable(),
  sentAt: z.string().nullable(),
  providerBroadcastId: z.string().nullable(),
  createdAt: z.string(),
  roles: z.array(DigestRoleItemSchema).default([]),
});
export type AdminDigestIssue = z.infer<typeof AdminDigestIssueSchema>;

export const DigestUpdateInputSchema = z.object({
  issueId: z.uuid(),
  subject: z.string().trim().min(3).max(150).optional(),
  intro: z.string().trim().max(1200).nullable().optional(),
  action: z.enum(['save', 'approve', 'cancel']).default('save'),
});
export type DigestUpdateInput = z.infer<typeof DigestUpdateInputSchema>;

export const ChannelPostKindSchema = z.enum(['telegram', 'whatsapp']);
export type ChannelPostKind = z.infer<typeof ChannelPostKindSchema>;

export const ChannelPostStatusSchema = z.enum([
  'draft',
  'approved',
  'posted',
  'copied',
  'cancelled',
]);
export type ChannelPostStatus = z.infer<typeof ChannelPostStatusSchema>;

export const AdminChannelPostSchema = z.object({
  id: z.uuid(),
  channel: ChannelPostKindSchema,
  status: ChannelPostStatusSchema,
  body: z.string().min(1).max(4000),
  jobIds: z.array(z.uuid()),
  approvedBy: z.string().nullable(),
  approvedAt: z.string().nullable(),
  postedAt: z.string().nullable(),
  externalMessageId: z.string().nullable(),
  createdAt: z.string(),
});
export type AdminChannelPost = z.infer<typeof AdminChannelPostSchema>;

export const ChannelDraftUpdateInputSchema = z.object({
  postId: z.uuid(),
  body: z.string().trim().min(1).max(4000).optional(),
  action: z.enum(['save', 'approve', 'mark_posted', 'mark_copied', 'cancel']).default('save'),
});
export type ChannelDraftUpdateInput = z.infer<typeof ChannelDraftUpdateInputSchema>;
