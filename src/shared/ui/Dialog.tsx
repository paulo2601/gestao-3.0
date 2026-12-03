import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { Button } from './Button';

interface DialogProps {
  open: boolean;
  title: string;
  description?: string | undefined;
  variant?: string | undefined;
  children?: ReactNode;
  footer?: ReactNode;
  confirmLabel?: string;
  backLabel?: string;
  loading?: boolean;
  onConfirm?: (() => void) | undefined;
  onBack?: (() => void) | undefined;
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

export function Dialog({
  open,
  title,
  description,
  variant,
  children,
  footer,
  confirmLabel = 'Salvar',
  backLabel = 'Voltar',
  loading = false,
  onConfirm,
  onBack,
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
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const firstFocusable = dialogRef.current?.querySelector<HTMLElement>(focusableSelector);
    firstFocusable?.focus();

    return () => {
      document.body.style.overflow = previousOverflow;
      previousActiveElement?.focus();
    };
  }, [open]);

  useEffect(() => {
    const wasLoading = previousLoadingRef.current;
    previousLoadingRef.current = loading;
    if (!open || variant !== 'quick-entry' || !wasLoading || loading) return;

    const content = dialogRef.current?.querySelector<HTMLElement>('.ui-dialog__content');
    requestAnimationFrame(() => {
      content?.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }, [loading, open, variant]);

  useEffect(() => {
    if (!open || variant !== 'quick-entry') return;
    const content = dialogRef.current?.querySelector<HTMLElement>('.ui-dialog__content');
    if (!content) return;

    const timers = new Map<HTMLElement, number>();
    const scheduleDismiss = (node: HTMLElement) => {
      if (timers.has(node)) return;
      const delay = node.classList.contains('ui-feedback--danger') ? 4000 : 2000;
      const timer = window.setTimeout(() => {
        node.style.transition = 'opacity 180ms ease, max-height 180ms ease, margin 180ms ease, padding 180ms ease';
        node.style.opacity = '0';
        node.style.maxHeight = '0';
        node.style.margin = '0';
        node.style.paddingTop = '0';
        node.style.paddingBottom = '0';
        node.style.overflow = 'hidden';
        window.setTimeout(() => { node.style.display = 'none'; }, 190);
        timers.delete(node);
      }, delay);
      timers.set(node, timer);
    };

    const scan = () => content.querySelectorAll<HTMLElement>('.ui-feedback').forEach(scheduleDismiss);
    scan();
    const observer = new MutationObserver(scan);
    observer.observe(content, { childList: true, subtree: true });

    return () => {
      observer.disconnect();
      timers.forEach((timer) => window.clearTimeout(timer));
      timers.clear();
    };
  }, [open, variant]);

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
            <Button variant="secondary" size="sm" disabled={loading} onClick={() => { if (window.confirm('Atualizar esta tela? Alterações não salvas poderão ser perdidas.')) window.location.reload(); }}>↻ Atualizar</Button>
            <div className="ui-dialog__heading">
              <h2 id={titleId}>{title}</h2>
              {description && <p id={descriptionId}>{description}</p>}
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
            {footer ?? <Button onClick={onConfirm} loading={loading}>{confirmLabel}</Button>}
          </footer>
        )}
      </section>
    </div>
  );
}
