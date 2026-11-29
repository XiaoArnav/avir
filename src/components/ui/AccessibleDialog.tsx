'use client';

import React, { useEffect, useRef, useCallback } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { X } from 'lucide-react';
import { springs, duration } from '@/lib/motion-tokens';

export interface UseAccessibleDialogOptions {
  isOpen: boolean;
  onClose: () => void;
  dialogRef: React.RefObject<HTMLElement | null>;
}

/**
 * Standard WAI-ARIA accessible dialog hook ensuring:
 * 1. Body scroll lock and clean restore on unmount/close
 * 2. Active element retention and focus restoration upon closing
 * 3. Focus trapping within modal (Tab / Shift+Tab cycling)
 * 4. Keyboard Escape key dismissal
 */
export function useAccessibleDialog({ isOpen, onClose, dialogRef }: UseAccessibleDialogOptions) {
  const previouslyFocusedElementRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const getFocusableElements = useCallback(() => {
    const dialogEl = dialogRef.current;
    if (!dialogEl || typeof dialogEl.querySelectorAll !== 'function') return [];
    return Array.from(
      dialogEl.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    ).filter((el) => {
      if (el.getAttribute('aria-hidden') === 'true') return false;
      if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') return false;
      }
      return true;
    });
  }, [dialogRef]);

  useEffect(() => {
    if (!isOpen) return;
    if (typeof document === 'undefined') return;

    // Save previous active element for restoration
    previouslyFocusedElementRef.current = document.activeElement as HTMLElement | null;

    // Lock body scroll
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    // Focus first focusable element or dialog container
    const timer = setTimeout(() => {
      const focusable = getFocusableElements();
      if (focusable.length > 0 && typeof focusable[0].focus === 'function') {
        focusable[0].focus();
      } else if (dialogRef.current && typeof dialogRef.current.focus === 'function') {
        dialogRef.current.focus();
      }
    }, 50);

    // Keyboard handlers (Escape to close, Tab to cycle inside dialog)
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
        return;
      }

      if (e.key === 'Tab') {
        const dialogEl = dialogRef.current;
        const focusable = getFocusableElements();
        if (focusable.length === 0) {
          e.preventDefault();
          return;
        }

        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement as HTMLElement | null;
        const isInsideDialog = Boolean(
          dialogEl && active && typeof dialogEl.contains === 'function' && dialogEl.contains(active)
        );

        if (e.shiftKey) {
          if (!isInsideDialog || active === dialogEl || active === first) {
            e.preventDefault();
            last.focus();
          }
        } else {
          if (!isInsideDialog || active === last) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    };

    const canListenWindow = typeof window !== 'undefined' && typeof window.addEventListener === 'function';
    if (canListenWindow) {
      window.addEventListener('keydown', handleKeyDown);
    }

    return () => {
      clearTimeout(timer);
      document.body.style.overflow = originalOverflow;
      if (canListenWindow && typeof window.removeEventListener === 'function') {
        window.removeEventListener('keydown', handleKeyDown);
      }

      // Restore focus to previous element
      if (previouslyFocusedElementRef.current && typeof previouslyFocusedElementRef.current.focus === 'function') {
        previouslyFocusedElementRef.current.focus();
      }
    };
  }, [isOpen, getFocusableElements, dialogRef]);
}

export interface AccessibleDialogProps {
  isOpen: boolean;
  onClose: () => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
  maxWidthClassName?: string;
  ariaLabel?: string;
}

export const AccessibleDialog: React.FC<AccessibleDialogProps> = ({
  isOpen,
  onClose,
  title,
  description,
  children,
  maxWidthClassName = 'max-w-xl',
  ariaLabel,
}) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  const shouldReduceMotion = useReducedMotion();
  useAccessibleDialog({ isOpen, onClose, dialogRef });

  if (!isOpen) return null;

  const titleId = 'accessible-dialog-title';
  const descId = 'accessible-dialog-desc';

  return (
    <motion.div
      role="presentation"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: shouldReduceMotion ? 0.01 : duration.fast }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/70 backdrop-blur-md"
      onClick={(e) => {
        // Close on backdrop click if clicking directly on overlay
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <motion.div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        aria-label={ariaLabel}
        tabIndex={-1}
        initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: 8 }}
        transition={shouldReduceMotion ? { duration: 0.01 } : springs.gentle}
        className={`w-full ${maxWidthClassName} bg-white dark:bg-zinc-950 border border-stone-300 dark:border-zinc-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] transition-colors focus:outline-none`}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-stone-200 dark:border-zinc-800 bg-stone-50/50 dark:bg-zinc-900/50 shrink-0">
          <div className="space-y-0.5 pr-4">
            <h2 id={titleId} className="text-base sm:text-lg font-bold text-ink dark:text-white tracking-tight">
              {title}
            </h2>
            {description && (
              <p id={descId} className="text-xs text-ink-muted dark:text-zinc-400">
                {description}
              </p>
            )}
          </div>
          <motion.button
            type="button"
            onClick={onClose}
            whileHover={shouldReduceMotion ? undefined : { scale: 1.08 }}
            whileTap={shouldReduceMotion ? undefined : { scale: 0.92 }}
            aria-label="Close dialog"
            className="p-2 rounded-xl text-ink-muted hover:text-ink hover:bg-stone-200/80 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-zinc-800 transition-colors focus-visible-ring cursor-pointer"
          >
            <X className="w-5 h-5" />
          </motion.button>
        </div>

        {/* Content body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {children}
        </div>
      </motion.div>
    </motion.div>
  );
};
