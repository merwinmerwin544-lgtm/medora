import React, { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface DrawerPortalProps {
  open: boolean;
  onClose: () => void;
  ariaLabel: string;
  maxWidthClass?: string;
  header: ReactNode;
  children: ReactNode;
}

/**
 * Shared slide-over drawer rendered into document.body via a React portal so
 * parent Framer Motion transforms or overflow rules can never clip scrolling.
 * Header stays pinned while only the body container scrolls vertically.
 */
export const DrawerPortal: React.FC<DrawerPortalProps> = ({
  open,
  onClose,
  ariaLabel,
  maxWidthClass = 'max-w-2xl',
  header,
  children,
}) => {
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex justify-end bg-purple-950/28 backdrop-blur-[3px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
    >
      <div
        className={`w-full ${maxWidthClass} h-[100dvh] max-h-[100dvh] flex flex-col glass-panel glass-panel-strong border-l border-white/90 sm:rounded-l-3xl shadow-2xl overflow-hidden`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shrink-0 sticky top-0 z-10 px-5 sm:px-6 pt-5 pb-4 border-b border-purple-900/10 bg-white/60 backdrop-blur-md">
          {header}
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain medora-scroll px-5 sm:px-6 py-5 pb-8 space-y-5">
          {children}
        </div>
      </div>
    </div>,
    document.body
  );
};

interface ModalPortalProps {
  open: boolean;
  onClose: () => void;
  ariaLabel: string;
  maxWidthClass?: string;
  header: ReactNode;
  children: ReactNode;
}

/**
 * Shared centered modal rendered into document.body with pinned header and
 * smooth internal vertical scroll constrained cleanly to the viewport height.
 */
export const ModalPortal: React.FC<ModalPortalProps> = ({
  open,
  onClose,
  ariaLabel,
  maxWidthClass = 'max-w-3xl',
  header,
  children,
}) => {
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-5 bg-purple-950/28 backdrop-blur-[3px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
    >
      <div
        className={`w-full ${maxWidthClass} max-h-[90dvh] flex flex-col rounded-3xl glass-panel glass-panel-strong border border-white/90 shadow-2xl overflow-hidden`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shrink-0 px-5 sm:px-7 pt-5 sm:pt-6 pb-4 border-b border-purple-900/10 bg-white/60 backdrop-blur-md">
          {header}
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain medora-scroll px-5 sm:px-7 py-5 pb-6 space-y-5">
          {children}
        </div>
      </div>
    </div>,
    document.body
  );
};
