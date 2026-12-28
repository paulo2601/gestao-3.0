import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { Button } from './Button';
import { Pencil, Info, Wallet, Save, X } from 'lucide-react';
import approvedEditStyles from '../../modules/finance/ui/personal-purchase-edit.css?raw';

declare const __GESTAO_APP_VARIANT__: 'primary' | 'secondary';

interface EditSummary {
  name: string;
  subtitle?: string;
  details?: readonly { label: string; value: ReactNode }[];
  amount?: string;
  amountLabel?: string;
}

const standardEditStyles = `
@media screen {
 .ui-dialog[data-variant="personal-purchase-edit"] .standard-edit-layout .purchase-edit-form>.purchase-edit-fields{display:block!important}
 .ui-dialog[data-variant="personal-purchase-edit"] .standard-edit-layout .finance-form-grid,
 .ui-dialog[data-variant="personal-purchase-edit"] .standard-edit-layout .personal-settlements-v3__form,
 .ui-dialog[data-variant="personal-purchase-edit"] .standard-edit-layout .budget-workspace__form{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 16px;width:100%;max-width:none;margin:0;padding:0;align-items:start}
 .ui-dialog[data-variant="personal-purchase-edit"] .standard-edit-layout .ui-feedback,
 .ui-dialog[data-variant="personal-purchase-edit"] .standard-edit-layout .dialog__actions,
 .ui-dialog[data-variant="personal-purchase-edit"] .standard-edit-layout .finance-actions{grid-column:1/-1}
 .ui-dialog[data-variant="personal-purchase-edit"] .standard-edit-layout .purchase-edit-fields>.ui-feedback{margin-bottom:12px}
 .ui-dialog[data-variant="personal-purchase-edit"] .standard-edit-layout .purchase-edit-fields button[type="submit"]{min-height:42px;border-radius:10px}
 .ui-dialog[data-variant="personal-purchase-edit"] .standard-edit-layout .purchase-edit-summary__details{margin-bottom:8px}
 .ui-dialog[data-variant="personal-purchase-edit"] .standard-edit-layout .purchase-edit-fields .ui-field:has(textarea){grid-column:1/-1}
}
@media screen and (max-width:620px){
 .ui-dialog[data-variant="personal-purchase-edit"] .standard-edit-layout .finance-form-grid,
 .ui-dialog[data-variant="personal-purchase-edit"] .standard-edit-layout .personal-settlements-v3__form,
 .ui-dialog[data-variant="personal-purchase-edit"] .standard-edit-layout .budget-workspace__form{grid-template-columns:minmax(0,1fr)}
}
`;

interface DialogProps {
  open: boolean;
  title: string;
  description?: string | undefined;
  variant?: string | undefined;
  children?: ReactNode;
  footer?: ReactNode;
  headerActions?: ReactNode;
  editSummary?: EditSummary | undefined;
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
  editSummary,
  confirmLabel = 'Salvar',
  backLabel = 'Voltar',
  loading = false,
  onConfirm,
  onBack,
  onRefresh,
  onClose,
}: DialogProps) {
  const standardEdit = __GESTAO_APP_VARIANT__ === 'secondary' && !variant && (/^Editar(?:\s|$)/i.test(title) || !!editSummary);
  const effectiveVariant = standardEdit ? 'personal-purchase-edit' : variant;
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
    <div className="ui-dialog-backdrop" data-variant={effectiveVariant} role="presentation">
      <section
        ref={dialogRef}
        className="ui-dialog"
        data-variant={effectiveVariant}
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

        <div className="ui-dialog__content">{standardEdit ? <div className="purchase-edit-layout standard-edit-layout">
          <style>{approvedEditStyles}</style><style>{standardEditStyles}</style>
          <aside className="purchase-edit-summary" aria-label="Resumo da edição">
            <div className="purchase-edit-summary__identity"><span className="purchase-edit-summary__symbol"><Pencil size={25} aria-hidden="true"/></span><div><h3>{editSummary?.name || title}</h3><p>{editSummary?.subtitle || description || 'Altere as informações do cadastro.'}</p></div></div>
            {!!editSummary?.details?.length && <dl className="purchase-edit-summary__details">{editSummary.details.map((detail,index)=><div key={index}><dt>{detail.label}</dt><dd>{detail.value}</dd></div>)}</dl>}
            {editSummary?.amount !== undefined && <div className="purchase-edit-summary__amount"><Wallet size={25} aria-hidden="true"/><div><span>{editSummary.amountLabel || 'Valor'}</span><strong>{editSummary.amount}</strong></div></div>}
          </aside>
          <section className="purchase-edit-form" aria-label="Dados da edição"><h3 className="purchase-edit-form__title"><Info size={20} aria-hidden="true"/>Dados da edição</h3><div className="purchase-edit-fields">{children}</div></section>
        </div> : children}</div>

        {(footer || onConfirm) && (
          <footer className="ui-dialog__footer">
            {footer ?? <>{standardEdit&&<Button variant="secondary" disabled={loading} onClick={onBack??onClose}><X size={17} aria-hidden="true"/>Cancelar</Button>}<Button onClick={() => {
              onConfirm?.();
              // Synchronous validation can return the same error without toggling loading.
              window.requestAnimationFrame(() => {
                dialogRef.current?.querySelector<HTMLElement>('.ui-feedback--danger, .ui-feedback--warning')?.scrollIntoView({ block: 'center', behavior: 'auto' });
              });
            }} loading={loading}>{standardEdit&&<Save size={17} aria-hidden="true"/>}{standardEdit&&confirmLabel==='Salvar'?'Salvar alterações':confirmLabel}</Button></>}
          </footer>
        )}
      </section>
    </div>
  );
}
