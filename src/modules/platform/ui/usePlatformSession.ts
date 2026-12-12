import { useCallback, useEffect, useMemo, useState } from 'react';
import type { AuthUser } from '../application/AuthGateway';
import type { AccessContext, CompanySummary } from '../domain/AccessContext';
import {
  ALL_COMPANIES_ID,
  flattenAuthorizedCompanies,
  isCompanyAuthorized,
  resolveActiveCompanyId,
} from '../application/companyContext';
import { SupabaseAccessRepository } from '../infrastructure/SupabaseAccessRepository';
import { SupabaseAuthGateway } from '../infrastructure/SupabaseAuthGateway';
import { getSupabaseClient } from '../../../shared/infrastructure/supabase/client';

type SessionStatus = 'loading' | 'anonymous' | 'ready' | 'error';

export interface PlatformSession {
  status: SessionStatus;
  user: AuthUser | null;
  contexts: readonly AccessContext[];
  companies: readonly CompanySummary[];
  activeCompanyId: string | null;
  errorMessage: string | null;
  noticeMessage: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signInWithPasskey: () => Promise<void>;
  bootstrapFirstOwner: (input: { email: string; password: string; bootstrapCode: string; tenantName: string; companyName: string; }) => Promise<void>;
  signOut: () => Promise<void>;
  selectCompany: (companyId: string) => void;
}

declare const __GESTAO_APP_VARIANT__: 'primary' | 'secondary';
const PERSONAL_APP = __GESTAO_APP_VARIANT__ === 'secondary';
function scopeContexts(contexts: readonly AccessContext[]): readonly AccessContext[] {
  return contexts.map(context => ({...context, companies: context.companies.filter(company => PERSONAL_APP ? company.appVariant === 'secondary' : company.appVariant !== 'secondary')})).filter(context => context.companies.length > 0);
}
const ACCESS_CACHE_VERSION = PERSONAL_APP ? 'pessoal-isolado-v2' : 'app-variant-v2';
function companyStorageKey(userId: string): string { return `gestao.activeCompanyId:${userId}`; }
function accessStorageKey(userId: string): string { return `gestao.accessContexts:${ACCESS_CACHE_VERSION}:${userId}`; }
function readStoredContexts(userId: string): readonly AccessContext[] {
  try {
    const raw = window.localStorage.getItem(accessStorageKey(userId));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || !('contexts' in parsed)) return [];
    const candidate: unknown = (parsed as { contexts?: unknown }).contexts;
    if (!Array.isArray(candidate)) return [];
    return candidate.filter((context): context is AccessContext => {
      if (typeof context !== 'object' || context === null) return false;
      const value = context as Partial<AccessContext>;
      return typeof value.tenant === 'object' && value.tenant !== null && Array.isArray(value.companies);
    });
  } catch { return []; }
}
function storeContexts(userId: string, nextContexts: readonly AccessContext[]): void {
  try { window.localStorage.setItem(accessStorageKey(userId), JSON.stringify({ contexts: nextContexts, savedAt: Date.now() })); } catch { /* cache é apenas aceleração */ }
}
function clearStoredContexts(userId: string): void {
  try { window.localStorage.removeItem(accessStorageKey(userId)); } catch { /* armazenamento indisponível */ }
}
function readStoredCompany(userId: string): string | null {
  try { return window.localStorage.getItem(companyStorageKey(userId)); } catch { return null; }
}
function storeCompany(userId: string, companyId: string): void {
  try { window.localStorage.setItem(companyStorageKey(userId), companyId); } catch { /* armazenamento indisponível */ }
}

export function usePlatformSession(): PlatformSession {
  const authGateway = useMemo(() => new SupabaseAuthGateway(), []);
  const accessRepository = useMemo(() => new SupabaseAccessRepository(), []);
  const [status, setStatus] = useState<SessionStatus>('loading');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [contexts, setContexts] = useState<readonly AccessContext[]>([]);
  const [activeCompanyId, setActiveCompanyId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);

  const hydrateAccess = useCallback(async () => {
    const currentUser = await authGateway.getCurrentUser();
    if (!currentUser) { setUser(null); setContexts([]); setActiveCompanyId(null); setStatus('anonymous'); return; }
    const cachedContexts = scopeContexts(readStoredContexts(currentUser.id));
    const cachedCompanies = flattenAuthorizedCompanies(cachedContexts);
    if (!PERSONAL_APP && cachedCompanies.length > 0) {
      const storedCompanyId = readStoredCompany(currentUser.id);
      const cachedCompanyId = resolveActiveCompanyId(cachedCompanies, storedCompanyId);
      setUser(currentUser); setContexts(cachedContexts); setActiveCompanyId(cachedCompanyId);
      setErrorMessage(null); setNoticeMessage(null); setStatus('ready');
    }

    // A fresh login or password recovery can race the initial access lookup.
    // Refresh the auth token once before concluding that a new tenant has no companies.
    let nextContexts = scopeContexts(await accessRepository.listContextsForCurrentUser());
    let nextCompanies = flattenAuthorizedCompanies(nextContexts);
    if (PERSONAL_APP && nextCompanies.length === 0) {
      const claim = await getSupabaseClient().rpc('claim_personal_access');
      if (claim.error) throw claim.error;
      if (claim.data === true) {
        nextContexts = scopeContexts(await accessRepository.listContextsForCurrentUser());
        nextCompanies = flattenAuthorizedCompanies(nextContexts);
      }
    }
    if (nextCompanies.length === 0) {
      const refreshError = await authGateway.refreshSessionError();
      if (!refreshError) {
        nextContexts = scopeContexts(await accessRepository.listContextsForCurrentUser());
        nextCompanies = flattenAuthorizedCompanies(nextContexts);
      }
    }
    if (nextCompanies.length === 0) {
      clearStoredContexts(currentUser.id);
      setUser(currentUser); setContexts([]); setActiveCompanyId(null);
      setErrorMessage(PERSONAL_APP?'Seu acesso ao Gestão Pessoal não está autorizado. Verifique o convite ou entre em contato com o administrador.':'Não foi possível localizar uma empresa autorizada para este cadastro. Verifique o vínculo do usuário com a empresa.'); setStatus('anonymous'); return;
    }
    storeContexts(currentUser.id, nextContexts);
    const storedCompanyId = readStoredCompany(currentUser.id);
    const resolvedCompanyId = resolveActiveCompanyId(nextCompanies, storedCompanyId);
    setUser(currentUser); setContexts(nextContexts); setActiveCompanyId(resolvedCompanyId);
    if (resolvedCompanyId) storeCompany(currentUser.id, resolvedCompanyId);
    setErrorMessage(null); setNoticeMessage(null); setStatus('ready');
  }, [accessRepository, authGateway]);

  useEffect(() => {
    let cancelled=false;
    if(new URLSearchParams(window.location.search).get('recovery')==='1'||window.location.hash.includes('type=recovery')) { setStatus('anonymous'); return; }
    void (async()=>{
      try{
        // Restore the existing Supabase session without forcing a fresh login.
        if(cancelled)return;
        await hydrateAccess();
      }catch{if(!cancelled){setErrorMessage('Não foi possível iniciar a sessão.');setStatus('error');}}
    })();
    return()=>{cancelled=true;};
  }, [authGateway,hydrateAccess]);

  // The authorization check uses current server memberships, not a cached JWT claim.
  // Never globally revoke shared Supabase Auth sessions (the employee clock may use them).
  const readyUserId=status==='ready'?user?.id:null;
  useEffect(()=>{
    if(!PERSONAL_APP||!readyUserId||!activeCompanyId)return;
    let live=true;let checking=false;
    async function verify(){
      if(checking||!live||document.visibilityState==='hidden')return;
      checking=true;
      try{
        const fresh=scopeContexts(await accessRepository.listContextsForCurrentUser());
        if(!live)return;
        if(flattenAuthorizedCompanies(fresh).some(company=>company.id===activeCompanyId))return;
        clearStoredContexts(readyUserId!);
        try{window.localStorage.removeItem('gestao-home-overview-v17');window.localStorage.removeItem(companyStorageKey(readyUserId!));}catch{/* armazenamento indisponível */}
        setContexts([]);setActiveCompanyId(null);setUser(null);setErrorMessage('Seu acesso ao Gestão Pessoal não está mais autorizado. Entre em contato com o administrador.');setStatus('anonymous');
      }catch{/* A network failure does not change permissions on the server. */}
      finally{checking=false;}
    }
    const check=()=>{void verify();};
    const interval=window.setInterval(check,15000);
    window.addEventListener('focus',check);document.addEventListener('visibilitychange',check);
    return()=>{live=false;window.clearInterval(interval);window.removeEventListener('focus',check);document.removeEventListener('visibilitychange',check);};
  },[accessRepository,readyUserId,activeCompanyId]);

  const signIn = useCallback(async (email: string, password: string) => {
    setStatus('loading'); setErrorMessage(null); setNoticeMessage(null);
    try { await authGateway.signInWithPassword(email, password); await hydrateAccess(); }
    catch { setErrorMessage('E-mail ou senha inválidos, ou acesso indisponível.'); setStatus('anonymous'); }
  }, [authGateway, hydrateAccess]);

  const signInWithPasskey = useCallback(async () => {
    setErrorMessage(null);setNoticeMessage(null);
    try {
      await authGateway.signInWithPasskey();
      setStatus('loading');
      await hydrateAccess();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Não foi possível entrar com biometria.');
      setStatus('anonymous');
      throw error;
    }
  }, [authGateway, hydrateAccess]);

  const bootstrapFirstOwner = useCallback(async (input: { email: string; password: string; bootstrapCode: string; tenantName: string; companyName: string; }) => {
    setStatus('loading'); setErrorMessage(null); setNoticeMessage(null);
    try {
      const result = await authGateway.signUpFirstOwner(input);
      if (result.sessionCreated) { await hydrateAccess(); return; }
      setNoticeMessage('Primeiro acesso criado. Confirme o e-mail e depois entre normalmente.'); setStatus('anonymous');
    } catch { setErrorMessage('Não foi possível criar o primeiro acesso. Verifique o código inicial e os dados informados.'); setStatus('anonymous'); }
  }, [authGateway, hydrateAccess]);

  const signOut = useCallback(async () => {
    if (user) clearStoredContexts(user.id);
    if (PERSONAL_APP) { try { window.localStorage.removeItem('gestao-home-overview-v17'); } catch { /* storage unavailable */ } }
    await authGateway.signOut(); try{window.localStorage.removeItem('gestao.biometric.unlock');}catch{/* preferência indisponível */} setUser(null); setContexts([]); setActiveCompanyId(null); setErrorMessage(null); setNoticeMessage(null); setStatus('anonymous');
  }, [authGateway, user]);

  const companies = flattenAuthorizedCompanies(scopeContexts(contexts));
  const selectCompany = useCallback((companyId: string) => {
    if (companyId === ALL_COMPANIES_ID && companies.length > 1) {
      setActiveCompanyId(ALL_COMPANIES_ID);
      if (user) storeCompany(user.id, ALL_COMPANIES_ID);
      return;
    }
    if (isCompanyAuthorized(companies, companyId)) {
      setActiveCompanyId(companyId);
      if (user) storeCompany(user.id, companyId);
    }
  }, [companies, user]);

  return { status, user, contexts: scopeContexts(contexts), companies, activeCompanyId: PERSONAL_APP ? (companies[0]?.id ?? null) : activeCompanyId, errorMessage, noticeMessage, signIn, signInWithPasskey, bootstrapFirstOwner, signOut, selectCompany };
}
