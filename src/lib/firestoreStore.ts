import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase.ts';
import {
  FIELD_LIMITS,
  type ActivityItem,
  type BusinessContact,
  type BusinessLead,
  type EmailApproval,
  type EmailDraft,
  type EmailLog,
  type EmailStatus,
  type FollowUpStatus,
  type InterestedClient,
  type LeadAnalysis,
  type LeadStatus,
  type ReplyStatus,
  type SuppressionEntry,
  type UserSettings,
  type WebsiteStatus,
} from '../types/domain.ts';

function makeId(prefix: string): string {
  const randomPart =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}_${Date.now().toString(36)}_${randomPart}`;
}

function clamp(value: string | undefined | null, maxLen: number): string {
  return (value ?? '').trim().slice(0, maxLen);
}

function timestampToMs(val: unknown): number {
  if (!val) return 0;
  if (val instanceof Date) return val.getTime();
  if (
    typeof val === 'object' &&
    val !== null &&
    'toMillis' in val &&
    typeof (val as { toMillis: () => number }).toMillis === 'function'
  ) {
    return (val as { toMillis: () => number }).toMillis();
  }
  return 0;
}

export function subscribeUserWorkspace(
  userId: string,
  callbacks: {
    onSettings: (settings: UserSettings | null) => void;
    onBusinesses: (businesses: BusinessLead[]) => void;
    onContacts: (contacts: BusinessContact[]) => void;
    onAnalyses: (analyses: LeadAnalysis[]) => void;
    onDrafts: (drafts: EmailDraft[]) => void;
    onApprovals: (approvals: EmailApproval[]) => void;
    onLogs: (logs: EmailLog[]) => void;
    onSuppression: (entries: SuppressionEntry[]) => void;
    onInterested: (clients: InterestedClient[]) => void;
    onActivities: (activities: ActivityItem[]) => void;
    onError: (err: Error) => void;
  }
): () => void {
  const unsubs: Unsubscribe[] = [];

  const settingsPath = `users/${userId}/settings/profile`;
  unsubs.push(
    onSnapshot(
      doc(db, 'users', userId, 'settings', 'profile'),
      (snap) => {
        callbacks.onSettings(snap.exists() ? (snap.data() as UserSettings) : null);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.GET, settingsPath);
        } catch (wrapped) {
          callbacks.onError(wrapped as Error);
        }
      }
    )
  );

  const watchCol = <T extends Record<string, unknown>>(
    colName: string,
    handler: (items: T[]) => void,
    orderField = 'createdAt'
  ) => {
    const colPath = `users/${userId}/${colName}`;
    const q = query(
      collection(db, 'users', userId, colName),
      where('ownerId', '==', userId)
    );
    unsubs.push(
      onSnapshot(
        q,
        (snap) => {
          const items = snap.docs
            .map((d) => ({ id: d.id, ...d.data() }) as unknown as T)
            .sort((a, b) => timestampToMs(b[orderField]) - timestampToMs(a[orderField]));
          handler(items);
        },
        (err) => {
          try {
            handleFirestoreError(err, OperationType.LIST, colPath);
          } catch (wrapped) {
            callbacks.onError(wrapped as Error);
          }
        }
      )
    );
  };

  watchCol<BusinessLead & Record<string, unknown>>('businesses', callbacks.onBusinesses);
  watchCol<BusinessContact & Record<string, unknown>>('contacts', callbacks.onContacts);
  watchCol<LeadAnalysis & Record<string, unknown>>('analyses', callbacks.onAnalyses);
  watchCol<EmailDraft & Record<string, unknown>>('emailDrafts', callbacks.onDrafts, 'updatedAt');
  watchCol<EmailApproval & Record<string, unknown>>('emailApprovals', callbacks.onApprovals);
  watchCol<EmailLog & Record<string, unknown>>('emailLogs', callbacks.onLogs);
  watchCol<SuppressionEntry & Record<string, unknown>>('suppressionList', callbacks.onSuppression);
  watchCol<InterestedClient & Record<string, unknown>>(
    'interestedClients',
    callbacks.onInterested,
    'updatedAt'
  );
  watchCol<ActivityItem & Record<string, unknown>>('activities', callbacks.onActivities);

  return () => {
    unsubs.forEach((u) => u());
  };
}

export async function logActivity(
  userId: string,
  payload: {
    type: ActivityItem['type'];
    title: string;
    description: string;
    businessId?: string;
  }
): Promise<void> {
  const id = makeId('act');
  const path = `users/${userId}/activities/${id}`;
  try {
    await setDoc(doc(db, 'users', userId, 'activities', id), {
      ownerId: userId,
      type: payload.type,
      title: clamp(payload.title, 160) || 'Workspace activity',
      description: clamp(payload.description, 500) || 'Action recorded',
      businessId: clamp(payload.businessId, 128),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function saveUserSettings(
  userId: string,
  data: Omit<UserSettings, 'ownerId' | 'createdAt' | 'updatedAt'>,
  isExisting: boolean
): Promise<void> {
  const path = `users/${userId}/settings/profile`;
  const ref = doc(db, 'users', userId, 'settings', 'profile');
  const payload = {
    name: clamp(data.name, FIELD_LIMITS.NAME_MAX),
    businessName: clamp(data.businessName, FIELD_LIMITS.NAME_MAX),
    email: clamp(data.email, FIELD_LIMITS.EMAIL_MAX),
    phone: clamp(data.phone, FIELD_LIMITS.PHONE_MAX),
    portfolioUrl: clamp(data.portfolioUrl, FIELD_LIMITS.URL_MAX),
    websiteUrl: clamp(data.websiteUrl, FIELD_LIMITS.URL_MAX),
    services: data.services.slice(0, FIELD_LIMITS.SERVICES_MAX_ITEMS).map((s) => clamp(s, 80)),
    startingPrice: clamp(data.startingPrice, 80),
    preferredLanguage: clamp(data.preferredLanguage, 40) || 'English',
    preferredEmailTone: clamp(data.preferredEmailTone, 60) || 'Friendly & Professional',
    aiModel: clamp(data.aiModel, 80) || 'gemini-4-hydrogen',
    updatedAt: serverTimestamp(),
  };

  try {
    if (isExisting) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, {
        ownerId: userId,
        ...payload,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, isExisting ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function saveBusinessesBatch(
  userId: string,
  existingLeads: BusinessLead[],
  candidates: Array<{
    name: string;
    category: string;
    city: string;
    address: string;
    phone: string;
    websiteUrl: string;
    websiteStatus: WebsiteStatus;
    placeId?: string;
    googleMapsUri?: string;
    discoverySource: BusinessLead['discoverySource'];
    primaryEmail?: string;
    emailStatus?: EmailStatus;
    notes?: string;
    rating?: number | null;
    userRatingCount?: number | null;
  }>
): Promise<{ savedCount: number; skippedDuplicates: number }> {
  const existingPlaceIds = new Set(
    existingLeads.map((b) => b.placeId).filter((id) => id.length > 0)
  );
  const existingKeys = new Set(
    existingLeads.map((b) => `${b.name.toLowerCase().trim()}::${b.city.toLowerCase().trim()}`)
  );

  const toInsert = candidates.filter((c) => {
    const key = `${c.name.toLowerCase().trim()}::${c.city.toLowerCase().trim()}`;
    if (c.placeId && existingPlaceIds.has(c.placeId)) return false;
    if (existingKeys.has(key)) return false;
    existingKeys.add(key);
    if (c.placeId) existingPlaceIds.add(c.placeId);
    return true;
  });

  if (toInsert.length === 0) {
    return { savedCount: 0, skippedDuplicates: candidates.length };
  }

  // Firestore batch limit is 500 writes
  const chunks: typeof toInsert[] = [];
  for (let i = 0; i < toInsert.length; i += 400) {
    chunks.push(toInsert.slice(i, i + 400));
  }

  try {
    for (const chunk of chunks) {
      const batch = writeBatch(db);
      for (const item of chunk) {
        const id = makeId('biz');
        const ref = doc(db, 'users', userId, 'businesses', id);
        batch.set(ref, {
          ownerId: userId,
          name: clamp(item.name, FIELD_LIMITS.NAME_MAX) || 'Unnamed Business',
          category: clamp(item.category, FIELD_LIMITS.CATEGORY_MAX) || 'Other businesses',
          city: clamp(item.city, FIELD_LIMITS.CITY_MAX) || 'Maharashtra',
          address: clamp(item.address, FIELD_LIMITS.ADDRESS_MAX),
          phone: clamp(item.phone, FIELD_LIMITS.PHONE_MAX),
          websiteUrl: clamp(item.websiteUrl, FIELD_LIMITS.URL_MAX),
          websiteStatus: item.websiteStatus,
          websiteCheckNotes: '',
          placeId: clamp(item.placeId, 200),
          googleMapsUri: clamp(item.googleMapsUri, FIELD_LIMITS.URL_MAX),
          discoverySource: item.discoverySource,
          leadStatus: 'New',
          notes: clamp(item.notes, FIELD_LIMITS.NOTES_MAX),
          aiOpportunityScore: null,
          emailStatus: item.emailStatus || (item.primaryEmail ? 'Found but unverified' : 'Not found'),
          primaryEmail: clamp(item.primaryEmail, FIELD_LIMITS.EMAIL_MAX).toLowerCase(),
          rating: item.rating ?? null,
          userRatingCount: item.userRatingCount ?? null,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }

    const sourceLabel = toInsert[0]?.discoverySource === 'CSV Import' ? 'csv_import' : 'discovery';
    await logActivity(userId, {
      type: sourceLabel,
      title: `Saved ${toInsert.length} business lead${toInsert.length === 1 ? '' : 's'}`,
      description: `Added via ${toInsert[0]?.discoverySource || 'Discovery'}${
        candidates.length - toInsert.length > 0
          ? ` (${candidates.length - toInsert.length} duplicate(s) skipped)`
          : ''
      }.`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${userId}/businesses`);
  }

  return {
    savedCount: toInsert.length,
    skippedDuplicates: candidates.length - toInsert.length,
  };
}

export async function updateBusinessWebsiteResult(
  userId: string,
  businessId: string,
  data: {
    websiteUrl: string;
    websiteStatus: WebsiteStatus;
    websiteCheckNotes: string;
  }
): Promise<void> {
  const path = `users/${userId}/businesses/${businessId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'businesses', businessId), {
      websiteUrl: clamp(data.websiteUrl, FIELD_LIMITS.URL_MAX),
      websiteStatus: data.websiteStatus,
      websiteCheckNotes: clamp(data.websiteCheckNotes, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateBusinessPrimaryContact(
  userId: string,
  businessId: string,
  data: {
    primaryEmail: string;
    emailStatus: EmailStatus;
    phone: string;
  }
): Promise<void> {
  const path = `users/${userId}/businesses/${businessId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'businesses', businessId), {
      primaryEmail: clamp(data.primaryEmail, FIELD_LIMITS.EMAIL_MAX).toLowerCase(),
      emailStatus: data.emailStatus,
      phone: clamp(data.phone, FIELD_LIMITS.PHONE_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateBusinessStatusAndNotes(
  userId: string,
  businessId: string,
  updates: {
    leadStatus: LeadStatus;
    notes: string;
    primaryEmail: string;
    emailStatus: EmailStatus;
    websiteUrl: string;
    websiteStatus: WebsiteStatus;
  }
): Promise<void> {
  const path = `users/${userId}/businesses/${businessId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'businesses', businessId), {
      leadStatus: updates.leadStatus,
      notes: clamp(updates.notes, FIELD_LIMITS.NOTES_MAX),
      primaryEmail: clamp(updates.primaryEmail, FIELD_LIMITS.EMAIL_MAX).toLowerCase(),
      emailStatus: updates.emailStatus,
      websiteUrl: clamp(updates.websiteUrl, FIELD_LIMITS.URL_MAX),
      websiteStatus: updates.websiteStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteBusinessLead(userId: string, businessId: string): Promise<void> {
  const path = `users/${userId}/businesses/${businessId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'businesses', businessId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function addBusinessContact(
  userId: string,
  contact: Omit<BusinessContact, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  const id = makeId('cnt');
  const path = `users/${userId}/contacts/${id}`;
  try {
    await setDoc(doc(db, 'users', userId, 'contacts', id), {
      ownerId: userId,
      businessId: contact.businessId,
      businessName: clamp(contact.businessName, FIELD_LIMITS.NAME_MAX),
      contactPerson: clamp(contact.contactPerson, FIELD_LIMITS.NAME_MAX),
      email: clamp(contact.email, FIELD_LIMITS.EMAIL_MAX).toLowerCase(),
      phone: clamp(contact.phone, FIELD_LIMITS.PHONE_MAX),
      contactPageUrl: clamp(contact.contactPageUrl, FIELD_LIMITS.URL_MAX),
      source: clamp(contact.source, 160) || 'Manual Verification',
      verificationStatus: contact.verificationStatus,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function saveLeadAnalysis(
  userId: string,
  businessId: string,
  businessName: string,
  analysis: Omit<LeadAnalysis, 'id' | 'ownerId' | 'businessId' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  const id = makeId('ana');
  const path = `users/${userId}/analyses/${id}`;
  try {
    await setDoc(doc(db, 'users', userId, 'analyses', id), {
      ownerId: userId,
      businessId,
      opportunityScore: Math.min(100, Math.max(0, Math.round(analysis.opportunityScore))),
      reasons: analysis.reasons.slice(0, FIELD_LIMITS.ARRAY_MAX_ITEMS).map((s) => clamp(s, 300)),
      websiteBenefits: analysis.websiteBenefits.slice(0, FIELD_LIMITS.ARRAY_MAX_ITEMS).map((s) => clamp(s, 300)),
      suggestedWebsiteType: clamp(analysis.suggestedWebsiteType, 160),
      suggestedFeatures: analysis.suggestedFeatures.slice(0, FIELD_LIMITS.ARRAY_MAX_ITEMS).map((s) => clamp(s, 200)),
      customerBenefits: analysis.customerBenefits.slice(0, FIELD_LIMITS.ARRAY_MAX_ITEMS).map((s) => clamp(s, 300)),
      researchSummary: clamp(analysis.researchSummary, 2000),
      modelUsed: clamp(analysis.modelUsed, 80),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await updateDoc(doc(db, 'users', userId, 'businesses', businessId), {
      aiOpportunityScore: Math.min(100, Math.max(0, Math.round(analysis.opportunityScore))),
      leadStatus: analysis.opportunityScore >= 65 ? 'Qualified' : 'New',
      updatedAt: serverTimestamp(),
    });

    await logActivity(userId, {
      type: 'ai_analysis',
      title: `AI opportunity score: ${analysis.opportunityScore}/100`,
      description: `Analyzed ${businessName} — suggested ${analysis.suggestedWebsiteType}.`,
      businessId,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveEmailDraft(
  userId: string,
  draft: Omit<EmailDraft, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = makeId('drf');
  const path = `users/${userId}/emailDrafts/${id}`;
  try {
    await setDoc(doc(db, 'users', userId, 'emailDrafts', id), {
      ownerId: userId,
      businessId: draft.businessId,
      businessName: clamp(draft.businessName, FIELD_LIMITS.NAME_MAX),
      recipientEmail: clamp(draft.recipientEmail, FIELD_LIMITS.EMAIL_MAX).toLowerCase(),
      subject: clamp(draft.subject, FIELD_LIMITS.SUBJECT_MAX),
      body: clamp(draft.body, FIELD_LIMITS.BODY_MAX),
      emailType: draft.emailType,
      status: draft.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await logActivity(userId, {
      type: 'email_draft',
      title: `Saved email draft for ${draft.businessName}`,
      description: `Subject: "${clamp(draft.subject, 120)}" (${draft.status}).`,
      businessId: draft.businessId,
    });

    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateEmailDraft(
  userId: string,
  draftId: string,
  updates: {
    recipientEmail: string;
    subject: string;
    body: string;
    emailType: EmailDraft['emailType'];
    status: EmailDraft['status'];
  }
): Promise<void> {
  const path = `users/${userId}/emailDrafts/${draftId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'emailDrafts', draftId), {
      recipientEmail: clamp(updates.recipientEmail, FIELD_LIMITS.EMAIL_MAX).toLowerCase(),
      subject: clamp(updates.subject, FIELD_LIMITS.SUBJECT_MAX),
      body: clamp(updates.body, FIELD_LIMITS.BODY_MAX),
      emailType: updates.emailType,
      status: updates.status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteEmailDraft(userId: string, draftId: string): Promise<void> {
  const path = `users/${userId}/emailDrafts/${draftId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'emailDrafts', draftId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function createEmailApproval(
  userId: string,
  draft: EmailDraft,
  approvalStatus: 'approved' | 'rejected'
): Promise<string> {
  const approvalId = makeId('apr');
  const path = `users/${userId}/emailApprovals/${approvalId}`;
  try {
    await setDoc(doc(db, 'users', userId, 'emailApprovals', approvalId), {
      ownerId: userId,
      draftId: draft.id,
      businessId: draft.businessId,
      businessName: clamp(draft.businessName, FIELD_LIMITS.NAME_MAX),
      recipientEmail: clamp(draft.recipientEmail, FIELD_LIMITS.EMAIL_MAX).toLowerCase(),
      subject: clamp(draft.subject, FIELD_LIMITS.SUBJECT_MAX),
      body: clamp(draft.body, FIELD_LIMITS.BODY_MAX),
      approvalStatus,
      approvedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await updateDoc(doc(db, 'users', userId, 'emailDrafts', draft.id), {
      status: approvalStatus,
      updatedAt: serverTimestamp(),
    });

    await logActivity(userId, {
      type: approvalStatus === 'approved' ? 'email_approved' : 'email_rejected',
      title: `${approvalStatus === 'approved' ? 'Approved' : 'Rejected'} email for ${draft.businessName}`,
      description: `Recipient: ${draft.recipientEmail}`,
      businessId: draft.businessId,
    });

    return approvalId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function recordEmailSendResult(
  userId: string,
  params: {
    draft: EmailDraft;
    approvalId: string;
    gmailMessageId: string;
    sendResult: 'sent' | 'failed';
    errorMessage?: string;
    lead: BusinessLead | undefined;
  }
): Promise<void> {
  const logId = makeId('log');
  const path = `users/${userId}/emailLogs/${logId}`;
  try {
    await setDoc(doc(db, 'users', userId, 'emailLogs', logId), {
      ownerId: userId,
      draftId: params.draft.id,
      approvalId: params.approvalId,
      businessId: params.draft.businessId,
      businessName: clamp(params.draft.businessName, FIELD_LIMITS.NAME_MAX),
      recipientEmail: clamp(params.draft.recipientEmail, FIELD_LIMITS.EMAIL_MAX).toLowerCase(),
      subject: clamp(params.draft.subject, FIELD_LIMITS.SUBJECT_MAX),
      body: clamp(params.draft.body, FIELD_LIMITS.BODY_MAX),
      gmailMessageId: clamp(params.gmailMessageId, 200),
      sendResult: params.sendResult,
      errorMessage: clamp(params.errorMessage, 500),
      replyStatus: 'No Reply',
      followUpStatus: 'None',
      sentAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (params.sendResult === 'sent') {
      await updateDoc(doc(db, 'users', userId, 'emailDrafts', params.draft.id), {
        status: 'sent',
        updatedAt: serverTimestamp(),
      });

      if (params.lead) {
        await updateDoc(doc(db, 'users', userId, 'businesses', params.draft.businessId), {
          leadStatus: 'Contacted',
          notes: params.lead.notes,
          primaryEmail: params.lead.primaryEmail,
          emailStatus: params.lead.emailStatus,
          websiteUrl: params.lead.websiteUrl,
          websiteStatus: params.lead.websiteStatus,
          updatedAt: serverTimestamp(),
        });
      }

      await logActivity(userId, {
        type: 'email_sent',
        title: `Sent email to ${params.draft.businessName}`,
        description: `Delivered via Gmail (${params.draft.recipientEmail}).`,
        businessId: params.draft.businessId,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateEmailLogTracking(
  userId: string,
  logId: string,
  replyStatus: ReplyStatus,
  followUpStatus: FollowUpStatus
): Promise<void> {
  const path = `users/${userId}/emailLogs/${logId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'emailLogs', logId), {
      replyStatus,
      followUpStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function addSuppressionEntry(
  userId: string,
  email: string,
  businessName: string,
  reason: string
): Promise<void> {
  const id = makeId('sup');
  const path = `users/${userId}/suppressionList/${id}`;
  try {
    await setDoc(doc(db, 'users', userId, 'suppressionList', id), {
      ownerId: userId,
      email: clamp(email, FIELD_LIMITS.EMAIL_MAX).toLowerCase(),
      businessName: clamp(businessName, FIELD_LIMITS.NAME_MAX),
      reason: clamp(reason, 300) || 'Opted out',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logActivity(userId, {
      type: 'suppression_added',
      title: `Added ${email.toLowerCase()} to suppression list`,
      description: clamp(reason, 300) || 'Opted out from outreach',
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function removeSuppressionEntry(userId: string, suppressionId: string): Promise<void> {
  const path = `users/${userId}/suppressionList/${suppressionId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'suppressionList', suppressionId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function upsertInterestedClient(
  userId: string,
  existingId: string | null,
  data: Omit<InterestedClient, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  const id = existingId || makeId('cli');
  const path = `users/${userId}/interestedClients/${id}`;
  const ref = doc(db, 'users', userId, 'interestedClients', id);

  try {
    if (existingId) {
      await updateDoc(ref, {
        contactPerson: clamp(data.contactPerson, FIELD_LIMITS.NAME_MAX),
        email: clamp(data.email, FIELD_LIMITS.EMAIL_MAX).toLowerCase(),
        phone: clamp(data.phone, FIELD_LIMITS.PHONE_MAX),
        projectType: clamp(data.projectType, 160),
        estimatedValue: clamp(data.estimatedValue, 80),
        notes: clamp(data.notes, FIELD_LIMITS.NOTES_MAX),
        nextAction: clamp(data.nextAction, 300),
        clientStatus: data.clientStatus,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: userId,
        businessId: data.businessId,
        businessName: clamp(data.businessName, FIELD_LIMITS.NAME_MAX),
        contactPerson: clamp(data.contactPerson, FIELD_LIMITS.NAME_MAX),
        email: clamp(data.email, FIELD_LIMITS.EMAIL_MAX).toLowerCase(),
        phone: clamp(data.phone, FIELD_LIMITS.PHONE_MAX),
        projectType: clamp(data.projectType, 160),
        estimatedValue: clamp(data.estimatedValue, 80),
        notes: clamp(data.notes, FIELD_LIMITS.NOTES_MAX),
        nextAction: clamp(data.nextAction, 300),
        clientStatus: data.clientStatus,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}
