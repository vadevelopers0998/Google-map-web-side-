import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Globe,
  Loader2,
  Mail,
  Plus,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  addBusinessContact,
  saveLeadAnalysis,
  updateBusinessPrimaryContact,
  updateBusinessStatusAndNotes,
  updateBusinessWebsiteResult,
} from '../lib/firestoreStore.ts';
import type {
  BusinessContact,
  BusinessLead,
  EmailStatus,
  LeadAnalysis,
  LeadStatus,
  WebsiteStatus,
} from '../types/domain.ts';

interface LeadDetailsViewProps {
  userId: string;
  leads: BusinessLead[];
  selectedLeadId: string | null;
  contacts: BusinessContact[];
  analyses: LeadAnalysis[];
  aiModel: string;
  onSelectLead: (leadId: string) => void;
  onOpenEmailStudio: (leadId: string) => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export const LeadDetailsView: React.FC<LeadDetailsViewProps> = ({
  userId,
  leads,
  selectedLeadId,
  contacts,
  analyses,
  aiModel,
  onSelectLead,
  onOpenEmailStudio,
  onNotify,
}) => {
  const lead = useMemo(
    () => leads.find((l) => l.id === selectedLeadId) || leads[0] || null,
    [leads, selectedLeadId]
  );

  const leadContacts = useMemo(
    () => (lead ? contacts.filter((c) => c.businessId === lead.id) : []),
    [contacts, lead]
  );

  const latestAnalysis = useMemo(
    () => (lead ? analyses.find((a) => a.businessId === lead.id) || null : null),
    [analyses, lead]
  );

  const [verifying, setVerifying] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [savingNotes, setSavingNotes] = useState(false);

  const [websiteInput, setWebsiteInput] = useState('');
  const [websiteStatusInput, setWebsiteStatusInput] = useState<WebsiteStatus>('No Website Listed');
  const [notesInput, setNotesInput] = useState('');
  const [leadStatusInput, setLeadStatusInput] = useState<LeadStatus>('New');
  const [primaryEmailInput, setPrimaryEmailInput] = useState('');
  const [emailStatusInput, setEmailStatusInput] = useState<EmailStatus>('Not found');

  // New contact form
  const [contactPerson, setContactPerson] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactSource, setContactSource] = useState('Official Business Website');
  const [contactStatus, setContactStatus] = useState<EmailStatus>('Verified');
  const [addingContact, setAddingContact] = useState(false);

  useEffect(() => {
    if (!lead) return;
    setWebsiteInput(lead.websiteUrl);
    setWebsiteStatusInput(lead.websiteStatus);
    setNotesInput(lead.notes);
    setLeadStatusInput(lead.leadStatus);
    setPrimaryEmailInput(lead.primaryEmail);
    setEmailStatusInput(lead.emailStatus);
  }, [lead]);

  if (!lead) {
    return (
      <div className="bg-[#111827] border border-slate-800/80 rounded-2xl p-10 text-center space-y-2">
        <h2 className="text-lg font-semibold text-[#F8FAFC]">No Lead Selected</h2>
        <p className="text-sm text-[#94A3B8]">
          Save businesses in Find Clients or import a CSV to inspect details here.
        </p>
      </div>
    );
  }

  const handleVerifyWebsite = async () => {
    setVerifying(true);
    try {
      const response = await fetch('/api/research/verify-website', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ websiteUrl: websiteInput.trim() }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data?.error || 'Website check failed.');
      }

      const nextStatus = data.websiteStatus as WebsiteStatus;
      const nextUrl = data.finalUrl || websiteInput.trim();
      await updateBusinessWebsiteResult(userId, lead.id, {
        websiteUrl: nextUrl,
        websiteStatus: nextStatus,
        websiteCheckNotes: data.notes || '',
      });
      setWebsiteStatusInput(nextStatus);
      setWebsiteInput(nextUrl);

      if (Array.isArray(data.emails) && data.emails.length > 0) {
        const firstEmail = String(data.emails[0]);
        for (const email of data.emails.slice(0, 3)) {
          await addBusinessContact(userId, {
            businessId: lead.id,
            businessName: lead.name,
            contactPerson: '',
            email: String(email),
            phone: Array.isArray(data.phones) && data.phones[0] ? String(data.phones[0]) : lead.phone,
            contactPageUrl: data.contactPageUrl || nextUrl,
            source: 'Official Business Website',
            verificationStatus: 'Found but unverified',
          });
        }
        if (!lead.primaryEmail) {
          await updateBusinessPrimaryContact(userId, lead.id, {
            primaryEmail: firstEmail,
            emailStatus: 'Found but unverified',
            phone: lead.phone,
          });
          setPrimaryEmailInput(firstEmail);
          setEmailStatusInput('Found but unverified');
        }
      }
      onNotify('success', data.notes || 'Website check completed.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Website check failed.');
    } finally {
      setVerifying(false);
    }
  };

  const handleAnalyzeWithGemini = async () => {
    setAnalyzing(true);
    try {
      const response = await fetch('/api/ai/analyze-lead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ business: lead, model: aiModel }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data?.error || 'Gemini analysis failed.');
      }
      await saveLeadAnalysis(userId, lead.id, lead.name, data);
      onNotify('success', `Gemini analysis complete: ${data.opportunityScore}/100`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Gemini analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingNotes(true);
    try {
      await updateBusinessStatusAndNotes(userId, lead.id, {
        leadStatus: leadStatusInput,
        notes: notesInput,
        primaryEmail: primaryEmailInput,
        emailStatus: emailStatusInput,
        websiteUrl: websiteInput,
        websiteStatus: websiteStatusInput,
      });
      onNotify('success', 'Lead details saved.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save changes.');
    } finally {
      setSavingNotes(false);
    }
  };

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactEmail.trim() && !contactPhone.trim()) {
      onNotify('error', 'Enter a publicly available email or phone number.');
      return;
    }
    setAddingContact(true);
    try {
      await addBusinessContact(userId, {
        businessId: lead.id,
        businessName: lead.name,
        contactPerson: contactPerson.trim(),
        email: contactEmail.trim().toLowerCase(),
        phone: contactPhone.trim(),
        contactPageUrl: websiteInput.trim(),
        source: contactSource.trim() || 'Public Directory',
        verificationStatus: contactStatus,
      });
      if (contactEmail.trim()) {
        await updateBusinessPrimaryContact(userId, lead.id, {
          primaryEmail: contactEmail.trim().toLowerCase(),
          emailStatus: contactStatus,
          phone: contactPhone.trim() || lead.phone,
        });
      }
      setContactPerson('');
      setContactEmail('');
      setContactPhone('');
      onNotify('success', 'Public contact record saved.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to add contact.');
    } finally {
      setAddingContact(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#F8FAFC]">
            {lead.name}
          </h1>
          <p className="text-sm text-[#94A3B8]">
            {lead.category} · {lead.city}, Maharashtra · Source: {lead.discoverySource}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={lead.id}
            onChange={(e) => onSelectLead(e.target.value)}
            className="px-3.5 py-2 rounded-xl bg-[#111827] border border-slate-800 text-xs text-[#F8FAFC] max-w-[240px]"
          >
            {leads.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name} ({l.city})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => onOpenEmailStudio(lead.id)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#3B82F6] text-xs font-medium text-white"
          >
            <Mail className="w-3.5 h-3.5" />
            <span>Draft Outreach Email</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left column: Profile, Website Check, Contacts */}
        <div className="lg:col-span-6 space-y-6">
          <form
            onSubmit={handleSaveDetails}
            className="bg-[#111827] border border-slate-800/80 rounded-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#F8FAFC]">
                Business Profile &amp; Website Verification
              </h2>
              {lead.googleMapsUri && (
                <a
                  href={lead.googleMapsUri}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-[#3B82F6] hover:underline"
                >
                  <span>Google Maps</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>

            {lead.address && (
              <p className="text-xs text-[#94A3B8]">Address: {lead.address}</p>
            )}

            <div className="space-y-2">
              <label className="block text-xs font-medium text-[#94A3B8]">
                Website URL
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={websiteInput}
                  onChange={(e) => setWebsiteInput(e.target.value)}
                  placeholder="No website URL listed"
                  className="flex-1 px-3.5 py-2 rounded-xl bg-[#080B16] border border-slate-800 text-sm text-[#F8FAFC] focus:outline-none focus:border-[#8B5CF6]"
                />
                <button
                  type="button"
                  onClick={handleVerifyWebsite}
                  disabled={verifying}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-[#F8FAFC] whitespace-nowrap"
                >
                  {verifying ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Globe className="w-3.5 h-3.5 text-[#3B82F6]" />
                  )}
                  <span>Verify Website</span>
                </button>
              </div>
              {lead.websiteCheckNotes && (
                <p className="text-xs text-[#94A3B8]">{lead.websiteCheckNotes}</p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#94A3B8] mb-1">
                  Website Status
                </label>
                <select
                  value={websiteStatusInput}
                  onChange={(e) => setWebsiteStatusInput(e.target.value as WebsiteStatus)}
                  className="w-full px-3 py-2 rounded-xl bg-[#080B16] border border-slate-800 text-xs text-[#F8FAFC]"
                >
                  <option value="No Website Listed">No Website Listed</option>
                  <option value="Website Found">Website Found</option>
                  <option value="Website Unreachable">Website Unreachable</option>
                  <option value="Needs Manual Verification">Needs Manual Verification</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#94A3B8] mb-1">
                  Lead Status
                </label>
                <select
                  value={leadStatusInput}
                  onChange={(e) => setLeadStatusInput(e.target.value as LeadStatus)}
                  className="w-full px-3 py-2 rounded-xl bg-[#080B16] border border-slate-800 text-xs text-[#F8FAFC]"
                >
                  <option value="New">New</option>
                  <option value="Qualified">Qualified</option>
                  <option value="Contacted">Contacted</option>
                  <option value="Interested">Interested</option>
                  <option value="Not Interested">Not Interested</option>
                  <option value="Archived">Archived</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#94A3B8] mb-1">
                  Primary Business Email
                </label>
                <input
                  type="email"
                  value={primaryEmailInput}
                  onChange={(e) => setPrimaryEmailInput(e.target.value)}
                  placeholder="Publicly verified email"
                  className="w-full px-3 py-2 rounded-xl bg-[#080B16] border border-slate-800 text-xs text-[#F8FAFC]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#94A3B8] mb-1">
                  Email Verification Status
                </label>
                <select
                  value={emailStatusInput}
                  onChange={(e) => setEmailStatusInput(e.target.value as EmailStatus)}
                  className="w-full px-3 py-2 rounded-xl bg-[#080B16] border border-slate-800 text-xs text-[#F8FAFC]"
                >
                  <option value="Verified">Verified</option>
                  <option value="Found but unverified">Found but unverified</option>
                  <option value="Not found">Not found</option>
                  <option value="Invalid">Invalid</option>
                  <option value="Opted out">Opted out</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#94A3B8] mb-1">
                Developer Notes
              </label>
              <textarea
                rows={3}
                value={notesInput}
                onChange={(e) => setNotesInput(e.target.value)}
                placeholder="Observations, requirements, or outreach notes..."
                className="w-full px-3.5 py-2 rounded-xl bg-[#080B16] border border-slate-800 text-sm text-[#F8FAFC]"
              />
            </div>

            <button
              type="submit"
              disabled={savingNotes}
              className="px-4 py-2 rounded-xl bg-[#8B5CF6] hover:bg-[#7C3AED] text-xs font-medium text-white transition-colors"
            >
              {savingNotes ? 'Saving...' : 'Save Business Changes'}
            </button>
          </form>

          {/* Public Contact Research Records */}
          <div className="bg-[#111827] border border-slate-800/80 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#F8FAFC]">
                Public Contact Records ({leadContacts.length})
              </h2>
              <span className="text-[11px] text-[#94A3B8] flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-[#22C55E]" />
                <span>Verified sources only</span>
              </span>
            </div>

            {leadContacts.length > 0 && (
              <div className="divide-y divide-slate-800/70">
                {leadContacts.map((c) => (
                  <div key={c.id} className="py-2.5 text-xs space-y-0.5">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-[#F8FAFC]">
                        {c.email || c.phone || 'Contact record'}
                      </span>
                      <span className="text-[#A78BFA]">{c.verificationStatus}</span>
                    </div>
                    <p className="text-[#94A3B8]">
                      Source: {c.source}
                      {c.contactPerson ? ` · Contact: ${c.contactPerson}` : ''}
                    </p>
                  </div>
                ))}
              </div>
            )}

            <form onSubmit={handleAddContact} className="pt-3 border-t border-slate-800/80 space-y-3">
              <p className="text-xs font-medium text-[#F8FAFC]">Add Verified Public Contact</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="Business email"
                  className="px-3 py-2 rounded-xl bg-[#080B16] border border-slate-800 text-xs text-[#F8FAFC]"
                />
                <input
                  type="text"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="Public phone"
                  className="px-3 py-2 rounded-xl bg-[#080B16] border border-slate-800 text-xs text-[#F8FAFC]"
                />
                <input
                  type="text"
                  value={contactPerson}
                  onChange={(e) => setContactPerson(e.target.value)}
                  placeholder="Contact person (if public)"
                  className="px-3 py-2 rounded-xl bg-[#080B16] border border-slate-800 text-xs text-[#F8FAFC]"
                />
                <input
                  type="text"
                  value={contactSource}
                  onChange={(e) => setContactSource(e.target.value)}
                  placeholder="Source (e.g. Official Website)"
                  className="px-3 py-2 rounded-xl bg-[#080B16] border border-slate-800 text-xs text-[#F8FAFC]"
                />
              </div>
              <div className="flex items-center justify-between gap-3">
                <select
                  value={contactStatus}
                  onChange={(e) => setContactStatus(e.target.value as EmailStatus)}
                  className="px-3 py-2 rounded-xl bg-[#080B16] border border-slate-800 text-xs text-[#F8FAFC]"
                >
                  <option value="Verified">Verified</option>
                  <option value="Found but unverified">Found but unverified</option>
                  <option value="Not found">Not found</option>
                  <option value="Invalid">Invalid</option>
                  <option value="Opted out">Opted out</option>
                </select>
                <button
                  type="submit"
                  disabled={addingContact}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-[#F8FAFC]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{addingContact ? 'Adding...' : 'Save Contact'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>

        {/* Right column: Gemini Website Opportunity Analysis */}
        <div className="lg:col-span-6">
          <div className="bg-[#111827] border border-slate-800/80 rounded-2xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[#F8FAFC]">
                  Gemini AI Website Opportunity Analysis
                </h2>
                <p className="text-xs text-[#94A3B8] mt-0.5">
                  Grounded exclusively in verified listing and website data
                </p>
              </div>
              <button
                type="button"
                onClick={handleAnalyzeWithGemini}
                disabled={analyzing}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#3B82F6] text-xs font-medium text-white disabled:opacity-60"
              >
                {analyzing ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                <span>{analyzing ? 'Analyzing...' : latestAnalysis ? 'Re-Analyze' : 'Analyze with Gemini'}</span>
              </button>
            </div>

            {!latestAnalysis ? (
              <div className="py-12 text-center space-y-2 border-t border-slate-800/70">
                <p className="text-sm text-[#F8FAFC]">No AI analysis generated yet</p>
                <p className="text-xs text-[#94A3B8] max-w-md mx-auto">
                  Click Analyze with Gemini to score this business from 0 to 100 and generate tailored website feature recommendations.
                </p>
              </div>
            ) : (
              <div className="space-y-5 pt-2 border-t border-slate-800/70">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-xs text-[#94A3B8]">Opportunity Score</span>
                    <div className="text-3xl font-semibold font-mono tabular-nums text-[#A78BFA] mt-0.5">
                      {latestAnalysis.opportunityScore}/100
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="text-xs text-[#94A3B8]">Suggested Website Type</span>
                    <p className="text-sm font-medium text-[#F8FAFC] mt-0.5">
                      {latestAnalysis.suggestedWebsiteType}
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <h3 className="text-xs font-semibold text-[#F8FAFC]">Research Summary</h3>
                  <p className="text-sm text-[#94A3B8] leading-relaxed">
                    {latestAnalysis.researchSummary}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-2 border-t border-slate-800/60">
                  <div>
                    <h3 className="text-xs font-semibold text-[#F8FAFC] mb-2">
                      Score Reasons
                    </h3>
                    <ul className="space-y-1.5 text-xs text-[#94A3B8]">
                      {latestAnalysis.reasons.map((r, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <span className="text-[#8B5CF6] mt-0.5">·</span>
                          <span>{r}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div>
                    <h3 className="text-xs font-semibold text-[#F8FAFC] mb-2">
                      Suggested Website Features
                    </h3>
                    <ul className="space-y-1.5 text-xs text-[#94A3B8]">
                      {latestAnalysis.suggestedFeatures.map((f, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#22C55E] shrink-0 mt-0.5" />
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div>
                    <h3 className="text-xs font-semibold text-[#F8FAFC] mb-2">
                      Business Benefits
                    </h3>
                    <ul className="space-y-1.5 text-xs text-[#94A3B8]">
                      {latestAnalysis.websiteBenefits.map((b, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <span className="text-[#3B82F6] mt-0.5">·</span>
                          <span>{b}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div>
                    <h3 className="text-xs font-semibold text-[#F8FAFC] mb-2">
                      Customer Benefits
                    </h3>
                    <ul className="space-y-1.5 text-xs text-[#94A3B8]">
                      {latestAnalysis.customerBenefits.map((cb, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <span className="text-[#A78BFA] mt-0.5">·</span>
                          <span>{cb}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <p className="text-[11px] font-mono text-[#94A3B8] pt-2 border-t border-slate-800/60">
                  Analyzed using {latestAnalysis.modelUsed}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
