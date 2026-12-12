import { useEffect,useRef,useState } from 'react';
import { LockKeyhole,Mail,ShieldCheck,UserPlus,Users } from 'lucide-react';
import { getSupabaseClient } from '../../../shared/infrastructure/supabase/client';
import { Button } from '../../../shared/ui/Button';
import { Input } from '../../../shared/ui/Input';
import { Feedback } from '../../../shared/ui/Feedback';

type AccessRow={tenant_id:string;display_name:string;owner_email:string;status:'pending'|'active'|'blocked';created_at:string;invited_at:string|null};
const statusLabel={pending:'Aguardando primeiro acesso',active:'Ativo',blocked:'Bloqueado'} as const;
function message(error:unknown){return error instanceof Error?error.message:'Não foi possível concluir a operação.';}
export function PersonalAccessPanel(){
 const [rows,setRows]=useState<readonly AccessRow[]>([]);
 const [name,setName]=useState(''),[email,setEmail]=useState('');
 const [busy,setBusy]=useState(false),[loading,setLoading]=useState(true);
 const [error,setError]=useState(''),[notice,setNotice]=useState('');
 const lock=useRef(false);
 async function refresh(){
  setLoading(true);
  try{const result=await getSupabaseClient().rpc('list_personal_access');if(result.error)throw new Error(result.error.message);if(!Array.isArray(result.data))throw new Error('Resposta inválida.');setRows(result.data as AccessRow[]);}
  catch(e){setError(message(e));}finally{setLoading(false);}
 }
 useEffect(()=>{void refresh();},[]);
 async function invite(displayName:string,address:string){
  if(lock.current||displayName.trim().length<2||!/^\S+@\S+\.\S+$/.test(address.trim()))return;
  lock.current=true;setBusy(true);setError('');setNotice('');
  try{
   const result=await getSupabaseClient().functions.invoke<{sent?:boolean;error?:string}>('platform-invite-personal',{body:{name:displayName.trim(),email:address.trim().toLowerCase()}});
   if(result.error)throw new Error(result.error.message);
   if(result.data?.error)throw new Error(result.data.error);
   if(result.data?.sent!==true)throw new Error('O envio não foi confirmado.');
   setNotice('Solicitação de convite aceita. O destinatário deverá confirmar o e-mail e definir a própria senha.');setName('');setEmail('');
  }catch(e){setError(message(e));}finally{await refresh();lock.current=false;setBusy(false);}
 }
 async function changeStatus(row:AccessRow){
  if(lock.current)return;
  const blocked=row.status!=='blocked';
  if(!window.confirm(blocked?'Bloquear o acesso de '+row.display_name+'? Os dados serão preservados.':'Restabelecer o acesso de '+row.display_name+'?'))return;
  lock.current=true;setBusy(true);setError('');setNotice('');
  try{const result=await getSupabaseClient().rpc('set_personal_access_status',{p_tenant:row.tenant_id,p_blocked:blocked});if(result.error)throw new Error(result.error.message);setNotice(blocked?'Acesso bloqueado.':'Acesso restabelecido.');}
  catch(e){setError(message(e));}finally{await refresh();lock.current=false;setBusy(false);}
 }
 return <section className="portal-master__assignment personal-access-panel" aria-label="Gestão de acessos pessoais">
 <header className="personal-access-panel__head"><h2><Users size={22} aria-hidden="true"/> Gestão de acessos pessoais</h2><Button size="sm" variant="secondary" disabled={busy||loading} onClick={()=>void refresh()}>Atualizar</Button></header>
 <p><LockKeyhole size={16} aria-hidden="true"/> Ambientes exclusivos do Gestão Pessoal 3.0.2. Esta administração não exibe dados financeiros.</p>
 <div className="portal-master__summary"><div><small>Novos ambientes</small><strong>{rows.length}</strong></div><div><small>Ativos</small><strong>{rows.filter(r=>r.status==='active').length}</strong></div><div><small>Pendentes</small><strong>{rows.filter(r=>r.status==='pending').length}</strong></div></div>
 <form className="personal-access-panel__form" onSubmit={e=>{e.preventDefault();void invite(name,email);}}>
  <Input label="Nome" value={name} maxLength={160} onChange={e=>setName(e.target.value)} required disabled={busy}/>
  <Input label="E-mail" type="email" value={email} maxLength={320} onChange={e=>setEmail(e.target.value)} required disabled={busy}/>
  <Button type="submit" size="sm" loading={busy} disabled={name.trim().length<2||!/^\S+@\S+\.\S+$/.test(email.trim())}><UserPlus size={17} aria-hidden="true"/> Criar acesso e convidar</Button>
 </form>
 {error&&<Feedback tone="danger" title="Atenção" message={error}/>}
 {notice&&<Feedback tone="success" title="Acessos pessoais" message={notice}/>}
 <h3>Ambientes independentes</h3>
 {loading?<p role="status">Consultando acessos…</p>:rows.length===0?<p>Nenhum acesso independente cadastrado. Seu ambiente atual permanece inalterado.</p>:<div className="personal-access-panel__list">{rows.map(row=><article key={row.tenant_id} className="personal-access-panel__row"><ShieldCheck size={23} aria-hidden="true"/><div><strong>{row.display_name}</strong><small>{row.owner_email}</small></div><span>{statusLabel[row.status]}</span>{row.status==='pending'&&<Button variant="secondary" size="sm" disabled={busy} onClick={()=>void invite(row.display_name,row.owner_email)}><Mail size={16} aria-hidden="true"/> Reenviar convite</Button>}<Button size="sm" variant={row.status==='blocked'?'secondary':'danger'} disabled={busy} onClick={()=>void changeStatus(row)}>{row.status==='blocked'?'Desbloquear':'Bloquear'}</Button></article>)}</div>}
 </section>;
}
