import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Loader2,
  LogOut,
  Save,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { GoogleSignInButton } from '../components/GoogleSignInButton.tsx';
import { PWAInstallButton } from '../components/PWAInstallButton.tsx';
import { saveUserSettings } from '../lib/firestoreStore.ts';
import {
  AI_MODEL_OPTIONS,
  WEBSITE_SERVICE_OPTIONS,
  type UserSettings,
} from '../types/domain.ts';

interface SettingsViewProps {
  userId: string;
  userEmail: string;
  settings: UserSettings | null;
  gmailToken: string | null;
  onReconnectGmail: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  userId,
  userEmail,
  settings,
  gmailToken,
  onReconnectGmail,
  onSignOut,
  onNotify,
}) => {
  const [name, setName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [email, setEmail] = useState(userEmail);
  const [phone, setPhone] = useState('');
  const [portfolioUrl, setPortfolioUrl] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [services, setServices] = useState<string[]>([
    'Business websites',
    'Custom Next.js websites',
  ]);
  const [startingPrice, setStartingPrice] = useState('');
  const [preferredLanguage, setPreferredLanguage] = useState('English');
  const [preferredEmailTone, setPreferredEmailTone] = useState('Friendly & Professional');
  const [aiModel, setAiModel] = useState('gemini-4-hydrogen');
  const [saving, setSaving] = useState(false);
  const [apkStatus, setApkStatus] = useState<{
    available: boolean;
    sizeBytes: number | null;
    downloadUrl: string | null;
  }>({ available: false, sizeBytes: null, downloadUrl: null });
  const [copiedCmd, setCopiedCmd] = useState(false);

  useEffect(() => {
    fetch('/api/android/apk-status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) {
          setApkStatus({
            available: Boolean(data.available),
            sizeBytes: typeof data.sizeBytes === 'number' ? data.sizeBytes : null,
            downloadUrl: typeof data.downloadUrl === 'string' ? data.downloadUrl : null,
          });
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!settings) {
      setEmail(userEmail);
      return;
    }
    setName(settings.name || '');
    setBusinessName(settings.businessName || '');
    setEmail(settings.email || userEmail);
    setPhone(settings.phone || '');
    setPortfolioUrl(settings.portfolioUrl || '');
    setWebsiteUrl(settings.websiteUrl || '');
    setServices(
      settings.services?.length
        ? settings.services
        : ['Business websites', 'Custom Next.js websites']
    );
    setStartingPrice(settings.startingPrice || '');
    setPreferredLanguage(settings.preferredLanguage || 'English');
    setPreferredEmailTone(settings.preferredEmailTone || 'Friendly & Professional');
    setAiModel(settings.aiModel || 'gemini-4-hydrogen');
  }, [settings, userEmail]);

  const toggleService = (service: string) => {
    setServices((prev) =>
      prev.includes(service) ? prev.filter((s) => s !== service) : [...prev, service]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveUserSettings(
        userId,
        {
          name: name.trim(),
          businessName: businessName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          portfolioUrl: portfolioUrl.trim(),
          websiteUrl: websiteUrl.trim(),
          services,
          startingPrice: startingPrice.trim(),
          preferredLanguage,
          preferredEmailTone,
          aiModel,
        },
        Boolean(settings)
      );
      onNotify('success', 'Developer profile and AI preferences saved.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#F8FAFC]">
          Settings
        </h1>
        <p className="mt-1 text-sm text-[#94A3B8]">
          Configure your personal website developer profile, email tone, and connected Gmail session.
        </p>
      </div>

      {/* Google Account & Gmail OAuth Card */}
      <div className="bg-[#111827] border border-slate-800/80 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#22C55E]" />
            <h2 className="text-sm font-semibold text-[#F8FAFC]">
              Google Account &amp; Gmail Send Access
            </h2>
          </div>
          <p className="text-xs text-[#94A3B8]">
            Signed in as <span className="text-[#F8FAFC]">{userEmail}</span> · Gmail status:{' '}
            <span className={gmailToken ? 'text-[#22C55E]' : 'text-amber-400'}>
              {gmailToken ? 'Authorized for sending approved emails' : 'Authorize when ready to send'}
            </span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {!gmailToken && (
            <GoogleSignInButton onClick={onReconnectGmail} label="Connect Gmail" />
          )}
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-700 hover:bg-slate-800 text-xs font-medium text-[#F8FAFC]"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {/* Developer Profile Form */}
      <form
        onSubmit={handleSave}
        className="bg-[#111827] border border-slate-800/80 rounded-2xl p-6 space-y-5"
      >
        <h2 className="text-base font-semibold text-[#F8FAFC]">
          Personal Website Developer Profile
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
              Your Full Name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Rohan Deshmukh"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B16] border border-slate-800 text-sm text-[#F8FAFC] focus:outline-none focus:border-[#8B5CF6]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
              Studio / Brand Name
            </label>
            <input
              type="text"
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              placeholder="e.g. VA Developers"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B16] border border-slate-800 text-sm text-[#F8FAFC] focus:outline-none focus:border-[#8B5CF6]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
              Reply-To / Contact Email
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@gmail.com"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B16] border border-slate-800 text-sm text-[#F8FAFC] focus:outline-none focus:border-[#8B5CF6]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
              Phone / WhatsApp Number
            </label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 ..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B16] border border-slate-800 text-sm text-[#F8FAFC] focus:outline-none focus:border-[#8B5CF6]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
              Portfolio URL
            </label>
            <input
              type="url"
              value={portfolioUrl}
              onChange={(e) => setPortfolioUrl(e.target.value)}
              placeholder="https://your-portfolio.in"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B16] border border-slate-800 text-sm text-[#F8FAFC] focus:outline-none focus:border-[#8B5CF6]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
              Agency / Personal Website URL
            </label>
            <input
              type="url"
              value={websiteUrl}
              onChange={(e) => setWebsiteUrl(e.target.value)}
              placeholder="https://your-site.in"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B16] border border-slate-800 text-sm text-[#F8FAFC] focus:outline-none focus:border-[#8B5CF6]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
              Optional Starting Price Mention
            </label>
            <input
              type="text"
              value={startingPrice}
              onChange={(e) => setStartingPrice(e.target.value)}
              placeholder="Leave blank to omit pricing, or e.g. ₹12,000"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B16] border border-slate-800 text-sm text-[#F8FAFC] focus:outline-none focus:border-[#8B5CF6]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
              Preferred Language
            </label>
            <select
              value={preferredLanguage}
              onChange={(e) => setPreferredLanguage(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B16] border border-slate-800 text-sm text-[#F8FAFC]"
            >
              <option value="English">English</option>
              <option value="English (Indian Business Style)">English (Indian Business Style)</option>
              <option value="Marathi + English">Marathi + English</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
              Preferred Email Tone
            </label>
            <select
              value={preferredEmailTone}
              onChange={(e) => setPreferredEmailTone(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B16] border border-slate-800 text-sm text-[#F8FAFC]"
            >
              <option value="Friendly & Professional">Friendly &amp; Professional</option>
              <option value="Warm & Consultative">Warm &amp; Consultative</option>
              <option value="Direct & Concise">Direct &amp; Concise</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">
              Default Gemini Model
            </label>
            <select
              value={aiModel}
              onChange={(e) => setAiModel(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B16] border border-slate-800 text-sm text-[#F8FAFC]"
            >
              {AI_MODEL_OPTIONS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="space-y-2 pt-2 border-t border-slate-800/80">
          <label className="block text-xs font-medium text-[#94A3B8]">
            Website Services You Offer
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {WEBSITE_SERVICE_OPTIONS.map((service) => {
              const active = services.includes(service);
              return (
                <button
                  key={service}
                  type="button"
                  onClick={() => toggleService(service)}
                  className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs text-left transition-colors ${
                    active
                      ? 'bg-[#8B5CF6]/15 border-[#8B5CF6]/50 text-[#F8FAFC]'
                      : 'bg-[#080B16] border-slate-800 text-[#94A3B8] hover:text-white'
                  }`}
                >
                  <span
                    className={`w-4 h-4 rounded flex items-center justify-center shrink-0 ${
                      active ? 'bg-[#8B5CF6] text-white' : 'border border-slate-700'
                    }`}
                  >
                    {active && <Check className="w-3 h-3" />}
                  </span>
                  <span className="truncate">{service}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="pt-2">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#3B82F6] hover:opacity-95 text-sm font-medium text-white"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>{saving ? 'Saving Profile...' : 'Save Settings'}</span>
          </button>
        </div>
      </form>

      {/* Android APK & Mobile Download Card */}
      <div className="bg-[#111827] border border-slate-800/80 rounded-2xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#8B5CF6]/15 border border-[#8B5CF6]/30 flex items-center justify-center shrink-0">
              <Smartphone className="w-4 h-4 text-[#A78BFA]" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#F8FAFC]">
                Android APK &amp; Mobile App
              </h2>
              <p className="text-xs text-[#94A3B8] mt-0.5">
                Download a compiled APK if bundled, or generate a signed APK from the included Capacitor &amp; GitHub Actions build files.
              </p>
            </div>
          </div>
          <PWAInstallButton compact />
        </div>

        {apkStatus.available && apkStatus.downloadUrl ? (
          <div className="p-4 rounded-xl bg-emerald-950/30 border border-emerald-800/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-emerald-200">
              <p className="font-medium">Compiled Android APK Ready</p>
              <p className="text-emerald-300/80 mt-0.5 font-mono">
                lead-hunter-ai.apk
                {apkStatus.sizeBytes
                  ? ` (${(apkStatus.sizeBytes / (1024 * 1024)).toFixed(2)} MB)`
                  : ''}
              </p>
            </div>
            <a
              href={apkStatus.downloadUrl}
              download="lead-hunter-ai.apk"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] text-xs font-semibold text-slate-950 whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              <span>Download APK</span>
            </a>
          </div>
        ) : (
          <div className="p-4 rounded-xl bg-[#080B16] border border-slate-800 space-y-3 text-xs text-[#94A3B8]">
            <p className="text-[#F8FAFC] font-medium">
              Build Files Ready in Project Code
            </p>
            <p className="leading-relaxed">
              This workspace includes <span className="font-mono text-[#A78BFA]">capacitor.config.ts</span>,{' '}
              <span className="font-mono text-[#A78BFA]">.github/workflows/android-apk.yml</span>, and{' '}
              <span className="font-mono text-[#A78BFA]">docs/ANDROID_APK_BUILD.md</span>. Download the project code and run the GitHub Actions workflow (or Android Studio) to compile <span className="font-mono text-[#F8FAFC]">lead-hunter-ai.apk</span>. Dropping the compiled APK into <span className="font-mono text-[#F8FAFC]">public/lead-hunter-ai.apk</span> activates direct download here.
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <code className="text-[11px] font-mono text-[#94A3B8] truncate">
                npx @bubblewrap/cli init --manifest {typeof window !== 'undefined' ? window.location.origin : ''}/manifest.webmanifest
              </code>
              <button
                type="button"
                onClick={async () => {
                  const cmd = `npx @bubblewrap/cli init --manifest ${window.location.origin}/manifest.webmanifest && npx @bubblewrap/cli build`;
                  try {
                    await navigator.clipboard.writeText(cmd);
                    setCopiedCmd(true);
                    setTimeout(() => setCopiedCmd(false), 1800);
                  } catch {
                    // ignore clipboard restrictions
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-[#F8FAFC]"
              >
                {copiedCmd ? <Check className="w-3.5 h-3.5 text-[#22C55E]" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedCmd ? 'Copied' : 'Copy APK Command'}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
