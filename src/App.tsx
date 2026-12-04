import { useCallback, useEffect, useMemo, useState } from 'react';
import { type User } from 'firebase/auth';
import {
  AlertCircle,
  CheckCircle2,
  Crosshair,
  Loader2,
  MapPin,
  Menu,
  X,
} from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { GoogleSignInButton } from './components/GoogleSignInButton.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';
import { PWAInstallButton } from './components/PWAInstallButton.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import {
  logoutGoogle,
  signInWithGoogleAndGmail,
  subscribeToAuth,
  testFirestoreConnection,
} from './lib/firebase.ts';
import { subscribeUserWorkspace } from './lib/firestoreStore.ts';
import {
  NavSection,
  type ActivityItem,
  type BusinessContact,
  type BusinessLead,
  type EmailApproval,
  type EmailDraft,
  type EmailLog,
  type EmailType,
  type InterestedClient,
  type LeadAnalysis,
  type SuppressionEntry,
  type UserSettings,
} from './types/domain.ts';
import { AiEmailStudioView } from './views/AiEmailStudioView.tsx';
import { AllLeadsView } from './views/AllLeadsView.tsx';
import { ContactedBusinessesView } from './views/ContactedBusinessesView.tsx';
import { EmailApprovalsView } from './views/EmailApprovalsView.tsx';
import { FindClientsView } from './views/FindClientsView.tsx';
import { InterestedClientsView } from './views/InterestedClientsView.tsx';
import { LeadDetailsView } from './views/LeadDetailsView.tsx';
import { OverviewView } from './views/OverviewView.tsx';
import { SettingsView } from './views/SettingsView.tsx';

const SECTION_TITLES: Record<NavSection, string> = {
  [NavSection.OVERVIEW]: 'Overview',
  [NavSection.FIND_CLIENTS]: 'Find Clients',
  [NavSection.ALL_LEADS]: 'All Leads',
  [NavSection.LEAD_DETAILS]: 'Lead Details',
  [NavSection.AI_EMAIL_STUDIO]: 'AI Email Studio',
  [NavSection.EMAIL_APPROVALS]: 'Email Approvals',
  [NavSection.CONTACTED]: 'Contacted Businesses',
  [NavSection.INTERESTED]: 'Interested Clients',
  [NavSection.SETTINGS]: 'Settings',
};

function WorkspaceApp() {
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [gmailToken, setGmailToken] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  const [activeSection, setActiveSection] = useState<NavSection>(NavSection.OVERVIEW);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);
  const [studioEmailType, setStudioEmailType] = useState<EmailType>('initial');

  // Real-time Firestore state
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [businesses, setBusinesses] = useState<BusinessLead[]>([]);
  const [contacts, setContacts] = useState<BusinessContact[]>([]);
  const [analyses, setAnalyses] = useState<LeadAnalysis[]>([]);
  const [drafts, setDrafts] = useState<EmailDraft[]>([]);
  const [, setApprovals] = useState<EmailApproval[]>([]);
  const [logs, setLogs] = useState<EmailLog[]>([]);
  const [suppressionList, setSuppressionList] = useState<SuppressionEntry[]>([]);
  const [interestedClients, setInterestedClients] = useState<InterestedClient[]>([]);
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [workspaceError, setWorkspaceError] = useState<Error | null>(null);

  const [toast, setToast] = useState<{
    id: number;
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const notify = useCallback((type: 'success' | 'error', message: string) => {
    const id = Date.now();
    setToast({ id, type, message });
    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 4500);
  }, []);

  useEffect(() => {
    const onQuotaExceeded = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  useEffect(() => {
    testFirestoreConnection().catch(() => {});
    const unsub = subscribeToAuth((nextUser, token) => {
      setUser(nextUser);
      if (token) {
        setGmailToken(token);
      } else if (!nextUser) {
        setGmailToken(null);
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!user || !user.emailVerified) {
      setSettings(null);
      setBusinesses([]);
      setContacts([]);
      setAnalyses([]);
      setDrafts([]);
      setApprovals([]);
      setLogs([]);
      setSuppressionList([]);
      setInterestedClients([]);
      setActivities([]);
      return;
    }

    const unsub = subscribeUserWorkspace(user.uid, {
      onSettings: setSettings,
      onBusinesses: setBusinesses,
      onContacts: setContacts,
      onAnalyses: setAnalyses,
      onDrafts: setDrafts,
      onApprovals: setApprovals,
      onLogs: setLogs,
      onSuppression: setSuppressionList,
      onInterested: setInterestedClients,
      onActivities: setActivities,
      onError: (err) => setWorkspaceError(err),
    });

    return () => unsub();
  }, [user]);

  if (workspaceError) {
    throw workspaceError;
  }

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    try {
      const result = await signInWithGoogleAndGmail();
      setUser(result.user);
      if (result.accessToken) {
        setGmailToken(result.accessToken);
      }
      notify(
        'success',
        result.accessToken
          ? 'Signed in with Google & Gmail send permission.'
          : 'Signed in with Google.'
      );
    } catch (err) {
      notify(
        'error',
        err instanceof Error ? err.message : 'Google Sign-In failed or was cancelled.'
      );
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await logoutGoogle();
    setGmailToken(null);
    setActiveSection(NavSection.OVERVIEW);
  };

  const pendingApprovalCount = useMemo(
    () => drafts.filter((d) => d.status === 'pending_approval' || d.status === 'draft').length,
    [drafts]
  );

  const activeInterestedCount = useMemo(
    () => interestedClients.filter((c) => c.clientStatus !== 'Lost').length,
    [interestedClients]
  );

  const openLeadDetails = (leadId: string) => {
    setSelectedLeadId(leadId);
    setActiveSection(NavSection.LEAD_DETAILS);
  };

  const openEmailStudio = (leadId: string, emailType: EmailType = 'initial') => {
    setSelectedLeadId(leadId);
    setStudioEmailType(emailType);
    setActiveSection(NavSection.AI_EMAIL_STUDIO);
  };

  const quotaBanner = mapsQuotaExceeded ? (
    <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
      <span>
        Google Maps Platform quota reached. If you are the app owner, visit{' '}
        <a
          href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
          target="_blank"
          rel="noopener noreferrer"
          className="underline font-semibold text-amber-950 hover:text-amber-800"
        >
          maps developer site
        </a>{' '}
        for instructions to update your account.
      </span>
    </div>
  ) : null;

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#080B16] text-[#F8FAFC] flex flex-col">
        {quotaBanner}
        <div className="flex-1 flex items-center justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-[#8B5CF6]" />
        </div>
      </div>
    );
  }

  if (!user || !user.emailVerified) {
    return (
      <div className="min-h-screen bg-[#080B16] text-[#F8FAFC] flex flex-col">
        {quotaBanner}
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#111827] border border-slate-800/80 rounded-2xl p-8 space-y-6 shadow-2xl">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#8B5CF6] to-[#3B82F6] flex items-center justify-center">
                <Crosshair className="w-5 h-5 text-white" />
              </div>
              <div>
                <h1 className="text-xl font-semibold tracking-tight text-[#F8FAFC]">
                  Lead Hunter AI
                </h1>
                <p className="text-xs text-[#94A3B8]">
                  Personal Maharashtra Client Discovery Workspace
                </p>
              </div>
            </div>

            <div className="space-y-2 text-sm text-[#94A3B8] leading-relaxed">
              <p>
                Discover local businesses in Maharashtra via Google Places, verify public websites and contacts, analyze opportunities with Gemini, and send human-approved outreach through your Gmail account.
              </p>
              {user && !user.emailVerified && (
                <p className="text-amber-300 text-xs">
                  Please verify your Google account email address before accessing your workspace.
                </p>
              )}
            </div>

            <div className="pt-2 flex flex-col items-start gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <GoogleSignInButton
                  onClick={handleGoogleSignIn}
                  disabled={signingIn}
                  label={signingIn ? 'Signing in...' : 'Sign in with Google'}
                />
                <PWAInstallButton compact />
              </div>
              {user && (
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="text-xs text-[#94A3B8] hover:text-white"
                >
                  Switch Google account
                </button>
              )}
            </div>
          </div>
        </div>
        <OfflineIndicator />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#080B16] text-[#F8FAFC] flex flex-col">
      {quotaBanner}

      <div className="flex-1 flex min-w-0">
        <Sidebar
          activeSection={activeSection}
          onSelect={setActiveSection}
          pendingApprovalCount={pendingApprovalCount}
          interestedCount={activeInterestedCount}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
        />

        <div className="flex-1 flex flex-col min-w-0">
          {/* Top Bar */}
          <header className="h-16 px-4 sm:px-6 lg:px-8 border-b border-slate-800/80 bg-[#080B16]/90 backdrop-blur-md sticky top-0 z-30 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden p-2 rounded-xl text-[#94A3B8] hover:text-white hover:bg-slate-800/60"
                aria-label="Open navigation menu"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className="flex items-center gap-2 text-sm min-w-0">
                <span className="text-[#94A3B8] hidden sm:inline">Workspace</span>
                <span className="text-slate-700 hidden sm:inline">/</span>
                <span className="font-medium text-[#F8FAFC] truncate">
                  {SECTION_TITLES[activeSection]}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <PWAInstallButton compact />

              {activeSection !== NavSection.FIND_CLIENTS && (
                <button
                  type="button"
                  onClick={() => setActiveSection(NavSection.FIND_CLIENTS)}
                  className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#3B82F6] hover:opacity-95 text-xs font-medium text-white transition-opacity"
                >
                  <MapPin className="w-3.5 h-3.5" />
                  <span>Find Clients</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setActiveSection(NavSection.SETTINGS)}
                className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#111827] border border-slate-800 hover:border-slate-700 text-xs text-[#F8FAFC]"
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    gmailToken ? 'bg-[#22C55E]' : 'bg-amber-400'
                  }`}
                />
                <span className="max-w-[110px] sm:max-w-[140px] truncate">{user.email}</span>
              </button>
            </div>
          </header>

          {/* Main Workspace Content */}
          <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 sm:py-8 max-w-7xl w-full mx-auto">
            {activeSection === NavSection.OVERVIEW && (
              <OverviewView
                businesses={businesses}
                drafts={drafts}
                logs={logs}
                interestedClients={interestedClients}
                activities={activities}
                onNavigate={setActiveSection}
                onSelectLead={openLeadDetails}
              />
            )}

            {activeSection === NavSection.FIND_CLIENTS && (
              <FindClientsView
                userId={user.uid}
                existingLeads={businesses}
                onNotify={notify}
                onGoToLeads={() => setActiveSection(NavSection.ALL_LEADS)}
              />
            )}

            {activeSection === NavSection.ALL_LEADS && (
              <AllLeadsView
                userId={user.uid}
                leads={businesses}
                aiModel={settings?.aiModel || 'gemini-4-hydrogen'}
                onSelectLead={openLeadDetails}
                onGenerateEmail={(leadId) => openEmailStudio(leadId, 'initial')}
                onNotify={notify}
              />
            )}

            {activeSection === NavSection.LEAD_DETAILS && (
              <LeadDetailsView
                userId={user.uid}
                leads={businesses}
                selectedLeadId={selectedLeadId}
                contacts={contacts}
                analyses={analyses}
                aiModel={settings?.aiModel || 'gemini-4-hydrogen'}
                onSelectLead={setSelectedLeadId}
                onOpenEmailStudio={(leadId) => openEmailStudio(leadId, 'initial')}
                onNotify={notify}
              />
            )}

            {activeSection === NavSection.AI_EMAIL_STUDIO && (
              <AiEmailStudioView
                userId={user.uid}
                leads={businesses}
                analyses={analyses}
                settings={settings}
                suppressionList={suppressionList}
                selectedLeadId={selectedLeadId}
                initialEmailType={studioEmailType}
                onSelectLead={setSelectedLeadId}
                onGoToApprovals={() => setActiveSection(NavSection.EMAIL_APPROVALS)}
                onGoToSettings={() => setActiveSection(NavSection.SETTINGS)}
                onNotify={notify}
              />
            )}

            {activeSection === NavSection.EMAIL_APPROVALS && (
              <EmailApprovalsView
                userId={user.uid}
                drafts={drafts}
                leads={businesses}
                logs={logs}
                suppressionList={suppressionList}
                gmailToken={gmailToken}
                onReconnectGmail={handleGoogleSignIn}
                onNotify={notify}
              />
            )}

            {activeSection === NavSection.CONTACTED && (
              <ContactedBusinessesView
                userId={user.uid}
                logs={logs}
                onDraftFollowUp={(businessId) => openEmailStudio(businessId, 'follow_up')}
                onNotify={notify}
              />
            )}

            {activeSection === NavSection.INTERESTED && (
              <InterestedClientsView
                userId={user.uid}
                clients={interestedClients}
                leads={businesses}
                onNotify={notify}
              />
            )}

            {activeSection === NavSection.SETTINGS && (
              <SettingsView
                userId={user.uid}
                userEmail={user.email || ''}
                settings={settings}
                gmailToken={gmailToken}
                onReconnectGmail={handleGoogleSignIn}
                onSignOut={handleSignOut}
                onNotify={notify}
              />
            )}
          </main>
        </div>
      </div>

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 max-w-sm bg-[#111827] border border-slate-700 rounded-xl px-4 py-3 shadow-2xl flex items-start gap-3">
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-[#22C55E] shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          )}
          <p className="text-xs text-[#F8FAFC] leading-relaxed flex-1">{toast.message}</p>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-[#94A3B8] hover:text-white"
            aria-label="Dismiss notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WorkspaceApp />
    </ErrorBoundary>
  );
}
