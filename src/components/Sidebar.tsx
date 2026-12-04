import React from 'react';
import {
  LayoutDashboard,
  MapPin,
  Users,
  FileSearch,
  Sparkles,
  CheckSquare,
  Send,
  Handshake,
  Settings,
  X,
  Crosshair,
} from 'lucide-react';
import { NavSection } from '../types/domain.ts';

interface SidebarProps {
  activeSection: NavSection;
  onSelect: (section: NavSection) => void;
  pendingApprovalCount: number;
  interestedCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: NavSection.OVERVIEW, label: 'Overview', icon: LayoutDashboard },
  { id: NavSection.FIND_CLIENTS, label: 'Find Clients', icon: MapPin },
  { id: NavSection.ALL_LEADS, label: 'All Leads', icon: Users },
  { id: NavSection.LEAD_DETAILS, label: 'Lead Details', icon: FileSearch },
  { id: NavSection.AI_EMAIL_STUDIO, label: 'AI Email Studio', icon: Sparkles },
  { id: NavSection.EMAIL_APPROVALS, label: 'Email Approvals', icon: CheckSquare },
  { id: NavSection.CONTACTED, label: 'Contacted Businesses', icon: Send },
  { id: NavSection.INTERESTED, label: 'Interested Clients', icon: Handshake },
  { id: NavSection.SETTINGS, label: 'Settings', icon: Settings },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeSection,
  onSelect,
  pendingApprovalCount,
  interestedCount,
  mobileOpen,
  onCloseMobile,
}) => {
  const content = (
    <div className="flex flex-col h-full bg-[#0D1222] border-r border-slate-800/80 w-64 select-none">
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800/80 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#8B5CF6] to-[#3B82F6] flex items-center justify-center shrink-0">
            <Crosshair className="w-4 h-4 text-white" />
          </div>
          <span className="font-display font-semibold text-[15px] tracking-tight text-[#F8FAFC] whitespace-nowrap truncate">
            Lead Hunter AI
          </span>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-slate-800/60"
          aria-label="Close navigation menu"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          const count =
            item.id === NavSection.EMAIL_APPROVALS
              ? pendingApprovalCount
              : item.id === NavSection.INTERESTED
              ? interestedCount
              : 0;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelect(item.id);
                onCloseMobile();
              }}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-[#8B5CF6]/15 text-[#F8FAFC] border border-[#8B5CF6]/30'
                  : 'text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-slate-800/40 border border-transparent'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive ? 'text-[#A78BFA]' : 'text-[#94A3B8]'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </span>
              {count > 0 && (
                <span className="text-xs font-mono tabular-nums text-[#A78BFA] ml-2 shrink-0">
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-800/80 text-xs text-[#94A3B8] shrink-0">
        <p className="text-[#F8FAFC] font-medium">Maharashtra Workspace</p>
        <p className="mt-0.5 text-[11px] text-[#94A3B8]">
          Private client discovery &amp; outreach
        </p>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0 h-screen sticky top-0">{content}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
};
