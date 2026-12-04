import React, { useMemo } from 'react';
import { ArrowRight, MapPin, Upload } from 'lucide-react';
import {
  NavSection,
  type ActivityItem,
  type BusinessLead,
  type EmailDraft,
  type EmailLog,
  type InterestedClient,
} from '../types/domain.ts';

interface OverviewViewProps {
  businesses: BusinessLead[];
  drafts: EmailDraft[];
  logs: EmailLog[];
  interestedClients: InterestedClient[];
  activities: ActivityItem[];
  onNavigate: (section: NavSection) => void;
  onSelectLead: (leadId: string) => void;
}

function toDateObj(ts: unknown): Date | null {
  if (!ts) return null;
  if (ts instanceof Date) return ts;
  if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    return (ts as { toDate: () => Date }).toDate();
  }
  return null;
}

function formatShortDate(ts: unknown): string {
  const d = toDateObj(ts);
  if (!d) return 'Just now';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  businesses,
  drafts,
  logs,
  interestedClients,
  activities,
  onNavigate,
  onSelectLead,
}) => {
  const stats = useMemo(() => {
    const activeLeads = businesses.filter((b) => b.leadStatus !== 'Archived');
    const opportunities = activeLeads.filter(
      (b) =>
        b.websiteStatus === 'No Website Listed' ||
        b.websiteStatus === 'Website Unreachable' ||
        b.websiteStatus === 'Needs Manual Verification'
    ).length;
    const verifiedEmails = activeLeads.filter((b) => b.emailStatus === 'Verified').length;
    const aiQualified = activeLeads.filter(
      (b) => typeof b.aiOpportunityScore === 'number' && b.aiOpportunityScore >= 65
    ).length;
    const waitingApproval = drafts.filter(
      (d) => d.status === 'pending_approval' || d.status === 'draft'
    ).length;
    const sentEmails = logs.filter((l) => l.sendResult === 'sent').length;
    const interestedCount = Math.max(
      interestedClients.filter((c) => c.clientStatus !== 'Lost').length,
      activeLeads.filter((b) => b.leadStatus === 'Interested').length
    );

    return [
      { label: 'Total Businesses Discovered', value: activeLeads.length, accent: 'text-[#F8FAFC]' },
      { label: 'Website Opportunities', value: opportunities, accent: 'text-[#A78BFA]' },
      { label: 'Verified Business Emails', value: verifiedEmails, accent: 'text-[#22C55E]' },
      { label: 'AI-Qualified Leads', value: aiQualified, accent: 'text-[#3B82F6]' },
      { label: 'Emails Awaiting Approval', value: waitingApproval, accent: 'text-amber-400' },
      { label: 'Approved Emails Sent', value: sentEmails, accent: 'text-[#22C55E]' },
      { label: 'Interested Prospects', value: interestedCount, accent: 'text-[#A78BFA]' },
    ];
  }, [businesses, drafts, logs, interestedClients]);

  const byCity = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const b of businesses) {
      if (b.leadStatus === 'Archived') continue;
      counts[b.city] = (counts[b.city] || 0) + 1;
    }
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);
  }, [businesses]);

  const byCategory = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const b of businesses) {
      if (b.leadStatus === 'Archived') continue;
      counts[b.category] = (counts[b.category] || 0) + 1;
    }
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);
  }, [businesses]);

  const discoverySeries = useMemo(() => {
    const days: { key: string; label: string; count: number }[] = [];
    const now = new Date();
    for (let i = 9; i >= 0; i -= 1) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      days.push({
        key,
        label: d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
        count: 0,
      });
    }
    const indexByKey: Record<string, number> = {};
    days.forEach((item, idx) => {
      indexByKey[item.key] = idx;
    });
    for (const b of businesses) {
      const d = toDateObj(b.createdAt);
      if (!d) continue;
      const key = d.toISOString().slice(0, 10);
      if (key in indexByKey) {
        days[indexByKey[key]].count += 1;
      }
    }
    return days;
  }, [businesses]);

  const maxCity = Math.max(1, ...byCity.map(([, c]) => c));
  const maxCat = Math.max(1, ...byCategory.map(([, c]) => c));
  const maxSeries = Math.max(1, ...discoverySeries.map((d) => d.count));

  const recentBusinesses = useMemo(() => businesses.slice(0, 6), [businesses]);
  const recentActivities = useMemo(() => activities.slice(0, 7), [activities]);

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#F8FAFC]">
            Workspace Overview
          </h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Live pipeline metrics from your Maharashtra business discovery and outreach records.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate(NavSection.FIND_CLIENTS)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#3B82F6] hover:opacity-95 text-sm font-medium text-white transition-opacity whitespace-nowrap"
          >
            <MapPin className="w-4 h-4" />
            <span>Discover Businesses</span>
          </button>
        </div>
      </div>

      {/* Real-data KPI grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((item) => (
          <div
            key={item.label}
            className="bg-[#111827] border border-slate-800/80 rounded-2xl p-5 flex flex-col justify-between"
          >
            <span className="text-xs font-medium text-[#94A3B8]">{item.label}</span>
            <span className={`mt-3 text-3xl font-semibold font-mono tabular-nums ${item.accent}`}>
              {item.value}
            </span>
          </div>
        ))}
      </div>

      {businesses.length === 0 ? (
        <div className="bg-[#111827] border border-slate-800/80 rounded-2xl p-8 text-center space-y-4">
          <h2 className="text-lg font-semibold text-[#F8FAFC]">
            No businesses saved in your workspace yet
          </h2>
          <p className="text-sm text-[#94A3B8] max-w-xl mx-auto">
            Start by searching Maharashtra cities through Google Places API or importing a CSV list of local businesses. Every metric on this dashboard updates automatically from your saved records.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => onNavigate(NavSection.FIND_CLIENTS)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#8B5CF6] hover:bg-[#7C3AED] text-sm font-medium text-white transition-colors"
            >
              <MapPin className="w-4 h-4" />
              <span>Find Maharashtra Clients</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate(NavSection.FIND_CLIENTS)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800/80 hover:bg-slate-800 text-sm font-medium text-[#F8FAFC] border border-slate-700/80 transition-colors"
            >
              <Upload className="w-4 h-4" />
              <span>Import CSV</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Charts Row */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Lead Discovery 10-Day Bar Chart */}
            <div className="bg-[#111827] border border-slate-800/80 rounded-2xl p-5 flex flex-col justify-between">
              <div>
                <h2 className="text-sm font-semibold text-[#F8FAFC]">
                  Lead Discovery (Last 10 Days)
                </h2>
                <p className="text-xs text-[#94A3B8] mt-0.5">
                  Daily count of newly saved business prospects
                </p>
              </div>
              <div className="mt-6 h-44 flex items-end gap-2">
                {discoverySeries.map((day) => {
                  const heightPct = day.count === 0 ? 4 : Math.max(12, Math.round((day.count / maxSeries) * 100));
                  return (
                    <div key={day.key} className="flex-1 flex flex-col items-center gap-2 h-full justify-end">
                      <span className="text-[11px] font-mono tabular-nums text-[#94A3B8]">
                        {day.count > 0 ? day.count : ''}
                      </span>
                      <div className="w-full flex items-end justify-center flex-1">
                        <div
                          className={`w-full max-w-[26px] rounded-t-md transition-all ${
                            day.count > 0
                              ? 'bg-gradient-to-t from-[#3B82F6] to-[#8B5CF6]'
                              : 'bg-slate-800/70'
                          }`}
                          style={{ height: `${heightPct}%` }}
                          title={`${day.label}: ${day.count} leads`}
                        />
                      </div>
                      <span className="text-[10px] font-mono text-[#94A3B8] truncate max-w-full">
                        {day.label.split(' ')[0]}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Leads by City */}
            <div className="bg-[#111827] border border-slate-800/80 rounded-2xl p-5">
              <h2 className="text-sm font-semibold text-[#F8FAFC]">Leads by City</h2>
              <p className="text-xs text-[#94A3B8] mt-0.5">
                Distribution across Maharashtra markets
              </p>
              <div className="mt-5 space-y-3">
                {byCity.map(([city, count]) => (
                  <div key={city} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#F8FAFC] truncate">{city}</span>
                      <span className="font-mono tabular-nums text-[#94A3B8] ml-2">{count}</span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-800/80 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#8B5CF6] to-[#3B82F6]"
                        style={{ width: `${Math.round((count / maxCity) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Leads by Category */}
            <div className="bg-[#111827] border border-slate-800/80 rounded-2xl p-5">
              <h2 className="text-sm font-semibold text-[#F8FAFC]">Leads by Business Category</h2>
              <p className="text-xs text-[#94A3B8] mt-0.5">
                Top niches in your lead pipeline
              </p>
              <div className="mt-5 space-y-3">
                {byCategory.map(([cat, count]) => (
                  <div key={cat} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#F8FAFC] truncate">{cat}</span>
                      <span className="font-mono tabular-nums text-[#94A3B8] ml-2">{count}</span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-800/80 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#3B82F6]"
                        style={{ width: `${Math.round((count / maxCat) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Recent Discovered Businesses + Recent Activities */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 bg-[#111827] border border-slate-800/80 rounded-2xl p-5">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-semibold text-[#F8FAFC]">
                  Recent Discovered Businesses
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate(NavSection.ALL_LEADS)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#A78BFA] hover:text-white transition-colors"
                >
                  <span>View all</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 text-[11px] text-[#94A3B8] font-medium">
                      <th className="py-2.5 pr-3">Business</th>
                      <th className="py-2.5 pr-3">City / Category</th>
                      <th className="py-2.5 pr-3">Website Status</th>
                      <th className="py-2.5 text-right">AI Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 text-sm">
                    {recentBusinesses.map((biz) => (
                      <tr
                        key={biz.id}
                        onClick={() => onSelectLead(biz.id)}
                        className="hover:bg-slate-800/30 cursor-pointer transition-colors"
                      >
                        <td className="py-3 pr-3 font-medium text-[#F8FAFC] truncate max-w-[200px]">
                          {biz.name}
                        </td>
                        <td className="py-3 pr-3 text-xs text-[#94A3B8]">
                          <span>{biz.city}</span>
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span>{biz.category}</span>
                        </td>
                        <td className="py-3 pr-3 text-xs">
                          <span
                            className={
                              biz.websiteStatus === 'No Website Listed'
                                ? 'text-[#A78BFA] font-medium'
                                : biz.websiteStatus === 'Website Found'
                                ? 'text-[#22C55E]'
                                : 'text-amber-400'
                            }
                          >
                            {biz.websiteStatus}
                          </span>
                        </td>
                        <td className="py-3 text-right font-mono tabular-nums text-xs text-[#F8FAFC]">
                          {biz.aiOpportunityScore !== null ? `${biz.aiOpportunityScore}/100` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="bg-[#111827] border border-slate-800/80 rounded-2xl p-5">
              <h2 className="text-sm font-semibold text-[#F8FAFC] mb-4">Recent Activities</h2>
              {recentActivities.length === 0 ? (
                <p className="text-xs text-[#94A3B8]">
                  Workspace activities will appear here as you discover, analyze, and approve outreach.
                </p>
              ) : (
                <div className="space-y-3.5">
                  {recentActivities.map((act) => (
                    <div key={act.id} className="pb-3 border-b border-slate-800/60 last:border-b-0 last:pb-0">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-medium text-[#F8FAFC] truncate">{act.title}</p>
                        <span className="text-[11px] font-mono tabular-nums text-[#94A3B8] shrink-0">
                          {formatShortDate(act.createdAt)}
                        </span>
                      </div>
                      <p className="text-xs text-[#94A3B8] mt-1 line-clamp-2">{act.description}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
