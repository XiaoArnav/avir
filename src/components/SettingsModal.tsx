'use client';

import React, { useRef } from 'react';
import { X, Cpu, ShieldCheck } from 'lucide-react';
import { useAccessibleDialog } from '@/components/ui/AccessibleDialog';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
}) => {
  const dialogRef = useRef<HTMLDivElement>(null);

  useAccessibleDialog({ isOpen, onClose, dialogRef });

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md animate-in fade-in duration-200"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        tabIndex={-1}
        className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-3xl bg-white/95 dark:bg-[#060b18]/95 backdrop-blur-2xl border border-stone-200/90 dark:border-sky-500/30 p-5 sm:p-6 shadow-2xl space-y-5 animate-in fade-in zoom-in-95 duration-150 transition-colors focus:outline-none hud-corner-brackets"
      >
        <div className="flex items-center justify-between border-b border-stone-200 dark:border-zinc-800 pb-3">
          <div className="flex items-center gap-2">
            <Cpu className="w-5 h-5 text-sage-600 dark:text-white" />
            <h2 id="settings-title" className="text-base font-bold text-ink dark:text-white">
              AI Engine &amp; Telemetry Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-stone-100 dark:hover:bg-zinc-800 text-ink-muted hover:text-ink dark:text-zinc-400 dark:hover:text-white focus-visible-ring cursor-pointer"
            aria-label="Close settings"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-4 text-xs text-ink-muted dark:text-zinc-300">
          <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 text-ink dark:text-zinc-300 flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-sage-600 dark:text-emerald-400" />
            <div className="space-y-1.5 leading-relaxed">
              <p className="font-semibold text-ink dark:text-white">
                Gemini AI explanations
              </p>
              <p>
                Gemini integration is managed securely on the server using the{' '}
                <code className="px-1 py-0.5 rounded bg-stone-200/70 dark:bg-zinc-800 font-mono text-[11px]">
                  GEMINI_API_KEY
                </code>{' '}
                environment variable. Visitors do not need to provide an API key.
              </p>
              <p className="text-stone-600 dark:text-zinc-400">
                When Gemini is unavailable or its response cannot be used, Avir falls back to deterministic explanations. Air-quality measurements and safety recommendations do not depend on a visitor-provided Gemini key.
              </p>
            </div>
          </div>

          <div className="pt-2 border-t border-stone-200 dark:border-zinc-800">
            <span className="block font-semibold text-ink dark:text-zinc-200 mb-1">
              Location &amp; Privacy Controls
            </span>
            <p className="text-[11px] text-stone-600 dark:text-zinc-400 mb-2">
              Clear your locally stored city preference and coordinate cache to reset to first-visit defaults.
            </p>
            <button
              type="button"
              onClick={() => {
                try {
                  localStorage.removeItem('avir_selected_city_v1');
                  localStorage.removeItem('avir_location_onboarded_v1');
                  alert('Location preferences cleared. Refreshing page...');
                  window.location.reload();
                } catch {}
              }}
              className="px-3 py-1.5 text-[11px] font-semibold rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20 hover:bg-rose-500/20 transition-colors focus-visible-ring cursor-pointer"
            >
              Reset Location &amp; Privacy State
            </button>
          </div>
        </div>

        <div className="flex justify-end pt-2 border-t border-stone-200 dark:border-zinc-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold rounded-xl bg-stone-100 dark:bg-zinc-900 hover:bg-stone-200 dark:hover:bg-zinc-800 text-ink dark:text-zinc-300 transition-colors border border-stone-300 dark:border-zinc-800 focus-visible-ring cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
