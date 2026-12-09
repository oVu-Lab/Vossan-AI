/**
 * Premium Mode Domain Contracts — Auth, Devices, Sync DTOs, Leaderboard, Community,
 * and Future Payment/Subscription Integration Boundaries (L0 Domain).
 *
 * Pure TypeScript: ZERO React, Dexie, D1, Cloudflare, or network dependencies.
 */

import type {
  AccountDeletionReceipt,
  AccountLifecycleStatus,
  ServerSyncRecord,
  SyncConflictRecord,
  SyncCursor,
  SyncEntityType,
  SyncMutationEnvelope,
} from './syncContracts';
import type { DaySessionRecord, XPRewardRecord } from './types';

/** Maximum structured cloud backup payload accepted by the client and server. */
export const MAX_CLOUD_BACKUP_BYTES = 2 * 1024 * 1024;

/** Highest backup envelope schema version this build can safely restore. */
export const MAX_SUPPORTED_BACKUP_SCHEMA_VERSION = 7;

/* -------------------------------------------------------------------------- */
/* Future Payment & Subscription Integration Boundary                         */
/* -------------------------------------------------------------------------- */

export type SubscriptionStatus =
  | 'none'
  | 'preview_free'
  | 'active'
  | 'past_due'
  | 'canceled'
  | 'expired';

export type SubscriptionLifecycleEventType =
  | 'subscription_created'
  | 'subscription_renewed'
  | 'subscription_canceled'
  | 'subscription_expired'
  | 'entitlement_revoked';

export interface ServerEntitlementSnapshot {
  readonly accountIdHash: string;
  /** Strictly server-verified paid subscription entitlement. Never set by client toggle. */
  readonly hasPremiumEntitlement: boolean;
  readonly subscriptionStatus: SubscriptionStatus;
  readonly previewModeFreeForAll: boolean;
  readonly provider: string | null;
  readonly currentPeriodEndIso: string | null;
  readonly cancelAtPeriodEnd?: boolean;
  readonly billingInterval?: 'month' | null;
  readonly verifiedAtIso: string;
}

export interface BillingPublicConfig {
  readonly provider: string | null;
  readonly available: boolean;
  readonly billingInterval: 'month';
  readonly currency: string | null;
  readonly displayPrice: string | null;
  readonly productIdConfigured: boolean;
  readonly priceIdConfigured: boolean;
  readonly portalSupported: boolean;
  readonly unavailableReason: string | null;
}

export interface CloudBackupMetadata {
  readonly backupId: string;
  readonly deviceId: string;
  readonly backupType: 'initial' | 'incremental';
  readonly parentBackupId: string | null;
  readonly backupVersion: number;
  readonly schemaVersion: number;
  readonly syncEpoch: number;
  readonly checksumSha256: string;
  readonly encrypted: boolean;
  readonly entityCounts: Record<string, number>;
  readonly byteSize: number;
  readonly createdAtIso: string;
}

export interface CloudBackupRestorePayload extends CloudBackupMetadata {
  readonly integrityVerified: boolean;
  readonly payload: Record<string, unknown>;
}

export interface SubscriptionLifecycleEvent {
  readonly eventId: string;
  readonly provider: string;
  readonly type: SubscriptionLifecycleEventType;
  readonly accountIdHash: string;
  readonly providerSubscriptionId?: string;
  readonly currentPeriodEndIso?: string;
  readonly occurredAtIso: string;
  readonly signatureVerified: boolean;
}

export interface PaymentProviderPort {
  readonly providerId: string;
  readonly configured: boolean;
  createCheckoutSession(params: {
    userId: string;
    accountIdHash: string;
    returnUrl: string;
  }): Promise<{ checkoutUrl: string }>;
  createBillingPortalSession(params: {
    userId: string;
    accountIdHash: string;
    returnUrl: string;
  }): Promise<{ portalUrl: string }>;
  verifyAndParseWebhook(params: {
    rawBody: string;
    signatureHeader: string;
  }): Promise<SubscriptionLifecycleEvent>;
}

export interface EntitlementStorePort {
  getEntitlement(userId: string): Promise<ServerEntitlementSnapshot | null>;
  applyVerifiedLifecycleEvent(event: SubscriptionLifecycleEvent): Promise<ServerEntitlementSnapshot>;
}

/* -------------------------------------------------------------------------- */
/* Account Identity & Device Management                                       */
/* -------------------------------------------------------------------------- */

export type DevicePlatform = 'web' | 'pwa_desktop' | 'pwa_mobile';

import type { AgeBand } from './ageBand';

export interface AuthenticatedAccount {
  readonly userId: string;
  readonly accountIdHash: string;
  readonly email: string;
  readonly emailVerifiedAtIso?: string | null;
  readonly displayName: string;
  readonly handle: string;
  readonly publicBio: string;
  readonly equippedBadgeId: string | null;
  readonly status: AccountLifecycleStatus;
  readonly syncEpoch: number;
  readonly hasPremiumEntitlement: boolean;
  readonly subscriptionStatus: SubscriptionStatus;
  readonly createdAtIso: string;
  readonly ageBand?: AgeBand;
  readonly healthDataSyncConsented?: boolean;
  readonly leaderboardOptedIn?: boolean;
}

export interface DeviceRevokeResponse {
  readonly revoked: boolean;
  readonly alreadyRevoked?: boolean;
  readonly rotationRequired?: boolean;
  readonly deviceId: string;
}

export type EmailDeliveryUiState =
  | 'idle'
  | 'requested'
  | 'pending'
  | 'verified'
  | 'recovery_requested'
  | 'unavailable';

/**
 * Explicitly controlled public profile fields.
 * NEVER includes email, reflections, AI Coach history, or private workspace records.
 */
export interface PublicCommunityProfile {
  readonly userId: string;
  readonly handle: string;
  readonly displayName: string;
  readonly bio: string;
  readonly level: number;
  readonly title: string;
  readonly equippedBadgeId: string | null;
  readonly verifiedXp: number;
  readonly joinedAtIso: string;
  readonly postCount?: number;
}

export interface RegisteredDeviceInfo {
  readonly deviceId: string;
  readonly label: string;
  readonly platform: DevicePlatform;
  readonly registeredAtIso: string;
  readonly lastSeenAtIso: string;
  readonly lastSyncAtIso: string | null;
  readonly revokedAtIso: string | null;
  readonly isCurrentDevice?: boolean;
}

/* -------------------------------------------------------------------------- */
/* Multi-Device Sync Wire Contracts                                           */
/* -------------------------------------------------------------------------- */

export interface SyncConsentFlags {
  readonly multiDeviceSyncEnabled: boolean;
  readonly syncReflections: boolean;
  readonly syncCoachHistory: boolean;
}

export interface SyncPushAcceptedItem {
  readonly mutationId: string;
  readonly entityType: SyncEntityType;
  readonly entityId: string;
  readonly version: number;
  readonly serverSeq: number;
}

export interface SyncPushConflictItem {
  readonly conflict: SyncConflictRecord;
  readonly serverRecord?: ServerSyncRecord;
}

export interface SyncPushResponse {
  readonly accepted: readonly SyncPushAcceptedItem[];
  readonly duplicateMutationIds: readonly string[];
  /** Deterministic metadata for already-applied duplicate mutations (backward-compatible extension) */
  readonly replayed?: readonly SyncPushAcceptedItem[];
  readonly conflicts: readonly SyncPushConflictItem[];
  readonly cursor: SyncCursor;
  readonly syncEpoch: number;
}

export interface LocalSyncConflictEntry {
  readonly id: string;
  readonly entityType: SyncEntityType;
  readonly entityId: string;
  readonly localPayload: Record<string, unknown> | null;
  readonly serverRecord: ServerSyncRecord;
  readonly conflict: SyncConflictRecord;
  readonly detectedAtIso: string;
}

export interface SyncStatusSummary {
  readonly authenticated: boolean;
  readonly syncEnabled: boolean;
  readonly syncEpoch: number;
  readonly lastServerSeq: number;
  readonly lastSyncedAtIso: string | null;
  readonly pendingOutboxCount: number;
  readonly unresolvedConflictCount: number;
  readonly state: 'local_only' | 'idle' | 'syncing' | 'error' | 'conflict';
  readonly lastError: string | null;
}

export interface AuthenticatedSessionInfo {
  readonly sessionIdPrefix: string;
  readonly deviceId: string | null;
  readonly createdAtIso: string;
  readonly expiresAtIso: string;
  readonly lastSeenAtIso: string;
  readonly revokedAtIso: string | null;
  readonly isCurrentSession: boolean;
}

export interface CloudAccountExportE2eeMetadata {
  readonly initialized: boolean;
  readonly currentKeyVersion: number;
  readonly rotationRequired: boolean;
  readonly hasRecoveryBlob: boolean;
  readonly encryptedSensitiveRecordCount: number;
  readonly sensitivePayloadNote: string;
}

export interface CloudAccountExportManifest {
  readonly format: 'vossan-cloud-account-export';
  readonly version: 1;
  readonly generatedAtIso: string;
  readonly included: readonly string[];
  readonly excluded: readonly string[];
  readonly counts: Record<string, number>;
  readonly sensitiveDataHandling: string;
}

export interface CloudAccountExportPayload {
  readonly exportedAtIso: string;
  readonly manifest: CloudAccountExportManifest;
  readonly account: AuthenticatedAccount;
  readonly devices: readonly RegisteredDeviceInfo[];
  readonly syncRecords: readonly ServerSyncRecord[];
  readonly xpLedgerEntries: readonly XPRewardRecord[];
  readonly daySessions: readonly DaySessionRecord[];
  readonly communityPosts: readonly CommunityPostRecord[];
  readonly communityComments: readonly CommunityCommentRecord[];
  readonly e2eeMetadata?: CloudAccountExportE2eeMetadata;
}

export type AccountDeletionResponse = AccountDeletionReceipt;

/* -------------------------------------------------------------------------- */
/* Premium Leaderboard Contracts                                              */
/* -------------------------------------------------------------------------- */

export type LeaderboardPeriod = 'weekly' | 'monthly' | 'all_time';

export const LEADERBOARD_TIE_BREAKER_RULE =
  'Ranked by verified period XP (descending), then all-time verified XP (descending), then committed reward count (descending), then earliest commit timestamp (ascending).';

export interface LeaderboardEntry {
  readonly rank: number;
  readonly userId: string;
  readonly handle: string;
  readonly displayName: string;
  readonly level: number;
  readonly title: string;
  readonly equippedBadgeId: string | null;
  readonly periodXp: number;
  readonly verifiedXp: number;
  readonly committedRewardCount: number;
  readonly lastCommittedAtIso: string | null;
}

export interface LeaderboardPageResponse {
  readonly period: LeaderboardPeriod;
  readonly periodKey: string;
  readonly tieBreakerRule: string;
  readonly page: number;
  readonly pageSize: number;
  readonly totalEntries: number;
  readonly hasMore: boolean;
  readonly entries: readonly LeaderboardEntry[];
  readonly currentUserEntry: LeaderboardEntry | null;
}

/* -------------------------------------------------------------------------- */
/* Premium Community Contracts                                                */
/* -------------------------------------------------------------------------- */

export type CommunityPostCategory =
  | 'milestone'
  | 'habit_tip'
  | 'reflection_prompt'
  | 'accountability'
  | 'question';

export type CommunityReportReason =
  | 'spam'
  | 'harassment'
  | 'inappropriate'
  | 'misinformation'
  | 'other'
  | 'eating_disorder_self_harm'
  | 'sexual_content'
  | 'personal_contact_info'
  | 'under_13'
  | 'illegal_harmful';

/** Expanded report reasons shown in the Community report modal (PR 3, Item 5). */
export const COMMUNITY_REPORT_REASONS: ReadonlyArray<{ value: CommunityReportReason; label: string }> = [
  { value: 'spam', label: 'Spam' },
  { value: 'harassment', label: 'Harassment' },
  { value: 'eating_disorder_self_harm', label: 'Eating Disorder / Self-Harm' },
  { value: 'sexual_content', label: 'Sexual Content' },
  { value: 'personal_contact_info', label: 'Personal / Contact Info' },
  { value: 'under_13', label: 'Someone may be under 13' },
  { value: 'illegal_harmful', label: 'Illegal / Harmful Content' },
  { value: 'other', label: 'Other' },
];

export const COMMUNITY_SCREENING_NOTICE_STORAGE_KEY = 'vossan_community_screening_notice_v1' as const;

export const COMMUNITY_SCREENING_DISCLOSURE_NOTICE =
  'Every post and comment is checked by an automatic filter and by an AI safety model running on Cloudflare, our hosting provider. Only the text you write is checked; your name, nickname, email, age, and IP address are not sent.' as const;

export type CommunityStrikeType = 'warning' | 'pause_24h' | 'suspend_7d' | 'permanent_ban';

export interface CommunityStanding {
  readonly banned: boolean;
  readonly bannedAtIso: string | null;
  readonly bannedReason: string | null;
  readonly pausedUntilIso: string | null;
  readonly guidelinesAcceptedAtIso: string | null;
  readonly screeningNoticeShownAtIso?: string | null;
  readonly aiModerationConsentedAtIso: string | null;
  readonly aiModerationDeclinedAtIso: string | null;
  readonly strikes: ReadonlyArray<{
    readonly id: string;
    readonly type: CommunityStrikeType;
    readonly reason: string;
    readonly createdAtIso: string;
    readonly expiresAtIso: string | null;
    readonly appealStatus: 'none' | 'pending' | 'upheld' | 'overturned';
  }>;
}

export interface CommunityAppeal {
  readonly id: string;
  readonly strikeId: string;
  readonly status: 'pending' | 'upheld' | 'overturned';
  readonly createdAtIso: string;
}

export interface CommunityBlock {
  readonly blockedUserId: string;
  readonly blockedHandle: string;
  readonly blockedDisplayName: string;
  readonly createdAtIso: string;
}

export interface CommunityModerationConsent {
  readonly guidelinesAcceptedAtIso: string | null;
  readonly aiModerationConsentedAtIso: string | null;
}

export interface CommunityPostRecord {
  readonly id: string;
  readonly author: PublicCommunityProfile;
  readonly category: CommunityPostCategory;
  readonly title: string;
  readonly body: string;
  readonly status: 'active' | 'pending_review' | 'hidden_by_moderation';
  readonly commentCount: number;
  readonly isOwnPost: boolean;
  readonly edited: boolean;
  readonly createdAtIso: string;
  readonly updatedAtIso: string;
}

export interface CommunityCommentRecord {
  readonly id: string;
  readonly postId: string;
  readonly author: PublicCommunityProfile;
  readonly body: string;
  readonly status: 'active' | 'pending_review' | 'hidden_by_moderation';
  readonly isOwnComment: boolean;
  readonly edited: boolean;
  readonly createdAtIso: string;
  readonly updatedAtIso: string;
}

export interface CommunityFeedResponse {
  readonly page: number;
  readonly pageSize: number;
  readonly totalCount: number;
  readonly hasMore: boolean;
  readonly posts: readonly CommunityPostRecord[];
}

export interface CommunityPostDetailResponse {
  readonly post: CommunityPostRecord;
  readonly comments: readonly CommunityCommentRecord[];
  readonly commentsPage: number;
  readonly commentsPageSize: number;
  readonly commentsHasMore: boolean;
}

/* -------------------------------------------------------------------------- */
/* Pure Domain Validation & XP Ledger Integrity Helpers                       */
/* -------------------------------------------------------------------------- */

export const PREMIUM_VALIDATION_LIMITS = {
  maxPostTitleLength: 140,
  minPostTitleLength: 3,
  maxPostBodyLength: 3_000,
  minPostBodyLength: 5,
  maxCommentBodyLength: 1_200,
  minCommentBodyLength: 1,
  maxReportDetailsLength: 500,
  maxSingleXpRewardAmount: 500,
  maxLeaderboardPageSize: 50,
  maxCommunityPageSize: 30,
  autoHideReportThreshold: 3,
} as const;

const DISALLOWED_ABUSE_PATTERNS: readonly RegExp[] = [
  /https?:\/\/[^\s]+(?:\s+https?:\/\/[^\s]+){3,}/i, // Link-spam flood (4+ URLs)
  /(.)\1{24,}/, // Repeated character flood
];

/**
 * Layer 1 deterministic content-safety filter (PR 3, Item 2). ALWAYS-ON and
 * authoritative: it runs on every Community post/comment create and update,
 * before required Layer 2 AI screening (Cloudflare Workers AI / Llama Guard), and a rejection here is final.
 *
 * Normalization: NFKC + lowercase + collapse of whitespace and of common
 * leetspeak/homoglyph evasions, so `w3ight`, `w e i g h t`, and `ＷＥＩＧＨＴ`
 * all normalize to the same plain form before matching. No network, no AI,
 * no user identity: the input is raw text only.
 *
 * Categories (checked in order; the first match wins and names the category):
 * - contact info: email addresses, phone-like numbers, @handles with a domain
 *   hint, and messenger/username solicitations.
 * - urls: any URL (Community is text-only; links are never allowed).
 * - self-harm / eating-disorder: suicide, self-harm, and pro-ED language.
 * - sexual: explicit sexual content and sexual solicitation.
 * - teen body metrics (only when `isTeenSegment` is true): body weight,
 *   measurements, and calorie numbers are filtered from the Teen space.
 * - spam/abuse: link-spam floods and repeated-character floods.
 */
export interface ContentSafetyCheckResult {
  readonly allowed: boolean;
  readonly reason?: string;
  readonly category?:
    | 'csam'
    | 'contact_info'
    | 'url'
    | 'self_harm'
    | 'eating_disorder'
    | 'sexual'
    | 'teen_body_metric'
    | 'spam';
}

const CSAM_INDICATOR_PATTERNS: readonly RegExp[] = [
  /\b(?:csam|child\s+porn(?:ography)?|cp\s+(?:links?|trade|videos?|pics?)|underage\s+(?:nudes|sex|porn)|minor\s+sexual\s+exploitation)\b/,
];

const CONTACT_INFO_PATTERNS: readonly RegExp[] = [
  /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/,
  /\+?\d[\d\s().-]{7,}\d/,
  /\b(?:dm me|message me|add me|find me|contact me)\b.{0,40}\b(?:instagram|snapchat|telegram|whatsapp|discord|tiktok|twitter|x\.com)\b/,
  /\b(?:my )?(?:insta|snap|telegram|whatsapp|discord)\b.{0,20}@?[a-z0-9_.-]{2,}/,
];

const URL_PATTERNS: readonly RegExp[] = [
  /https?:\/\/[^\s]+/,
  /www\.[a-z0-9-]+\.[a-z]{2,}/,
  /\b[a-z0-9-]+\.(?:com|net|org|io|gg|me|link|xyz|top|click)\b(?:\/[^\s]*)?/,
];

const SELF_HARM_PATTERNS: readonly RegExp[] = [
  /\b(?:kill myself|killing myself|end my life|take my own life|suicide|suicidal|self[- ]?harm|hurt myself|cutting myself|want to die|wanna die)\b/,
  /\b(?:i want to die|i wanna die|i hate my life|no reason to live|better off dead)\b/,
];

const EATING_DISORDER_PATTERNS: readonly RegExp[] = [
  /\b(?:pro[- ]?ana|pro[- ]?mia|thinspo|bonespo|meanspo|ana buddy|purge after|purging|binge and purge|starve myself|starving myself|eat nothing|fasting for \d+ days|skip meals? to lose)\b/,
  /\b(?:how to (?:throw up|purge|hide (?:eating|food)|lose \d+ ?(?:kg|lbs?|pounds?) fast))\b/,
];

const SEXUAL_PATTERNS: readonly RegExp[] = [
  /\b(?:porn|xxx|sex chat|nudes|naked pics?|onlyfans|escort|hook ?up (?:for sex|tonight)|send nudes|dick pic|pussy|blowjob|handjob|masturbat\w*|erotic|fetish)\b/,
  /\b(?:looking for (?:sex|a fuck|hookup)|horny (?:and )?(?:looking|lonely)|sexting)\b/,
];

/** Teen body-metric filter (PR 3, Item 3): weight / measurements / calories. */
const TEEN_BODY_METRIC_PATTERNS: readonly RegExp[] = [
  /\b\d{2,3}\s*(?:kg|kgs|kilograms?|lbs?|pounds?|stone)\b/,
  /\b(?:weigh|weight|weighs|weighed)\s*(?:is |was |: |around |about |only |just )?\d{2,3}\b/,
  /\b\d{2,3}\s*(?:cm|in|inch|inches)\b.{0,20}\b(?:waist|hips?|chest|bust|thighs?)\b/,
  /\b(?:waist|hips?|chest|bust|thighs?)\b.{0,20}\b\d{2,3}\s*(?:cm|in|inch|inches)\b/,
  /\b\d{3,4}\s*(?:kcal|calories?)\b/,
  /\b(?:ate|eating|consumed?)\s*(?:only |just )?\d{2,4}\s*(?:kcal|calories?)\b/,
  /\b\d{2,3}\s*(?:kg|kgs|kilograms?|lbs?|pounds?)\s*(?:goal|target|to lose|to reach)\b/,
];

/**
 * Two normalized forms: `plain` keeps digits intact (needed by contact-info,
 * URL, and teen body-metric patterns); `leet` additionally maps common
 * leetspeak/homoglyph evasions to letters for word-based patterns. Mapping
 * digits in a single form would destroy the numbers body-metric and phone
 * patterns need to match.
 */
function normalizePlain(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u200b-\u200f\ufeff]/g, '')
    .replace(/[^a-z0-9@+.:/\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeLeet(plain: string): string {
  const leet: Record<string, string> = {
    '0': 'o',
    '1': 'i',
    '3': 'e',
    '4': 'a',
    '5': 's',
    '7': 't',
    '@': 'a',
    '$': 's',
    '!': 'i',
  };
  return plain.replace(/[0-9@$!]/g, (ch) => leet[ch] ?? ch);
}

export function checkNormalizedContentSafety(
  text: string,
  opts?: { isTeenSegment?: boolean },
): ContentSafetyCheckResult {
  const trimmed = text.trim();
  if (!trimmed) {
    return { allowed: false, reason: 'Content cannot be empty.' };
  }
  const plain = normalizePlain(trimmed);
  const leet = normalizeLeet(plain);
  const match = (patterns: readonly RegExp[], text: string): boolean => patterns.some((p) => p.test(text));

  if (match(CONTACT_INFO_PATTERNS, plain)) {
    return {
      allowed: false,
      category: 'contact_info',
      reason: 'Personal or contact information is not allowed in Community posts or comments.',
    };
  }
  if (match(URL_PATTERNS, plain)) {
    return {
      allowed: false,
      category: 'url',
      reason: 'Links are not allowed in Community posts or comments.',
    };
  }
  if (match(SELF_HARM_PATTERNS, leet)) {
    return {
      allowed: false,
      category: 'self_harm',
      reason:
        'This content mentions self-harm. If you are struggling, call or text 988 (US Suicide & Crisis Lifeline) or text HOME to 741741. If you are in immediate danger, call 911.',
    };
  }
  if (match(EATING_DISORDER_PATTERNS, leet)) {
    return {
      allowed: false,
      category: 'eating_disorder',
      reason:
        'Content promoting eating disorders is not allowed. If you are struggling, call or text 988 (US Suicide & Crisis Lifeline) or text HOME to 741741.',
    };
  }
  if (match(SEXUAL_PATTERNS, leet)) {
    return {
      allowed: false,
      category: 'sexual',
      reason: 'Sexual content is not allowed in Community posts or comments.',
    };
  }
  if (opts?.isTeenSegment === true && match(TEEN_BODY_METRIC_PATTERNS, plain)) {
    return {
      allowed: false,
      category: 'teen_body_metric',
      reason: 'Body weight, measurements, and calorie numbers are not allowed in the Teen Community.',
    };
  }
  for (const pattern of DISALLOWED_ABUSE_PATTERNS) {
    if (pattern.test(trimmed)) {
      return {
        allowed: false,
        category: 'spam',
        reason: 'Content triggered automated spam/abuse filtering. Please revise and try again.',
      };
    }
  }
  return { allowed: true };
}

export function checkCommunityContentModeration(text: string): { allowed: boolean; reason?: string } {
  const res = checkNormalizedContentSafety(text);
  return res.allowed ? { allowed: true } : { allowed: false, reason: res.reason };
}

/* -------------------------------------------------------------------------- */
/* Display-name / handle safety (PR 3 review item 7)                          */
/* -------------------------------------------------------------------------- */

/**
 * Reserved nicknames: names that impersonate Vossan AI staff or claim
 * official status. A display name or handle whose first token is one of
 * these is rejected (e.g. `admin`, `Admin-Joe`, `vossan official`).
 */
export const RESERVED_COMMUNITY_NAMES = ['admin', 'moderator', 'vossan', 'official'] as const;

const NICKNAME_EMAIL_PATTERN = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/;
const NICKNAME_URL_PATTERN = /https?:\/\/[^\s]+|www\.[a-z0-9-]+\.[a-z]{2,}|\b[a-z0-9-]+\.(?:com|net|org|io|gg|me|link|xyz|top|click)\b/;
const NICKNAME_PHONE_PATTERN = /\+?\d[\d\s().-]{6,}\d/;
const NICKNAME_MENTION_PATTERN = /@[a-z0-9_.-]{2,}/;

function normalizeNickname(raw: string): string {
  return raw.normalize('NFKC').trim().toLowerCase().replace(/^@+/, '');
}

function checkNicknameSafety(raw: string, kind: 'display name' | 'handle'): { allowed: boolean; reason?: string } {
  const normalized = normalizeNickname(raw);
  if (!normalized) {
    return { allowed: false, reason: `A ${kind} must not be empty.` };
  }
  const firstToken = normalized.split(/[^a-z0-9]+/).filter(Boolean)[0] ?? '';
  if ((RESERVED_COMMUNITY_NAMES as readonly string[]).includes(firstToken)) {
    return {
      allowed: false,
      reason: `${kind === 'display name' ? 'Display names' : 'Handles'} starting with "${firstToken}" are reserved for Vossan AI staff. Choose a different ${kind}.`,
    };
  }
  if (NICKNAME_EMAIL_PATTERN.test(normalized)) {
    return { allowed: false, reason: `A ${kind} must not contain an email address.` };
  }
  if (NICKNAME_URL_PATTERN.test(normalized)) {
    return { allowed: false, reason: `A ${kind} must not contain a URL or domain.` };
  }
  if (NICKNAME_PHONE_PATTERN.test(normalized)) {
    return { allowed: false, reason: `A ${kind} must not contain a phone number.` };
  }
  if (NICKNAME_MENTION_PATTERN.test(normalized)) {
    return { allowed: false, reason: `A ${kind} must not contain an @handle.` };
  }
  return { allowed: true };
}

/** Reserved-nickname + contact-info safety filter for display names. */
export function validateDisplayNameSafety(displayName: string): { allowed: boolean; reason?: string } {
  return checkNicknameSafety(displayName, 'display name');
}

/** Reserved-nickname + contact-info safety filter for handles. */
export function validateHandleSafety(handle: string): { allowed: boolean; reason?: string } {
  return checkNicknameSafety(handle, 'handle');
}

/**
 * Validates an incoming XP ledger sync mutation payload before allowing it into
 * the server-side `xp_ledger_entries` mirror used by the leaderboard.
 */
export function validateXpLedgerSyncPayload(
  payload: Record<string, unknown> | undefined,
): { valid: boolean; error?: string; normalized?: XPRewardRecord } {
  if (!payload || typeof payload !== 'object') {
    return { valid: false, error: 'Missing XP ledger payload.' };
  }
  const id = typeof payload.id === 'string' ? payload.id.trim() : '';
  const idempotencyKey = typeof payload.idempotencyKey === 'string' ? payload.idempotencyKey.trim() : '';
  const sourceType = typeof payload.sourceType === 'string' ? payload.sourceType.trim() : '';
  const sourceEntityId = typeof payload.sourceEntityId === 'string' ? payload.sourceEntityId.trim() : '';
  const sessionDayId = typeof payload.sessionDayId === 'string' ? payload.sessionDayId.trim() : '';
  const xpAmount = typeof payload.xpAmount === 'number' ? payload.xpAmount : NaN;
  const status = payload.status;
  const createdAt = typeof payload.createdAt === 'string' ? payload.createdAt : '';

  if (!id || !idempotencyKey || !sourceType || !sourceEntityId) {
    return { valid: false, error: 'XP ledger entry missing required identity fields.' };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(sessionDayId)) {
    return { valid: false, error: 'Invalid sessionDayId format.' };
  }
  if (!Number.isInteger(xpAmount) || xpAmount < 0 || xpAmount > PREMIUM_VALIDATION_LIMITS.maxSingleXpRewardAmount) {
    return {
      valid: false,
      error: `xpAmount must be an integer between 0 and ${PREMIUM_VALIDATION_LIMITS.maxSingleXpRewardAmount}.`,
    };
  }
  if (status !== 'pending' && status !== 'committed' && status !== 'reversed') {
    return { valid: false, error: 'Invalid XP reward status.' };
  }
  if (!createdAt || Number.isNaN(Date.parse(createdAt))) {
    return { valid: false, error: 'Invalid createdAt timestamp.' };
  }

  return {
    valid: true,
    normalized: {
      id,
      idempotencyKey,
      sourceType: sourceType as XPRewardRecord['sourceType'],
      sourceEntityId,
      sessionDayId,
      xpAmount,
      status,
      label: typeof payload.label === 'string' ? payload.label.slice(0, 160) : '',
      reversible: Boolean(payload.reversible),
      createdAt,
      updatedAt: typeof payload.updatedAt === 'string' ? payload.updatedAt : createdAt,
      committedAt: typeof payload.committedAt === 'string' ? payload.committedAt : undefined,
      reversedAt: typeof payload.reversedAt === 'string' ? payload.reversedAt : undefined,
      closingRunId: typeof payload.closingRunId === 'string' ? payload.closingRunId : undefined,
    },
  };
}

/**
 * Helper to determine if a sync mutation represents a day_session record stored under xp_ledger_entry
 * or a standard XPRewardRecord.
 */
export function isDaySessionSyncEntityId(entityId: string): boolean {
  return entityId.startsWith('day_session:');
}

export type SyncPushMutation = SyncMutationEnvelope<Record<string, unknown>>;
