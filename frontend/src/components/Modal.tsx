'use client';
import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import clsx from 'clsx';
import { Icon } from '@/components/Icon';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  /** Pin action buttons below scrollable body */
  footer?: React.ReactNode;
}

const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
  '[contenteditable="true"]',
].join(',');

/** Open dialogs, innermost last. Only the top one answers Escape and Tab; the page stays locked while any is open. */
const openPanels: HTMLElement[] = [];

/**
 * Accessible dialog: announced as a modal with its title, focus moves in on
 * open (to a field marked autoFocus, else the dialog itself), Tab stays
 * inside, Escape closes, and focus goes back to whatever opened it.
 */
export default function Modal({
  open,
  onClose,
  title,
  children,
  size = 'md',
  footer,
}: ModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  // Parents pass inline handlers; read the latest without re-running the open effect.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  // A press that starts inside the panel and ends on the backdrop (a drag,
  // a text selection) must not close the dialog.
  const pressStartedOnBackdrop = useRef(false);

  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    if (!panel) return;

    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    openPanels.push(panel);
    if (openPanels.length === 1) document.body.style.overflow = 'hidden';

    // A field with autoFocus has already taken focus; otherwise focus the dialog.
    if (!panel.contains(document.activeElement)) panel.focus({ preventScroll: true });

    const onKeyDown = (e: KeyboardEvent) => {
      if (openPanels[openPanels.length - 1] !== panel) return;

      if (e.key === 'Escape') {
        // A menu or picker inside the dialog already used this Escape to close itself.
        if (e.defaultPrevented) return;
        e.preventDefault();
        onCloseRef.current();
        return;
      }

      if (e.key !== 'Tab') return;
      const active = document.activeElement;
      // Focus inside a portalled picker (outside the panel) manages its own Tab.
      if (active && active !== document.body && active !== panel && !panel.contains(active)) return;
      const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (el) => el.getClientRects().length > 0,
      );
      if (items.length === 0) {
        e.preventDefault();
        panel.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && (active === first || active === panel || !panel.contains(active))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !panel.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      const i = openPanels.indexOf(panel);
      if (i >= 0) openPanels.splice(i, 1);
      if (openPanels.length === 0) document.body.style.overflow = '';
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [open]);

  if (!open) return null;

  const sizeClass = {
    sm: 'max-w-sm',
    md: 'max-w-md',
    lg: 'max-w-2xl',
    xl: 'max-w-3xl',
  }[size];

  return createPortal(
    <div
      className="app-glass fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/20"
      onPointerDown={(e) => {
        pressStartedOnBackdrop.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && pressStartedOnBackdrop.current) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={clsx(
          'flex max-h-[min(92vh,880px)] w-full flex-col overflow-hidden glass-sheet rounded-3xl outline-none',
          sizeClass,
        )}
      >
        <div className="flex shrink-0 items-center justify-between gap-4 border-b border-border px-6 py-4">
          <h2 id={titleId} className="min-w-0 truncate text-lg font-bold text-primary">
            {title || ' '}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-1.5 grid size-8 shrink-0 place-items-center rounded-lg text-text-muted transition-colors hover:bg-neutral-100 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black/20"
          >
            <Icon name="close" size={20} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-5">
          {children}
        </div>
        {footer && (
          <div className="shrink-0 border-t border-neutral-100 px-6 py-4">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
