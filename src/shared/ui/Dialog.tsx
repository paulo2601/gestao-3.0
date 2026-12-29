import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { Button } from './Button';
import { Pencil, Info, Wallet, Save, X, ArrowLeftRight, Landmark, CreditCard, ClipboardCheck } from 'lucide-react';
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

const personalFormStyles = `
@media screen {
 .ui-dialog[data-variant="personal-standard-form"] .ui-dialog__content{background:var(--surface-subtle,#eef2f6);padding:clamp(12px,3vw,36px)}
 .personal-standard-form{width:100%;max-width:1160px;box-sizing:border-box;margin:0 auto;padding:clamp(16px,3vw,34px);background:var(--surface,#fff);border:1px solid var(--border,#dce3eb);border-radius:18px;box-shadow:0 8px 28px #152b4010;display:grid;gap:24px}
 .personal-standard-form__banner{display:flex;align-items:center;gap:16px;padding-bottom:18px;border-bottom:1px solid var(--border,#dce3eb)}
 .personal-standard-form__banner>span{display:grid;place-items:center;flex:none;width:56px;height:56px;border-radius:14px;background:#e3f5e9;color:#137746}
 .personal-standard-form__banner h3{margin:0;font-size:clamp(1.15rem,2vw,1.6rem);line-height:1.2}
 .personal-standard-form__banner p{margin:5px 0 0;color:var(--muted,#64748b);font-size:.9rem}
 .personal-standard-form__fields{min-width:0;display:grid;gap:14px}
 .personal-standard-form .finance-form-grid,.personal-standard-form .planning-payments__filters,.personal-standard-form .personal-benefits__form{width:100%;max-width:none;box-sizing:border-box;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-items:start;gap:18px 24px;padding:0;margin:0}
 .personal-standard-form .ui-field{min-width:0;margin:0}
 .personal-standard-form .ui-input-shell{min-height:46px;border-radius:10px}
 .personal-standard-form .ui-feedback,.personal-standard-form .finance-actions,.personal-standard-form .dialog__actions{grid-column:1/-1}
 .ui-dialog[data-variant="personal-standard-form"] .ui-dialog__footer{width:min(1160px,100%);box-sizing:border-box;margin:0 auto;gap:10px;justify-content:flex-end;padding:14px clamp(12px,3vw,28px);border-top:1px solid var(--border,#dce3eb)}
 .ui-dialog[data-variant="personal-standard-form"] .ui-dialog__footer .ui-button{min-height:44px;border-radius:10px;min-width:108px;gap:8px}
 .personal-standard-form--payment{max-width:1040px}
 .personal-standard-form--payment .payment-app{max-width:none;width:100%;grid-template-columns:repeat(2,minmax(0,1fr));gap:15px 22px}
 .personal-standard-form--payment .payment-app> :is(.payment-app__hero,.payment-app__totals,.payment-app__modes,.payment-app__fields,.payment-app__result,.ui-feedback,.summary-batch-progress,small){grid-column:1/-1}
 .personal-standard-form--payment .payment-app__hero{background:#e3f5e9;color:#174c34;border-color:#c6e7d3;border-radius:14px;box-shadow:none;padding:14px 18px}
 .personal-standard-form--payment .payment-app__hero span{color:#236446}
 .personal-standard-form--payment .payment-app__totals>div{min-height:0;padding:12px 14px;border-radius:12px;background:#edf3fc;color:#2455a0;border-color:#d4e1f7}
 .personal-standard-form--payment .payment-app__totals>div:nth-child(2){background:#e9f8ef;color:#14613b;border-color:#ccebd8}
 .personal-standard-form--payment .payment-app__totals>div:nth-child(3){background:#fff2e2;color:#9a4b0a;border-color:#f1d9bb}
 .personal-standard-form--payment .payment-app__totals span{color:inherit}
 .personal-standard-form--payment .payment-app__totals strong{font-size:clamp(.95rem,2vw,1.35rem);font-variant-numeric:tabular-nums}
 .personal-standard-form--payment .payment-app__modes .ui-button{min-height:42px;border-radius:10px}
 .personal-standard-form--payment .payment-app__result{box-shadow:none;border-radius:12px;background:var(--surface-subtle,#f4f7fa)}
}
@media screen and (max-width:650px){
 .personal-standard-form{padding:14px;gap:16px;border-radius:14px}
 .personal-standard-form .finance-form-grid,.personal-standard-form .planning-payments__filters,.personal-standard-form .personal-benefits__form,.personal-standard-form--payment .payment-app{grid-template-columns:minmax(0,1fr);gap:12px}
 .personal-standard-form--payment .payment-app__fields{grid-template-columns:minmax(0,1fr)}
 .personal-standard-form--payment .payment-app__totals>div{padding:8px 5px;gap:5px}
 .personal-standard-form--payment .payment-app__totals strong{font-size:clamp(.72rem,3.1vw,1rem);white-space:nowrap}
 .ui-dialog[data-variant="personal-standard-form"] .ui-dialog__footer .ui-button{flex:1;min-width:0}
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
  const standardForm = __GESTAO_APP_VARIANT__ === 'secondary' && !variant && !standardEdit && /^(?:Nov[oa]|Adicionar|Cadastrar|Registrar|Pagar|Receber|Planejar|Configurar)(?:\s|$)/i.test(title) && Boolean(onConfirm || footer);
  const paymentForm = standardForm && /^(?:Registrar (?:pagamento|recebimento)|Pagar|Receber)/i.test(title);
  const FormIcon = /transfer/i.test(title) ? ArrowLeftRight : /banco|conta bancária/i.test(title) ? Landmark : /cartão/i.test(title) ? CreditCard : paymentForm ? Wallet : ClipboardCheck;
  const effectiveVariant = standardEdit ? 'personal-purchase-edit' : standardForm ? 'personal-standard-form' : variant;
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
        </div> : standardForm ? <div className={`personal-standard-form${paymentForm?' personal-standard-form--payment':''}`}>
          <style>{personalFormStyles}</style>
          {!paymentForm&&<div className="personal-standard-form__banner"><span><FormIcon size={28} aria-hidden="true"/></span><div><h3>{title}</h3>{description&&<p>{description}</p>}</div></div>}
          <div className="personal-standard-form__fields">{children}</div>
        </div> : children}</div>

        {(footer || onConfirm) && (
          <footer className="ui-dialog__footer">
            {footer ?? <>{(standardEdit||standardForm)&&<Button variant="secondary" disabled={loading} onClick={onBack??onClose}><X size={17} aria-hidden="true"/>Cancelar</Button>}<Button onClick={() => {
              onConfirm?.();
              // Synchronous validation can return the same error without toggling loading.
              window.requestAnimationFrame(() => {
                dialogRef.current?.querySelector<HTMLElement>('.ui-feedback--danger, .ui-feedback--warning')?.scrollIntoView({ block: 'center', behavior: 'auto' });
              });
            }} loading={loading}>{standardEdit?<Save size={17} aria-hidden="true"/>:standardForm?<FormIcon size={17} aria-hidden="true"/>:null}{standardEdit&&confirmLabel==='Salvar'?'Salvar alterações':confirmLabel}</Button></>}
          </footer>
        )}
      </section>
    </div>
  );
}
