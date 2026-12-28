import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { Button } from './Button';

interface DialogProps {
  open: boolean;
  title: string;
  description?: string | undefined;
  variant?: string | undefined;
  children?: ReactNode;
  footer?: ReactNode;
  headerActions?: ReactNode;
  confirmLabel?: string;
  backLabel?: string;
  loading?: boolean;
  onConfirm?: (() => void) | undefined;
  onBack?: (() => void) | undefined;
  onRefresh?: (() => void) | undefined;
  onClose: () => void;
}

const focusableSelector = [
  'button:not([disabled])',
  '[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

// Multiple dialogs may overlap during a transition. Restore scrolling only when the last closes.
let activeScrollLocks = 0;
let originalBodyOverflow = '';
function lockPageScroll() {
  if (activeScrollLocks === 0) {
    originalBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  activeScrollLocks += 1;
  return () => {
    activeScrollLocks = Math.max(0, activeScrollLocks - 1);
    if (activeScrollLocks === 0) {
      document.body.style.overflow = originalBodyOverflow;
    }
  };
}

export function Dialog({
  open,
  title,
  description,
  variant,
  children,
  footer,
  headerActions,
  confirmLabel = 'Salvar',
  backLabel = 'Voltar',
  loading = false,
  onConfirm,
  onBack,
  onRefresh,
  onClose,
}: DialogProps) {
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef<HTMLElement>(null);
  const previousLoadingRef = useRef(loading);

  useEffect(() => {
    if (!open) return;

    const previousActiveElement = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    const unlockPageScroll = lockPageScroll();

    const firstFocusable = dialogRef.current?.querySelector<HTMLElement>(focusableSelector);
    firstFocusable?.focus({ preventScroll: true });

    return () => {
      unlockPageScroll();
      previousActiveElement?.focus();
    };
  }, [open]);

  useEffect(() => {
    const wasLoading = previousLoadingRef.current;
    previousLoadingRef.current = loading;
    if (!open || !wasLoading || loading) return;

    const frame = window.requestAnimationFrame(() => {
      const error = dialogRef.current?.querySelector<HTMLElement>('.ui-feedback--danger, .ui-feedback--warning');
      if (error) {
        error.scrollIntoView({ block: 'center', behavior: 'auto' });
      } else if (variant === 'quick-entry' || variant === 'quick-entry-personal') {
        dialogRef.current?.querySelector<HTMLElement>('.ui-dialog__content')?.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [loading, open, variant]);

  if (!open) return null;

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape' && !loading) {
      event.preventDefault();
      onClose();
      return;
    }

    if (event.key !== 'Tab') return;

    const focusable = Array.from(
      dialogRef.current?.querySelectorAll<HTMLElement>(focusableSelector) ?? [],
    );
    if (focusable.length === 0) {
      event.preventDefault();
      dialogRef.current?.focus();
      return;
    }

    const first = focusable[0]!;
    const last = focusable[focusable.length - 1]!;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <div className="ui-dialog-backdrop" data-variant={variant} role="presentation">
      <section
        ref={dialogRef}
        className="ui-dialog"
        data-variant={variant}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        onKeyDown={handleKeyDown}
      >
        <header className="ui-dialog__header">
          <div className="ui-dialog__header-main">
            <Button
              variant="primary"
              size="sm"
              onClick={onBack ?? onClose}
              disabled={loading}
            >
              ← {backLabel}
            </Button>
            <Button variant="secondary" size="sm" disabled={loading} onClick={() => { if (onRefresh) { onRefresh(); return; } if (window.confirm('Atualizar esta tela? Alterações não salvas poderão ser perdidas.')) window.location.reload(); }}>↻ Atualizar</Button>
            <div className="ui-dialog__heading">
              <h2 id={titleId}>{title}</h2>
              {description && <p id={descriptionId}>{description}</p>}
              {headerActions}
            </div>
          </div>

          <Button
            variant="tertiary"
            size="sm"
            className="ui-dialog__close"
            onClick={onClose}
            aria-label="Fechar"
            title="Fechar"
            disabled={loading}
          >
            ×
          </Button>
        </header>

        <div className="ui-dialog__content">{children}</div>

        {(footer || onConfirm) && (
          <footer className="ui-dialog__footer">
            {footer ?? <Button onClick={() => {
              onConfirm?.();
              // Synchronous validation can return the same error without toggling loading.
              window.requestAnimationFrame(() => {
                dialogRef.current?.querySelector<HTMLElement>('.ui-feedback--danger, .ui-feedback--warning')?.scrollIntoView({ block: 'center', behavior: 'auto' });
              });
            }} loading={loading}>{confirmLabel}</Button>}
          </footer>
        )}
      </section>
    </div>
  );
}
