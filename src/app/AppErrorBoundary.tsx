import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from '../shared/ui/Button';
import { Feedback } from '../shared/ui/Feedback';

declare const __BUILD_VERSION__: string;
declare const __GESTAO_APP_VARIANT__: 'primary' | 'secondary';

const isChunkLoadError = (error: Error) => /failed to fetch dynamically imported module|error loading dynamically imported module|importing a module script failed|loading chunk|chunkloaderror|unable to preload css|failed to load module script/i.test(`${error.name}: ${error.message}`);

interface Props { children: ReactNode; }
interface State { hasError: boolean; diagnostic?: string; componentStack?: string; }

export class AppErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, diagnostic: `${error.name}: ${error.message}`.slice(0, 500) };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Falha inesperada na interface do Gestão 3.0', error, info);
    if (__GESTAO_APP_VARIANT__ === 'secondary') this.setState({componentStack: (info.componentStack ?? '').slice(0,1800)});
    // A deployment can replace a lazy-loaded asset while an older app is open.
    // Recover once per build pair, only for chunk errors in the personal app.
    if (__GESTAO_APP_VARIANT__ === 'secondary' && isChunkLoadError(error)) {
      void this.recoverObsoleteBuild();
    }
  }

  private recoverObsoleteBuild = async () => {
    try {
      const response = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
      if (!response.ok) return;
      const payload = await response.json() as { version?: string };
      if (!payload.version) return;
      // Even the current build can encounter a transient failed module request.
      // Reload at most once for each build pair in this tab, never for ordinary form errors.
      const key = 'gestao-chunk-recovery';
      const attempt = `${__BUILD_VERSION__}:${payload.version}`;
      if (sessionStorage.getItem(key) === attempt) return;
      sessionStorage.setItem(key, attempt);
      this.reload();
    } catch {
      // Preserve the visible diagnostic and manual recovery if offline.
    }
  };

  private reload = () => {
    if (__GESTAO_APP_VARIANT__ !== 'secondary') {
      window.location.reload();
      return;
    }
    const url = new URL(window.location.href);
    url.searchParams.set('_refresh', String(Date.now()));
    window.location.replace(url.toString());
  };

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <main className="app-page app-page--centered" role="alert">
        <Feedback
          tone="danger"
          title="Não foi possível exibir esta tela"
          message={__GESTAO_APP_VARIANT__ === 'secondary' ? "A aplicação encontrou um erro inesperado. Antes de repetir um lançamento, confira se ele já foi salvo. Os detalhes técnicos estão abaixo." : "A aplicação encontrou um erro inesperado. Nenhuma alteração nova foi enviada por esta tela após a falha."}
          persistent
        />
        <details open={__GESTAO_APP_VARIANT__ === 'secondary' ? true : undefined}><summary>Detalhes técnicos do erro</summary><p style={{overflowWrap:'anywhere',userSelect:'text'}}>{this.state.diagnostic || 'Erro sem detalhes disponíveis'}</p>{__GESTAO_APP_VARIANT__ === 'secondary' && <><p>Versão: {__BUILD_VERSION__.slice(0,12)} · Tela: {window.location.pathname}</p>{this.state.componentStack&&<pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',fontSize:'.75rem'}}>{this.state.componentStack}</pre>}</>}</details>
        <Button onClick={this.reload}>Recarregar aplicação</Button>
      </main>
    );
  }
}
