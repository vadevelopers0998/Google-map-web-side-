import React, { useState } from 'react';
import { Check, Copy, Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copied, setCopied] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be restricted in some webviews
    }
  };

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`inline-flex items-center gap-1.5 rounded-xl bg-[#8B5CF6] hover:bg-[#7C3AED] text-white font-medium transition-colors whitespace-nowrap ${
          compact ? 'px-3 py-2 text-xs' : 'px-4 py-2.5 text-sm'
        }`}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>Install App</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className={`inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#111827] hover:bg-slate-800 text-[#F8FAFC] font-medium transition-colors whitespace-nowrap ${
          compact ? 'px-3 py-2 text-xs' : 'px-4 py-2.5 text-sm'
        }`}
      >
        <Smartphone className="w-3.5 h-3.5 text-[#A78BFA] shrink-0" />
        <span>{isIOS ? 'Install on iOS' : 'Install on Phone'}</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#111827] border border-slate-700 p-6 shadow-2xl space-y-4 text-left">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#8B5CF6] to-[#3B82F6] flex items-center justify-center shrink-0">
                  <Smartphone className="w-4 h-4 text-white" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-[#F8FAFC]">
                    {isIOS ? 'Install on iPhone / iPad' : 'Install on Android Phone'}
                  </h3>
                  <p className="text-xs text-[#94A3B8]">
                    Add Lead Hunter AI directly to your home screen
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white"
                aria-label="Close install instructions"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2 text-xs text-[#94A3B8] leading-relaxed list-decimal list-inside">
                <li>
                  Open this app URL directly in <strong className="text-[#F8FAFC]">Safari</strong> on your iPhone or iPad.
                </li>
                <li>
                  Tap the <strong className="text-[#F8FAFC]">Share</strong> button in the Safari toolbar.
                </li>
                <li>
                  Scroll down and tap <strong className="text-[#F8FAFC]">Add to Home Screen</strong>.
                </li>
              </ol>
            ) : (
              <ol className="space-y-2 text-xs text-[#94A3B8] leading-relaxed list-decimal list-inside">
                <li>
                  Open the app link below in <strong className="text-[#F8FAFC]">Google Chrome</strong> on your Android phone (outside preview frames).
                </li>
                <li>
                  Tap the <strong className="text-[#F8FAFC]">Install App</strong> banner when prompted, or tap Chrome&apos;s <strong className="text-[#F8FAFC]">⋮ menu</strong> in the top-right corner.
                </li>
                <li>
                  Select <strong className="text-[#F8FAFC]">Install app</strong> (or <strong className="text-[#F8FAFC]">Add to Home screen</strong>) to launch Lead Hunter AI like a native Android app.
                </li>
              </ol>
            )}

            <div className="rounded-xl bg-[#080B16] border border-slate-800 p-3 flex items-center justify-between gap-2">
              <span className="text-[11px] font-mono text-[#94A3B8] truncate">
                {typeof window !== 'undefined' ? window.location.origin : ''}
              </span>
              <button
                type="button"
                onClick={handleCopyUrl}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-[#F8FAFC] shrink-0"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-[#22C55E]" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy Link'}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full rounded-xl bg-slate-800 hover:bg-slate-700 py-2.5 text-xs font-medium text-[#F8FAFC] transition-colors"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </>
  );
};
