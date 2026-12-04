import React, { useState } from 'react';
import { Handshake, Loader2, Plus, Save } from 'lucide-react';
import { upsertInterestedClient } from '../lib/firestoreStore.ts';
import type {
  BusinessLead,
  ClientPipelineStatus,
  InterestedClient,
} from '../types/domain.ts';

interface InterestedClientsViewProps {
  userId: string;
  clients: InterestedClient[];
  leads: BusinessLead[];
  onNotify: (type: 'success' | 'error', message: string) => void;
}

const PIPELINE_STATUSES: ClientPipelineStatus[] = [
  'New enquiry',
  'Interested',
  'Discussion',
  'Proposal sent',
  'Negotiation',
  'Won',
  'Lost',
];

export const InterestedClientsView: React.FC<InterestedClientsViewProps> = ({
  userId,
  clients,
  leads,
  onNotify,
}) => {
  const [selectedLeadId, setSelectedLeadId] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [projectType, setProjectType] = useState('Business Website');
  const [estimatedValue, setEstimatedValue] = useState('');
  const [nextAction, setNextAction] = useState('Schedule 15-min discovery call');
  const [adding, setAdding] = useState(false);

  const [editingClient, setEditingClient] = useState<InterestedClient | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const promotableLeads = leads.filter(
    (l) => l.leadStatus !== 'Archived' && !clients.some((c) => c.businessId === l.id)
  );

  const handlePromoteLead = async (e: React.FormEvent) => {
    e.preventDefault();
    const lead = leads.find((l) => l.id === selectedLeadId);
    if (!lead) {
      onNotify('error', 'Choose a saved business lead to add to your warm client pipeline.');
      return;
    }
    setAdding(true);
    try {
      await upsertInterestedClient(userId, null, {
        businessId: lead.id,
        businessName: lead.name,
        contactPerson: contactPerson.trim(),
        email: lead.primaryEmail,
        phone: lead.phone,
        projectType: projectType.trim() || `${lead.category} Website`,
        estimatedValue: estimatedValue.trim(),
        notes: lead.notes,
        nextAction: nextAction.trim(),
        clientStatus: 'Interested',
      });
      setSelectedLeadId('');
      setContactPerson('');
      setEstimatedValue('');
      onNotify('success', `${lead.name} added to Interested Clients.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to add interested client.');
    } finally {
      setAdding(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingClient) return;
    setSavingEdit(true);
    try {
      await upsertInterestedClient(userId, editingClient.id, {
        businessId: editingClient.businessId,
        businessName: editingClient.businessName,
        contactPerson: editingClient.contactPerson,
        email: editingClient.email,
        phone: editingClient.phone,
        projectType: editingClient.projectType,
        estimatedValue: editingClient.estimatedValue,
        notes: editingClient.notes,
        nextAction: editingClient.nextAction,
        clientStatus: editingClient.clientStatus,
      });
      setEditingClient(null);
      onNotify('success', `Updated pipeline for ${editingClient.businessName}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save client update.');
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#F8FAFC]">
          Interested Clients
        </h1>
        <p className="mt-1 text-sm text-[#94A3B8]">
          Manage warm Maharashtra business prospects, project scope estimates, and deal progress.
        </p>
      </div>

      {/* Add Existing Lead to Interested Pipeline */}
      {promotableLeads.length > 0 && (
        <form
          onSubmit={handlePromoteLead}
          className="bg-[#111827] border border-slate-800/80 rounded-2xl p-5 space-y-4"
        >
          <h2 className="text-sm font-semibold text-[#F8FAFC]">
            Move Lead into Interested Pipeline
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <select
              value={selectedLeadId}
              onChange={(e) => setSelectedLeadId(e.target.value)}
              className="lg:col-span-2 px-3.5 py-2 rounded-xl bg-[#080B16] border border-slate-800 text-xs text-[#F8FAFC]"
            >
              <option value="">Select a saved business lead...</option>
              {promotableLeads.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name} ({l.city})
                </option>
              ))}
            </select>
            <input
              type="text"
              value={contactPerson}
              onChange={(e) => setContactPerson(e.target.value)}
              placeholder="Contact person"
              className="px-3 py-2 rounded-xl bg-[#080B16] border border-slate-800 text-xs text-[#F8FAFC]"
            />
            <input
              type="text"
              value={projectType}
              onChange={(e) => setProjectType(e.target.value)}
              placeholder="Project type"
              className="px-3 py-2 rounded-xl bg-[#080B16] border border-slate-800 text-xs text-[#F8FAFC]"
            />
            <input
              type="text"
              value={estimatedValue}
              onChange={(e) => setEstimatedValue(e.target.value)}
              placeholder="Est. value (e.g. ₹25,000)"
              className="px-3 py-2 rounded-xl bg-[#080B16] border border-slate-800 text-xs text-[#F8FAFC]"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <input
              type="text"
              value={nextAction}
              onChange={(e) => setNextAction(e.target.value)}
              placeholder="Next action"
              className="flex-1 min-w-[220px] px-3 py-2 rounded-xl bg-[#080B16] border border-slate-800 text-xs text-[#F8FAFC]"
            />
            <button
              type="submit"
              disabled={adding || !selectedLeadId}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#8B5CF6] hover:bg-[#7C3AED] disabled:opacity-50 text-xs font-medium text-white"
            >
              {adding ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              <span>Add to Interested</span>
            </button>
          </div>
        </form>
      )}

      {/* Client Cards */}
      {clients.length === 0 ? (
        <div className="bg-[#111827] border border-slate-800/80 rounded-2xl p-10 text-center space-y-2">
          <Handshake className="w-7 h-7 text-[#22C55E] mx-auto" />
          <p className="text-base font-medium text-[#F8FAFC]">
            No interested clients tracked yet
          </p>
          <p className="text-xs text-[#94A3B8]">
            Promote a lead above or mark a lead as Interested in All Leads to track project discussions and proposals here.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {clients.map((client) => {
            const isEditing = editingClient?.id === client.id;
            return (
              <div
                key={client.id}
                className="bg-[#111827] border border-slate-800/80 rounded-2xl p-5 space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-[#F8FAFC]">
                      {client.businessName}
                    </h3>
                    <p className="text-xs text-[#94A3B8] mt-0.5">
                      {client.projectType || 'Website Project'}
                      {client.estimatedValue ? ` · ${client.estimatedValue}` : ''}
                    </p>
                  </div>
                  <span
                    className={`text-xs font-medium ${
                      client.clientStatus === 'Won'
                        ? 'text-[#22C55E]'
                        : client.clientStatus === 'Lost'
                        ? 'text-rose-400'
                        : 'text-[#A78BFA]'
                    }`}
                  >
                    {client.clientStatus}
                  </span>
                </div>

                {isEditing && editingClient ? (
                  <form onSubmit={handleSaveEdit} className="space-y-3 pt-2 border-t border-slate-800">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] text-[#94A3B8] mb-1">
                          Contact Person
                        </label>
                        <input
                          type="text"
                          value={editingClient.contactPerson}
                          onChange={(e) =>
                            setEditingClient({ ...editingClient, contactPerson: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-xl bg-[#080B16] border border-slate-800 text-xs text-[#F8FAFC]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#94A3B8] mb-1">Status</label>
                        <select
                          value={editingClient.clientStatus}
                          onChange={(e) =>
                            setEditingClient({
                              ...editingClient,
                              clientStatus: e.target.value as ClientPipelineStatus,
                            })
                          }
                          className="w-full px-3 py-2 rounded-xl bg-[#080B16] border border-slate-800 text-xs text-[#F8FAFC]"
                        >
                          {PIPELINE_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#94A3B8] mb-1">Email</label>
                        <input
                          type="email"
                          value={editingClient.email}
                          onChange={(e) =>
                            setEditingClient({ ...editingClient, email: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-xl bg-[#080B16] border border-slate-800 text-xs text-[#F8FAFC]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#94A3B8] mb-1">Phone</label>
                        <input
                          type="text"
                          value={editingClient.phone}
                          onChange={(e) =>
                            setEditingClient({ ...editingClient, phone: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-xl bg-[#080B16] border border-slate-800 text-xs text-[#F8FAFC]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#94A3B8] mb-1">
                          Project Type
                        </label>
                        <input
                          type="text"
                          value={editingClient.projectType}
                          onChange={(e) =>
                            setEditingClient({ ...editingClient, projectType: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-xl bg-[#080B16] border border-slate-800 text-xs text-[#F8FAFC]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#94A3B8] mb-1">
                          Estimated Value
                        </label>
                        <input
                          type="text"
                          value={editingClient.estimatedValue}
                          onChange={(e) =>
                            setEditingClient({ ...editingClient, estimatedValue: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-xl bg-[#080B16] border border-slate-800 text-xs text-[#F8FAFC]"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#94A3B8] mb-1">Next Action</label>
                      <input
                        type="text"
                        value={editingClient.nextAction}
                        onChange={(e) =>
                          setEditingClient({ ...editingClient, nextAction: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-xl bg-[#080B16] border border-slate-800 text-xs text-[#F8FAFC]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#94A3B8] mb-1">Notes</label>
                      <textarea
                        rows={2}
                        value={editingClient.notes}
                        onChange={(e) =>
                          setEditingClient({ ...editingClient, notes: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-xl bg-[#080B16] border border-slate-800 text-xs text-[#F8FAFC]"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        disabled={savingEdit}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] text-xs font-semibold text-slate-950"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>{savingEdit ? 'Saving...' : 'Save'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingClient(null)}
                        className="px-3 py-2 text-xs text-[#94A3B8] hover:text-white"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="space-y-2 text-xs text-[#94A3B8]">
                    <p>
                      Contact:{' '}
                      <span className="text-[#F8FAFC]">
                        {client.contactPerson || '—'} · {client.email || client.phone || 'No contact set'}
                      </span>
                    </p>
                    <p>
                      Next Action:{' '}
                      <span className="text-[#F8FAFC]">{client.nextAction || '—'}</span>
                    </p>
                    {client.notes && <p className="line-clamp-2">{client.notes}</p>}
                    <div className="pt-2">
                      <button
                        type="button"
                        onClick={() => setEditingClient(client)}
                        className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium text-[#F8FAFC]"
                      >
                        Update Deal Details
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
