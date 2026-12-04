import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Eye,
  FileEdit,
  Loader2,
  Send,
  Sparkles,
} from 'lucide-react';
import { saveEmailDraft } from '../lib/firestoreStore.ts';
import {
  AI_MODEL_OPTIONS,
  type BusinessLead,
  type EmailType,
  type LeadAnalysis,
  type SuppressionEntry,
  type UserSettings,
} from '../types/domain.ts';

interface AiEmailStudioViewProps {
  userId: string;
  leads: BusinessLead[];
  analyses: LeadAnalysis[];
  settings: UserSettings | null;
  suppressionList: SuppressionEntry[];
  selectedLeadId: string | null;
  initialEmailType?: EmailType;
  onSelectLead: (leadId: string) => void;
  onGoToApprovals: () => void;
  onGoToSettings: () => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export const AiEmailStudioView: React.FC<AiEmailStudioViewProps> = ({
  userId,
  leads,
  analyses,
  settings,
  suppressionList,
  selectedLeadId,
  initialEmailType = 'initial',
  onSelectLead,
  onGoToApprovals,
  onGoToSettings,
  onNotify,
}) => {
  const activeLeads = useMemo(
    () => leads.filter((l) => l.leadStatus !== 'Archived'),
    [leads]
  );

  const selectedLead = useMemo(
    () => activeLeads.find((l) => l.id === selectedLeadId) || activeLeads[0] || null,
    [activeLeads, selectedLeadId]
  );

  const leadAnalysis = useMemo(
    () => (selectedLead ? analyses.find((a) => a.businessId === selectedLead.id) || null : null),
    [analyses, selectedLead]
  );

  const [emailType, setEmailType] = useState<EmailType>(initialEmailType);
  const [model, setModel] = useState<string>(settings?.aiModel || 'gemini-4-hydrogen');
  const [customNotes, setCustomNotes] = useState('');
  const [recipientEmail, setRecipientEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [previewMode, setPreviewMode] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setEmailType(initialEmailType);
  }, [initialEmailType]);

  useEffect(() => {
    if (settings?.aiModel) {
      setModel(settings.aiModel);
    }
  }, [settings?.aiModel]);

  useEffect(() => {
    if (selectedLead) {
      setRecipientEmail(selectedLead.primaryEmail || '');
    }
  }, [selectedLead]);

  const isSuppressed = useMemo(() => {
    const email = recipientEmail.trim().toLowerCase();
    if (!email) return false;
    return suppressionList.some((s) => s.email.toLowerCase() === email);
  }, [recipientEmail, suppressionList]);

  const settingsIncomplete =
    !settings || !settings.name.trim() || !settings.email.trim();

  const handleGenerate = async () => {
    if (!selectedLead) {
      onNotify('error', 'Select a business lead first.');
      return;
    }
    setGenerating(true);
    try {
      const response = await fetch('/api/ai/generate-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          business: selectedLead,
          analysis: leadAnalysis,
          settings: settings || {},
          emailType,
          customNotes: customNotes.trim(),
          model,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data?.error || 'Failed to generate email.');
      }
      setSubject(String(data.subject || ''));
      setBody(String(data.body || ''));
      onNotify('success', 'Personalized email draft generated for your review.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to generate email.');
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveForApproval = async () => {
    if (!selectedLead) return;
    if (!subject.trim() || !body.trim()) {
      onNotify('error', 'Generate or write a subject and email body before saving.');
      return;
    }
    if (isSuppressed) {
      onNotify('error', 'This recipient email is on your suppression list and cannot be contacted.');
      return;
    }
    setSavingDraft(true);
    try {
      await saveEmailDraft(userId, {
        businessId: selectedLead.id,
        businessName: selectedLead.name,
        recipientEmail: recipientEmail.trim().toLowerCase(),
        subject: subject.trim(),
        body: body.trim(),
        emailType,
        status: 'pending_approval',
      });
      onNotify('success', 'Draft queued in Email Approvals. Nothing will be sent until you approve it.');
      onGoToApprovals();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save draft.');
    } finally {
      setSavingDraft(false);
    }
  };

  const handleCopy = async () => {
    if (!subject.trim() && !body.trim()) return;
    const text = `Subject: ${subject}\n\n${body}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      onNotify('error', 'Clipboard copy failed.');
    }
  };

  if (activeLeads.length === 0) {
    return (
      <div className="bg-[#111827] border border-slate-800/80 rounded-2xl p-10 text-center space-y-2">
        <h2 className="text-lg font-semibold text-[#F8FAFC]">No Saved Leads Available</h2>
        <p className="text-sm text-[#94A3B8]">
          Save at least one Maharashtra business in Find Clients before drafting personalized outreach emails.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#F8FAFC]">
            AI Email Studio
          </h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Draft honest, personalized website outreach grounded in verified business details and your developer profile.
          </p>
        </div>

        <button
          type="button"
          onClick={onGoToApprovals}
          className="px-4 py-2 rounded-xl bg-[#111827] hover:bg-slate-800 border border-slate-800 text-xs font-medium text-[#F8FAFC] transition-colors self-start sm:self-auto"
        >
          Open Email Approvals
        </button>
      </div>

      {settingsIncomplete && (
        <div className="bg-amber-950/30 border border-amber-800/50 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <p className="text-xs text-amber-200 leading-relaxed">
              Your personal developer profile in Settings is incomplete. Fill in your name, contact email, services, and portfolio link so Gemini signs emails with your real details.
            </p>
          </div>
          <button
            type="button"
            onClick={onGoToSettings}
            className="px-3.5 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-xs font-medium text-amber-200 whitespace-nowrap self-start sm:self-auto"
          >
            Complete Settings
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Controls */}
        <div className="lg:col-span-5 space-y-5">
          <div className="bg-[#111827] border border-slate-800/80 rounded-2xl p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[#F8FAFC]">Campaign Configuration</h2>

            <div>
              <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                Target Business Lead
              </label>
              <select
                value={selectedLead?.id || ''}
                onChange={(e) => onSelectLead(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B16] border border-slate-800 text-sm text-[#F8FAFC] focus:outline-none focus:border-[#8B5CF6]"
              >
                {activeLeads.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name} — {l.city} ({l.websiteStatus})
                  </option>
                ))}
              </select>
            </div>

            {selectedLead && (
              <div className="p-3.5 rounded-xl bg-[#080B16] border border-slate-800/80 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-[#F8FAFC]">{selectedLead.category}</span>
                  <span
                    className={
                      selectedLead.websiteStatus === 'No Website Listed'
                        ? 'text-[#A78BFA] font-medium'
                        : 'text-[#94A3B8]'
                    }
                  >
                    {selectedLead.websiteStatus}
                  </span>
                </div>
                <p className="text-[#94A3B8]">
                  Location: {selectedLead.city}, Maharashtra
                </p>
                <p className="text-[#94A3B8]">
                  Public Email:{' '}
                  <span className="text-[#F8FAFC]">
                    {selectedLead.primaryEmail || 'Not found'}
                  </span>{' '}
                  ({selectedLead.emailStatus})
                </p>
                {leadAnalysis && (
                  <p className="text-[#22C55E]">
                    AI Score: {leadAnalysis.opportunityScore}/100 · {leadAnalysis.suggestedWebsiteType}
                  </p>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                  Email Type
                </label>
                <select
                  value={emailType}
                  onChange={(e) => setEmailType(e.target.value as EmailType)}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#080B16] border border-slate-800 text-xs text-[#F8FAFC] focus:outline-none focus:border-[#8B5CF6]"
                >
                  <option value="initial">Initial Outreach</option>
                  <option value="follow_up">Polite Follow-Up</option>
                  <option value="proposal">Website Proposal Outline</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                  Gemini Model
                </label>
                <select
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#080B16] border border-slate-800 text-xs text-[#F8FAFC] focus:outline-none focus:border-[#8B5CF6]"
                >
                  {AI_MODEL_OPTIONS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                Optional Context / Angle for This Email
              </label>
              <textarea
                rows={3}
                value={customNotes}
                onChange={(e) => setCustomNotes(e.target.value)}
                placeholder="e.g. Mention WhatsApp table reservation or mobile menu preview..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B16] border border-slate-800 text-sm text-[#F8FAFC] focus:outline-none focus:border-[#8B5CF6]"
              />
            </div>

            <button
              type="button"
              onClick={handleGenerate}
              disabled={generating || !selectedLead}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#3B82F6] hover:opacity-95 disabled:opacity-60 text-sm font-medium text-white transition-opacity"
            >
              {generating ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              <span>
                {generating
                  ? 'Drafting with Gemini...'
                  : subject || body
                  ? 'Regenerate Email'
                  : 'Generate Personalized Email'}
              </span>
            </button>
          </div>
        </div>

        {/* Right Editor & Preview */}
        <div className="lg:col-span-7">
          <div className="bg-[#111827] border border-slate-800/80 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-[#F8FAFC]">
                Editable Draft &amp; Human Review
              </h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewMode((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-800 text-xs text-[#94A3B8] hover:text-white"
                >
                  {previewMode ? <FileEdit className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  <span>{previewMode ? 'Edit Draft' : 'Preview'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopy}
                  disabled={!subject && !body}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-800 text-xs text-[#94A3B8] hover:text-white disabled:opacity-40"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-[#22C55E]" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                Recipient Email (must be verified/public before sending)
              </label>
              <input
                type="email"
                value={recipientEmail}
                onChange={(e) => setRecipientEmail(e.target.value)}
                placeholder="business@example.in"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B16] border border-slate-800 text-sm text-[#F8FAFC] focus:outline-none focus:border-[#8B5CF6]"
              />
              {isSuppressed && (
                <p className="mt-1.5 text-xs text-rose-400">
                  Warning: This email address is in your Opt-Out Suppression List. Sending is blocked.
                </p>
              )}
              {selectedLead?.emailStatus === 'Not found' && !recipientEmail.trim() && (
                <p className="mt-1.5 text-xs text-[#94A3B8]">
                  No public email is on file yet. You can still draft the email and enter a verified email later in Email Approvals.
                </p>
              )}
            </div>

            {previewMode ? (
              <div className="rounded-xl bg-[#080B16] border border-slate-800 p-5 space-y-4">
                <div className="border-b border-slate-800 pb-3 space-y-1 text-xs">
                  <p className="text-[#94A3B8]">
                    To: <span className="text-[#F8FAFC]">{recipientEmail || '(No recipient set)'}</span>
                  </p>
                  <p className="text-[#94A3B8]">
                    Subject: <span className="text-[#F8FAFC] font-medium">{subject || '(Empty subject)'}</span>
                  </p>
                </div>
                <div className="text-sm text-[#F8FAFC] whitespace-pre-wrap leading-relaxed min-h-[240px]">
                  {body || 'Generate or type your email body to preview it here.'}
                </div>
              </div>
            ) : (
              <>
                <div>
                  <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                    Subject Line
                  </label>
                  <input
                    type="text"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="Short, natural subject line"
                    maxLength={240}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B16] border border-slate-800 text-sm text-[#F8FAFC] focus:outline-none focus:border-[#8B5CF6]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                    Email Body
                  </label>
                  <textarea
                    rows={12}
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    placeholder="Click Generate Personalized Email or write your message here..."
                    maxLength={8000}
                    className="w-full px-3.5 py-3 rounded-xl bg-[#080B16] border border-slate-800 text-sm text-[#F8FAFC] leading-relaxed focus:outline-none focus:border-[#8B5CF6]"
                  />
                </div>
              </>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/80">
              <span className="text-xs text-[#94A3B8]">
                Every email requires explicit confirmation in Email Approvals before Gmail sends it.
              </span>
              <button
                type="button"
                onClick={handleSaveForApproval}
                disabled={savingDraft || !subject.trim() || !body.trim() || isSuppressed}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] disabled:opacity-50 text-sm font-medium text-slate-950 transition-colors"
              >
                {savingDraft ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                <span>Save Draft to Approval Center</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
