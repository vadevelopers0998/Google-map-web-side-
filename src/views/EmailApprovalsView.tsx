import React, { useMemo, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Edit3,
  Loader2,
  MailCheck,
  ShieldAlert,
  Trash2,
  XCircle,
} from 'lucide-react';
import { GoogleSignInButton } from '../components/GoogleSignInButton.tsx';
import {
  addSuppressionEntry,
  createEmailApproval,
  deleteEmailDraft,
  recordEmailSendResult,
  removeSuppressionEntry,
  updateEmailDraft,
} from '../lib/firestoreStore.ts';
import type {
  BusinessLead,
  EmailDraft,
  EmailLog,
  SuppressionEntry,
} from '../types/domain.ts';

interface EmailApprovalsViewProps {
  userId: string;
  drafts: EmailDraft[];
  leads: BusinessLead[];
  logs: EmailLog[];
  suppressionList: SuppressionEntry[];
  gmailToken: string | null;
  onReconnectGmail: () => Promise<void>;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const EmailApprovalsView: React.FC<EmailApprovalsViewProps> = ({
  userId,
  drafts,
  leads,
  logs,
  suppressionList,
  gmailToken,
  onReconnectGmail,
  onNotify,
}) => {
  const [tab, setTab] = useState<'queue' | 'suppression'>('queue');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editRecipient, setEditRecipient] = useState('');
  const [editSubject, setEditSubject] = useState('');
  const [editBody, setEditBody] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // Explicit confirmation modal state
  const [confirmDraft, setConfirmDraft] = useState<EmailDraft | null>(null);
  const [sending, setSending] = useState(false);

  // Suppression form state
  const [supEmail, setSupEmail] = useState('');
  const [supBusiness, setSupBusiness] = useState('');
  const [supReason, setSupReason] = useState('Unsubscribe request');
  const [addingSup, setAddingSup] = useState(false);

  const suppressionSet = useMemo(() => {
    const s = new Set<string>();
    suppressionList.forEach((entry) => s.add(entry.email.toLowerCase()));
    return s;
  }, [suppressionList]);

  const queueDrafts = useMemo(
    () => drafts.filter((d) => d.status !== 'sent'),
    [drafts]
  );

  const sentDraftCount = useMemo(
    () => drafts.filter((d) => d.status === 'sent').length,
    [drafts]
  );

  const startEditing = (draft: EmailDraft) => {
    setEditingId(draft.id);
    setEditRecipient(draft.recipientEmail);
    setEditSubject(draft.subject);
    setEditBody(draft.body);
  };

  const handleSaveEdit = async (draft: EmailDraft) => {
    if (!editSubject.trim() || !editBody.trim()) {
      onNotify('error', 'Subject and body cannot be empty.');
      return;
    }
    setSavingEdit(true);
    try {
      await updateEmailDraft(userId, draft.id, {
        recipientEmail: editRecipient.trim().toLowerCase(),
        subject: editSubject.trim(),
        body: editBody.trim(),
        emailType: draft.emailType,
        status: 'pending_approval',
      });
      setEditingId(null);
      onNotify('success', 'Draft updated and queued for approval.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to update draft.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleReject = async (draft: EmailDraft) => {
    if (!EMAIL_REGEX.test(draft.recipientEmail.trim())) {
      onNotify(
        'error',
        'Use Delete Draft to remove drafts without a valid recipient email.'
      );
      return;
    }
    try {
      await createEmailApproval(userId, draft, 'rejected');
      onNotify('success', `Rejected draft for ${draft.businessName}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to reject draft.');
    }
  };

  const handleDelete = async (draft: EmailDraft) => {
    try {
      await deleteEmailDraft(userId, draft.id);
      onNotify('success', 'Draft deleted.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to delete draft.');
    }
  };

  const openConfirmModal = (draft: EmailDraft) => {
    const recipient = draft.recipientEmail.trim().toLowerCase();
    if (!EMAIL_REGEX.test(recipient)) {
      onNotify('error', 'Please edit the draft and enter a valid recipient email first.');
      return;
    }
    if (suppressionSet.has(recipient)) {
      onNotify('error', `${recipient} is in your Suppression List and cannot be emailed.`);
      return;
    }
    const alreadySentSameDraft = logs.some(
      (l) => l.draftId === draft.id && l.sendResult === 'sent'
    );
    if (alreadySentSameDraft || draft.status === 'sent') {
      onNotify('error', 'This draft has already been sent.');
      return;
    }
    const recentSentSameRecipient = logs.some(
      (l) =>
        l.recipientEmail.toLowerCase() === recipient &&
        l.sendResult === 'sent' &&
        draft.emailType === 'initial'
    );
    if (recentSentSameRecipient) {
      onNotify(
        'error',
        `An initial email was already sent to ${recipient}. Use a follow-up draft if appropriate.`
      );
      return;
    }
    setConfirmDraft(draft);
  };

  const handleConfirmAndSend = async () => {
    if (!confirmDraft) return;
    if (!gmailToken) {
      onNotify('error', 'Connect Google Sign-In with Gmail permission before sending.');
      return;
    }

    setSending(true);
    let approvalId = '';
    try {
      approvalId = await createEmailApproval(userId, confirmDraft, 'approved');
      const response = await fetch('/api/gmail/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${gmailToken}`,
        },
        body: JSON.stringify({
          approvalConfirmed: true,
          approvalId,
          recipientEmail: confirmDraft.recipientEmail.trim().toLowerCase(),
          subject: confirmDraft.subject.trim(),
          body: confirmDraft.body,
        }),
      });
      const data = await response.json().catch(() => ({}));
      const matchedLead = leads.find((l) => l.id === confirmDraft.businessId);

      if (!response.ok) {
        await recordEmailSendResult(userId, {
          draft: confirmDraft,
          approvalId,
          gmailMessageId: '',
          sendResult: 'failed',
          errorMessage: data?.error || `HTTP ${response.status}`,
          lead: matchedLead,
        });
        throw new Error(data?.error || 'Gmail API refused to send the email.');
      }

      await recordEmailSendResult(userId, {
        draft: confirmDraft,
        approvalId,
        gmailMessageId: String(data.gmailMessageId || ''),
        sendResult: 'sent',
        lead: matchedLead,
      });

      setConfirmDraft(null);
      onNotify('success', `Email sent via Gmail to ${confirmDraft.recipientEmail}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to send email.');
    } finally {
      setSending(false);
    }
  };

  const handleAddSuppression = async (e: React.FormEvent) => {
    e.preventDefault();
    const email = supEmail.trim().toLowerCase();
    if (!EMAIL_REGEX.test(email)) {
      onNotify('error', 'Enter a valid email address.');
      return;
    }
    if (suppressionSet.has(email)) {
      onNotify('error', 'This email is already on the suppression list.');
      return;
    }
    setAddingSup(true);
    try {
      await addSuppressionEntry(userId, email, supBusiness.trim(), supReason.trim() || 'Opted out');
      setSupEmail('');
      setSupBusiness('');
      onNotify('success', `${email} added to suppression list.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to add suppression entry.');
    } finally {
      setAddingSup(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#F8FAFC]">
            Email Approvals
          </h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Human-in-the-loop outreach gate. Every email must be explicitly reviewed and approved before Gmail sends it.
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-[#111827] border border-slate-800 rounded-xl shrink-0">
          <button
            type="button"
            onClick={() => setTab('queue')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'queue'
                ? 'bg-[#8B5CF6] text-white'
                : 'text-[#94A3B8] hover:text-[#F8FAFC]'
            }`}
          >
            Approval Queue ({queueDrafts.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('suppression')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'suppression'
                ? 'bg-[#8B5CF6] text-white'
                : 'text-[#94A3B8] hover:text-[#F8FAFC]'
            }`}
          >
            Suppression List ({suppressionList.length})
          </button>
        </div>
      </div>

      {!gmailToken && tab === 'queue' && (
        <div className="bg-[#111827] border border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-medium text-[#F8FAFC]">
                Gmail Send Session Needed
              </p>
              <p className="text-xs text-[#94A3B8] mt-0.5">
                Your Firebase login is active, and you can connect Google Gmail permission when ready to send an approved email.
              </p>
            </div>
          </div>
          <GoogleSignInButton onClick={onReconnectGmail} label="Connect Gmail Send" />
        </div>
      )}

      {tab === 'queue' && (
        <div className="space-y-4">
          {queueDrafts.length === 0 ? (
            <div className="bg-[#111827] border border-slate-800/80 rounded-2xl p-10 text-center space-y-2">
              <MailCheck className="w-7 h-7 text-[#22C55E] mx-auto" />
              <p className="text-base font-medium text-[#F8FAFC]">
                No drafts awaiting approval
              </p>
              <p className="text-xs text-[#94A3B8]">
                Draft personalized emails in AI Email Studio ({sentDraftCount} email{sentDraftCount === 1 ? '' : 's'} already sent).
              </p>
            </div>
          ) : (
            queueDrafts.map((draft) => {
              const isEditing = editingId === draft.id;
              const suppressed =
                Boolean(draft.recipientEmail) &&
                suppressionSet.has(draft.recipientEmail.toLowerCase());

              return (
                <div
                  key={draft.id}
                  className="bg-[#111827] border border-slate-800/80 rounded-2xl p-5 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2.5">
                        <h2 className="text-base font-semibold text-[#F8FAFC]">
                          {draft.businessName}
                        </h2>
                        <span className="text-xs font-mono text-[#A78BFA]">
                          {draft.emailType.replace('_', ' ')}
                        </span>
                        <span className="text-xs text-[#94A3B8]">
                          · {draft.status.replace('_', ' ')}
                        </span>
                      </div>
                      <p className="text-xs text-[#94A3B8] mt-1">
                        To:{' '}
                        <span className="text-[#F8FAFC]">
                          {draft.recipientEmail || 'Missing recipient email — edit before approving'}
                        </span>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {!isEditing && (
                        <button
                          type="button"
                          onClick={() => startEditing(draft)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-[#F8FAFC]"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                      )}
                      {draft.status !== 'rejected' && (
                        <button
                          type="button"
                          onClick={() => handleReject(draft)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-700 hover:bg-slate-800 text-xs font-medium text-[#94A3B8] hover:text-amber-300"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Reject</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDelete(draft)}
                        className="p-1.5 rounded-xl text-[#94A3B8] hover:text-rose-400 hover:bg-slate-800"
                        title="Delete Draft"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openConfirmModal(draft)}
                        disabled={suppressed || isEditing}
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] disabled:opacity-40 text-xs font-semibold text-slate-950"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Approve &amp; Send</span>
                      </button>
                    </div>
                  </div>

                  {suppressed && (
                    <p className="text-xs text-rose-400">
                      Blocked: {draft.recipientEmail} is on your Opt-Out Suppression List.
                    </p>
                  )}

                  {isEditing ? (
                    <div className="space-y-3 pt-2 border-t border-slate-800">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs text-[#94A3B8] mb-1">
                            Recipient Email
                          </label>
                          <input
                            type="email"
                            value={editRecipient}
                            onChange={(e) => setEditRecipient(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl bg-[#080B16] border border-slate-800 text-xs text-[#F8FAFC]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-[#94A3B8] mb-1">Subject</label>
                          <input
                            type="text"
                            value={editSubject}
                            onChange={(e) => setEditSubject(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl bg-[#080B16] border border-slate-800 text-xs text-[#F8FAFC]"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs text-[#94A3B8] mb-1">Body</label>
                        <textarea
                          rows={8}
                          value={editBody}
                          onChange={(e) => setEditBody(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B16] border border-slate-800 text-sm text-[#F8FAFC]"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleSaveEdit(draft)}
                          disabled={savingEdit}
                          className="px-4 py-2 rounded-xl bg-[#8B5CF6] hover:bg-[#7C3AED] text-xs font-medium text-white"
                        >
                          {savingEdit ? 'Saving...' : 'Save Changes'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="px-3 py-2 rounded-xl text-xs text-[#94A3B8] hover:text-white"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl bg-[#080B16] border border-slate-800/80 p-4 space-y-2">
                      <p className="text-xs font-semibold text-[#F8FAFC]">
                        Subject: {draft.subject}
                      </p>
                      <p className="text-xs text-[#94A3B8] whitespace-pre-wrap leading-relaxed">
                        {draft.body}
                      </p>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {tab === 'suppression' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleAddSuppression}
            className="lg:col-span-5 bg-[#111827] border border-slate-800/80 rounded-2xl p-5 space-y-4 self-start"
          >
            <h2 className="text-sm font-semibold text-[#F8FAFC]">
              Add Opted-Out / Do-Not-Email Address
            </h2>
            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">Email Address *</label>
              <input
                type="email"
                required
                value={supEmail}
                onChange={(e) => setSupEmail(e.target.value)}
                placeholder="contact@business.in"
                className="w-full px-3.5 py-2 rounded-xl bg-[#080B16] border border-slate-800 text-sm text-[#F8FAFC]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">Business Name</label>
              <input
                type="text"
                value={supBusiness}
                onChange={(e) => setSupBusiness(e.target.value)}
                placeholder="Optional business name"
                className="w-full px-3.5 py-2 rounded-xl bg-[#080B16] border border-slate-800 text-sm text-[#F8FAFC]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">Reason *</label>
              <input
                type="text"
                required
                value={supReason}
                onChange={(e) => setSupReason(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl bg-[#080B16] border border-slate-800 text-sm text-[#F8FAFC]"
              />
            </div>
            <button
              type="submit"
              disabled={addingSup}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-medium text-white"
            >
              <Ban className="w-3.5 h-3.5" />
              <span>{addingSup ? 'Adding...' : 'Add to Suppression List'}</span>
            </button>
          </form>

          <div className="lg:col-span-7 bg-[#111827] border border-slate-800/80 rounded-2xl p-5">
            <h2 className="text-sm font-semibold text-[#F8FAFC] mb-4">
              Suppressed Email Addresses ({suppressionList.length})
            </h2>
            {suppressionList.length === 0 ? (
              <p className="text-xs text-[#94A3B8]">
                No addresses have been suppressed yet. Any recipient who opts out is blocked from future outreach here.
              </p>
            ) : (
              <div className="divide-y divide-slate-800/70">
                {suppressionList.map((entry) => (
                  <div
                    key={entry.id}
                    className="py-3 flex items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <p className="font-medium text-[#F8FAFC]">{entry.email}</p>
                      <p className="text-[#94A3B8] mt-0.5">
                        {entry.businessName ? `${entry.businessName} · ` : ''}
                        {entry.reason}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeSuppressionEntry(userId, entry.id)}
                      className="text-xs text-[#94A3B8] hover:text-rose-400"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Explicit Send Confirmation Modal */}
      {confirmDraft && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#111827] border border-slate-700 rounded-2xl max-w-xl w-full p-6 space-y-4 shadow-2xl">
            <h3 className="text-lg font-semibold text-[#F8FAFC]">
              Confirm &amp; Send via Gmail
            </h3>
            <p className="text-xs text-[#94A3B8]">
              Review the final recipient, subject, and message below. Clicking Send Approved Email will deliver this single email immediately from your connected Gmail account.
            </p>

            <div className="rounded-xl bg-[#080B16] border border-slate-800 p-4 space-y-2 text-xs">
              <p className="text-[#94A3B8]">
                To: <span className="text-[#F8FAFC] font-medium">{confirmDraft.recipientEmail}</span>
              </p>
              <p className="text-[#94A3B8]">
                Subject: <span className="text-[#F8FAFC] font-medium">{confirmDraft.subject}</span>
              </p>
              <div className="pt-2 border-t border-slate-800 text-[#F8FAFC] whitespace-pre-wrap max-h-56 overflow-y-auto leading-relaxed">
                {confirmDraft.body}
              </div>
            </div>

            {!gmailToken && (
              <div className="p-3 rounded-xl bg-amber-950/30 border border-amber-800/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <span className="text-xs text-amber-200">
                  Connect Google Gmail permission to send this email.
                </span>
                <GoogleSignInButton onClick={onReconnectGmail} label="Authorize Gmail" />
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDraft(null)}
                disabled={sending}
                className="px-4 py-2 rounded-xl text-xs font-medium text-[#94A3B8] hover:text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmAndSend}
                disabled={sending || !gmailToken}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] disabled:opacity-50 text-xs font-semibold text-slate-950"
              >
                {sending ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                <span>{sending ? 'Sending via Gmail...' : 'Approve & Send Email'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
