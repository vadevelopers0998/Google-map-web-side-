import React, { useMemo, useState } from 'react';
import {
  Archive,
  Download,
  Eye,
  Loader2,
  Mail,
  Search,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import { exportUserOwnedLeadsCsv } from '../lib/csv.ts';
import {
  saveLeadAnalysis,
  updateBusinessStatusAndNotes,
  upsertInterestedClient,
} from '../lib/firestoreStore.ts';
import {
  BUSINESS_CATEGORIES,
  type BusinessLead,
  type EmailStatus,
  type LeadStatus,
  type WebsiteStatus,
} from '../types/domain.ts';

interface AllLeadsViewProps {
  userId: string;
  leads: BusinessLead[];
  aiModel: string;
  onSelectLead: (leadId: string) => void;
  onGenerateEmail: (leadId: string) => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

function formatDate(ts: unknown): string {
  if (!ts) return '—';
  if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    return (ts as { toDate: () => Date }).toDate().toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }
  return '—';
}

export const AllLeadsView: React.FC<AllLeadsViewProps> = ({
  userId,
  leads,
  aiModel,
  onSelectLead,
  onGenerateEmail,
  onNotify,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [cityFilter, setCityFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [websiteFilter, setWebsiteFilter] = useState<'all' | WebsiteStatus>('all');
  const [emailFilter, setEmailFilter] = useState<'all' | EmailStatus>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | LeadStatus>('all');
  const [minScore, setMinScore] = useState<string>('0');
  const [analyzingId, setAnalyzingId] = useState<string | null>(null);

  const availableCities = useMemo(() => {
    const set = new Set<string>();
    leads.forEach((l) => set.add(l.city));
    return Array.from(set).sort();
  }, [leads]);

  const filteredLeads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const min = Number(minScore) || 0;
    return leads.filter((l) => {
      if (statusFilter === 'all' && l.leadStatus === 'Archived') return false;
      if (statusFilter !== 'all' && l.leadStatus !== statusFilter) return false;
      if (cityFilter !== 'all' && l.city !== cityFilter) return false;
      if (categoryFilter !== 'all' && l.category !== categoryFilter) return false;
      if (websiteFilter !== 'all' && l.websiteStatus !== websiteFilter) return false;
      if (emailFilter !== 'all' && l.emailStatus !== emailFilter) return false;
      if (min > 0 && (l.aiOpportunityScore === null || l.aiOpportunityScore < min)) return false;
      if (
        q &&
        !l.name.toLowerCase().includes(q) &&
        !l.city.toLowerCase().includes(q) &&
        !l.category.toLowerCase().includes(q) &&
        !l.primaryEmail.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [leads, searchQuery, cityFilter, categoryFilter, websiteFilter, emailFilter, statusFilter, minScore]);

  const handleAnalyze = async (lead: BusinessLead) => {
    setAnalyzingId(lead.id);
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
      onNotify('success', `Scored ${lead.name}: ${data.opportunityScore}/100`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to analyze lead.');
    } finally {
      setAnalyzingId(null);
    }
  };

  const handleStatusChange = async (lead: BusinessLead, nextStatus: LeadStatus) => {
    try {
      await updateBusinessStatusAndNotes(userId, lead.id, {
        leadStatus: nextStatus,
        notes: lead.notes,
        primaryEmail: lead.primaryEmail,
        emailStatus: lead.emailStatus,
        websiteUrl: lead.websiteUrl,
        websiteStatus: lead.websiteStatus,
      });
      if (nextStatus === 'Interested') {
        await upsertInterestedClient(userId, null, {
          businessId: lead.id,
          businessName: lead.name,
          contactPerson: '',
          email: lead.primaryEmail,
          phone: lead.phone,
          projectType: `${lead.category} Website`,
          estimatedValue: '',
          notes: lead.notes,
          nextAction: 'Follow up with scope & timeline',
          clientStatus: 'Interested',
        });
      }
      onNotify('success', `Marked ${lead.name} as ${nextStatus}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to update status.');
    }
  };

  const handleExportCsv = () => {
    const csv = exportUserOwnedLeadsCsv(filteredLeads);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lead-hunter-export-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('success', `Exported ${filteredLeads.length} lead(s) to CSV.`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#F8FAFC]">
            All Leads
          </h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Filter, score with Gemini, research contacts, and prepare outreach for saved businesses.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          disabled={filteredLeads.length === 0}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#111827] hover:bg-slate-800 border border-slate-800 disabled:opacity-50 text-xs font-medium text-[#F8FAFC] transition-colors shrink-0"
        >
          <Download className="w-4 h-4" />
          <span>Export Safe CSV ({filteredLeads.length})</span>
        </button>
      </div>

      {/* Filters */}
      <div className="bg-[#111827] border border-slate-800/80 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="lg:col-span-2 relative">
          <Search className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search name, city, email..."
            className="w-full pl-9 pr-3.5 py-2 rounded-xl bg-[#080B16] border border-slate-800 text-sm text-[#F8FAFC] focus:outline-none focus:border-[#8B5CF6]"
          />
        </div>

        <select
          value={cityFilter}
          onChange={(e) => setCityFilter(e.target.value)}
          className="px-3 py-2 rounded-xl bg-[#080B16] border border-slate-800 text-xs text-[#F8FAFC] focus:outline-none focus:border-[#8B5CF6]"
        >
          <option value="all">All Cities</option>
          {availableCities.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-3 py-2 rounded-xl bg-[#080B16] border border-slate-800 text-xs text-[#F8FAFC] focus:outline-none focus:border-[#8B5CF6]"
        >
          <option value="all">All Categories</option>
          {BUSINESS_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          value={websiteFilter}
          onChange={(e) => setWebsiteFilter(e.target.value as 'all' | WebsiteStatus)}
          className="px-3 py-2 rounded-xl bg-[#080B16] border border-slate-800 text-xs text-[#F8FAFC] focus:outline-none focus:border-[#8B5CF6]"
        >
          <option value="all">All Website Statuses</option>
          <option value="No Website Listed">No Website Listed</option>
          <option value="Website Found">Website Found</option>
          <option value="Website Unreachable">Website Unreachable</option>
          <option value="Needs Manual Verification">Needs Manual Verification</option>
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | LeadStatus)}
          className="px-3 py-2 rounded-xl bg-[#080B16] border border-slate-800 text-xs text-[#F8FAFC] focus:outline-none focus:border-[#8B5CF6]"
        >
          <option value="all">Active Statuses</option>
          <option value="New">New</option>
          <option value="Qualified">Qualified</option>
          <option value="Contacted">Contacted</option>
          <option value="Interested">Interested</option>
          <option value="Not Interested">Not Interested</option>
          <option value="Archived">Archived</option>
        </select>

        <select
          value={emailFilter}
          onChange={(e) => setEmailFilter(e.target.value as 'all' | EmailStatus)}
          className="px-3 py-2 rounded-xl bg-[#080B16] border border-slate-800 text-xs text-[#F8FAFC] focus:outline-none focus:border-[#8B5CF6]"
        >
          <option value="all">All Email Statuses</option>
          <option value="Verified">Verified</option>
          <option value="Found but unverified">Found but unverified</option>
          <option value="Not found">Not found</option>
          <option value="Invalid">Invalid</option>
          <option value="Opted out">Opted out</option>
        </select>

        <select
          value={minScore}
          onChange={(e) => setMinScore(e.target.value)}
          className="px-3 py-2 rounded-xl bg-[#080B16] border border-slate-800 text-xs text-[#F8FAFC] focus:outline-none focus:border-[#8B5CF6]"
        >
          <option value="0">Any AI Score</option>
          <option value="50">AI Score 50+</option>
          <option value="70">AI Score 70+</option>
          <option value="85">AI Score 85+</option>
        </select>
      </div>

      {/* Table */}
      <div className="bg-[#111827] border border-slate-800/80 rounded-2xl overflow-hidden">
        {filteredLeads.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#94A3B8]">
            No matching leads found. Adjust your filters or discover new businesses in Find Clients.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] text-[#94A3B8] font-medium bg-[#0D1222]/60">
                  <th className="py-3 px-4">Business</th>
                  <th className="py-3 px-3">Category / City</th>
                  <th className="py-3 px-3">Website Status</th>
                  <th className="py-3 px-3">Business Email</th>
                  <th className="py-3 px-3 text-right">AI Score</th>
                  <th className="py-3 px-3">Lead Status</th>
                  <th className="py-3 px-3">Added</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-sm">
                {filteredLeads.map((lead) => (
                  <tr key={lead.id} className="hover:bg-slate-800/25 transition-colors">
                    <td className="py-3 px-4 font-medium text-[#F8FAFC] max-w-[210px] truncate">
                      <button
                        type="button"
                        onClick={() => onSelectLead(lead.id)}
                        className="hover:text-[#A78BFA] text-left truncate max-w-full"
                      >
                        {lead.name}
                      </button>
                    </td>
                    <td className="py-3 px-3 text-xs text-[#94A3B8] whitespace-nowrap">
                      <span>{lead.category}</span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span>{lead.city}</span>
                    </td>
                    <td className="py-3 px-3 text-xs whitespace-nowrap">
                      <span
                        className={
                          lead.websiteStatus === 'No Website Listed'
                            ? 'text-[#A78BFA] font-medium'
                            : lead.websiteStatus === 'Website Found'
                            ? 'text-[#22C55E]'
                            : 'text-amber-400'
                        }
                      >
                        {lead.websiteStatus}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-xs">
                      <div className="text-[#F8FAFC] truncate max-w-[180px]">
                        {lead.primaryEmail || '—'}
                      </div>
                      <div className="text-[11px] text-[#94A3B8]">{lead.emailStatus}</div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-xs text-[#F8FAFC]">
                      {lead.aiOpportunityScore !== null ? `${lead.aiOpportunityScore}/100` : '—'}
                    </td>
                    <td className="py-3 px-3 text-xs text-[#F8FAFC] whitespace-nowrap">
                      {lead.leadStatus}
                    </td>
                    <td className="py-3 px-3 text-xs font-mono tabular-nums text-[#94A3B8] whitespace-nowrap">
                      {formatDate(lead.createdAt)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onSelectLead(lead.id)}
                          title="View Details"
                          className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-slate-800"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAnalyze(lead)}
                          disabled={analyzingId === lead.id}
                          title="Analyze with Gemini"
                          className="p-1.5 rounded-lg text-[#A78BFA] hover:text-white hover:bg-slate-800 disabled:opacity-50"
                        >
                          {analyzingId === lead.id ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Sparkles className="w-4 h-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onGenerateEmail(lead.id)}
                          title="Generate Email"
                          className="p-1.5 rounded-lg text-[#3B82F6] hover:text-white hover:bg-slate-800"
                        >
                          <Mail className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStatusChange(lead, 'Interested')}
                          title="Mark Interested"
                          className="p-1.5 rounded-lg text-[#22C55E] hover:bg-slate-800"
                        >
                          <ThumbsUp className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStatusChange(lead, 'Not Interested')}
                          title="Mark Not Interested"
                          className="p-1.5 rounded-lg text-[#94A3B8] hover:text-amber-300 hover:bg-slate-800"
                        >
                          <ThumbsDown className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStatusChange(lead, 'Archived')}
                          title="Archive"
                          className="p-1.5 rounded-lg text-[#94A3B8] hover:text-rose-300 hover:bg-slate-800"
                        >
                          <Archive className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
