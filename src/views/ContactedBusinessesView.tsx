import React, { useMemo, useState } from 'react';
import { Ban, MailPlus, Send } from 'lucide-react';
import {
  addSuppressionEntry,
  updateEmailLogTracking,
} from '../lib/firestoreStore.ts';
import type {
  EmailLog,
  FollowUpStatus,
  ReplyStatus,
} from '../types/domain.ts';

interface ContactedBusinessesViewProps {
  userId: string;
  logs: EmailLog[];
  onDraftFollowUp: (businessId: string) => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

function formatSentAt(ts: unknown): string {
  if (!ts) return '—';
  if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    return (ts as { toDate: () => Date }).toDate().toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return '—';
}

export const ContactedBusinessesView: React.FC<ContactedBusinessesViewProps> = ({
  userId,
  logs,
  onDraftFollowUp,
  onNotify,
}) => {
  const [replyFilter, setReplyFilter] = useState<'all' | ReplyStatus>('all');
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const filteredLogs = useMemo(() => {
    if (replyFilter === 'all') return logs;
    return logs.filter((l) => l.replyStatus === replyFilter);
  }, [logs, replyFilter]);

  const handleTrackingChange = async (
    log: EmailLog,
    replyStatus: ReplyStatus,
    followUpStatus: FollowUpStatus
  ) => {
    setUpdatingId(log.id);
    try {
      await updateEmailLogTracking(userId, log.id, replyStatus, followUpStatus);
      onNotify('success', `Updated tracking for ${log.businessName}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to update tracking.');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleOptOut = async (log: EmailLog) => {
    try {
      await addSuppressionEntry(
        userId,
        log.recipientEmail,
        log.businessName,
        'Marked opted out from Contacted Businesses'
      );
      await updateEmailLogTracking(userId, log.id, 'Declined', log.followUpStatus);
      onNotify('success', `${log.recipientEmail} added to Suppression List.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to opt out recipient.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#F8FAFC]">
            Contacted Businesses
          </h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Track Gmail delivery status, replies, and polite follow-ups for approved outreach emails.
          </p>
        </div>

        <select
          value={replyFilter}
          onChange={(e) => setReplyFilter(e.target.value as 'all' | ReplyStatus)}
          className="px-3.5 py-2 rounded-xl bg-[#111827] border border-slate-800 text-xs text-[#F8FAFC] self-start sm:self-auto"
        >
          <option value="all">All Reply Statuses</option>
          <option value="No Reply">No Reply</option>
          <option value="Replied">Replied</option>
          <option value="Interested">Interested</option>
          <option value="Declined">Declined</option>
          <option value="Bounced">Bounced</option>
        </select>
      </div>

      <div className="bg-[#111827] border border-slate-800/80 rounded-2xl overflow-hidden">
        {filteredLogs.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Send className="w-6 h-6 text-[#3B82F6] mx-auto" />
            <p className="text-sm font-medium text-[#F8FAFC]">
              No contacted businesses yet
            </p>
            <p className="text-xs text-[#94A3B8]">
              Sent outreach emails approved via Email Approvals will appear here with their Gmail message IDs.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] text-[#94A3B8] font-medium bg-[#0D1222]/60">
                  <th className="py-3 px-4">Business</th>
                  <th className="py-3 px-3">Recipient &amp; Subject</th>
                  <th className="py-3 px-3">Date Sent</th>
                  <th className="py-3 px-3">Delivery</th>
                  <th className="py-3 px-3">Reply Status</th>
                  <th className="py-3 px-3">Follow-Up</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 text-sm">
                {filteredLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-800/20">
                    <td className="py-3 px-4 font-medium text-[#F8FAFC] max-w-[180px] truncate">
                      {log.businessName}
                    </td>
                    <td className="py-3 px-3 text-xs max-w-[260px]">
                      <p className="text-[#F8FAFC] truncate">{log.recipientEmail}</p>
                      <p className="text-[#94A3B8] truncate">{log.subject}</p>
                    </td>
                    <td className="py-3 px-3 text-xs font-mono tabular-nums text-[#94A3B8] whitespace-nowrap">
                      {formatSentAt(log.sentAt)}
                    </td>
                    <td className="py-3 px-3 text-xs whitespace-nowrap">
                      <span
                        className={
                          log.sendResult === 'sent' ? 'text-[#22C55E]' : 'text-rose-400'
                        }
                      >
                        {log.sendResult === 'sent' ? 'Sent' : 'Failed'}
                      </span>
                      {log.gmailMessageId && (
                        <p className="text-[10px] font-mono text-[#94A3B8] truncate max-w-[110px]">
                          ID: {log.gmailMessageId}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-3">
                      <select
                        value={log.replyStatus}
                        disabled={updatingId === log.id}
                        onChange={(e) =>
                          handleTrackingChange(
                            log,
                            e.target.value as ReplyStatus,
                            log.followUpStatus
                          )
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-[#080B16] border border-slate-800 text-xs text-[#F8FAFC]"
                      >
                        <option value="No Reply">No Reply</option>
                        <option value="Replied">Replied</option>
                        <option value="Interested">Interested</option>
                        <option value="Declined">Declined</option>
                        <option value="Bounced">Bounced</option>
                      </select>
                    </td>
                    <td className="py-3 px-3">
                      <select
                        value={log.followUpStatus}
                        disabled={updatingId === log.id}
                        onChange={(e) =>
                          handleTrackingChange(
                            log,
                            log.replyStatus,
                            e.target.value as FollowUpStatus
                          )
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-[#080B16] border border-slate-800 text-xs text-[#F8FAFC]"
                      >
                        <option value="None">None</option>
                        <option value="Drafted">Drafted</option>
                        <option value="Sent">Sent</option>
                      </select>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onDraftFollowUp(log.businessId)}
                          title="Draft Follow-Up in AI Studio"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-[#F8FAFC]"
                        >
                          <MailPlus className="w-3.5 h-3.5 text-[#A78BFA]" />
                          <span>Follow-Up</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOptOut(log)}
                          title="Add to Opt-Out Suppression List"
                          className="p-1.5 rounded-lg text-[#94A3B8] hover:text-rose-400 hover:bg-slate-800"
                        >
                          <Ban className="w-3.5 h-3.5" />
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
