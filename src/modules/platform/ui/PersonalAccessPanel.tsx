import { useCallback,useEffect,useRef,useState } from 'react';
import { LockKeyhole,Mail,ShieldCheck,Trash2,UserPlus,Users } from 'lucide-react';
import { loadPersonalAccess, invitePersonalAccess, setPersonalAccessStatus, revokePersonalAccess, type PersonalAccessRow } from '../infrastructure/PortalMasterRepository';
import { Dialog } from '../../../shared/ui/Dialog';
import './PortalMasterPage.css';
import { Button } from '../../../shared/ui/Button';
import { Input } from '../../../shared/ui/Input';
import { Feedback } from '../../../shared/ui/Feedback';

type AccessRow=PersonalAccessRow;
const statusLabel={pending:'Aguardando primeiro acesso',active:'Ativo',blocked:'Bloqueado'} as const;
function message(error:unknown){return error instanceof Error?error.message:'Não foi possível concluir a operação.';}
export function PersonalAccessPanel(){
 const [rows,setRows]=useState<readonly AccessRow[]>([]);
 const [name,setName]=useState(''),[email,setEmail]=useState('');
 const [busy,setBusy]=useState(false),[loading,setLoading]=useState(true);
 const [error,setError]=useState(''),[notice,setNotice]=useState('');
 const lock=useRef(false);
 const [confirmTarget,setConfirmTarget]=useState<AccessRow|null>(null);
 const [deleteTarget,setDeleteTarget]=useState<AccessRow|null>(null);
 const refresh=useCallback(async()=>{
  setLoading(true);
  try{setRows(await loadPersonalAccess());}
  catch(e){setError(message(e));}finally{setLoading(false);}
 },[]);
 useEffect(()=>{void refresh();},[refresh]);
 async function invite(displayName:string,address:string){
  if(lock.current||displayName.trim().length<2||!/^\S+@\S+\.\S+$/.test(address.trim()))return;
  lock.current=true;setBusy(true);setError('');setNotice('');
  try{
   await invitePersonalAccess(displayName,address);
   setNotice('Solicitação de convite aceita. O destinatário deverá confirmar o e-mail e definir a própria senha.');setName('');setEmail('');
  }catch(e){setError(message(e));}finally{await refresh();lock.current=false;setBusy(false);}
 }
 async function changeStatus(row:AccessRow){
  if(lock.current)return;
  const blocked=row.status!=='blocked';
  lock.current=true;setBusy(true);setError('');setNotice('');
  try{await setPersonalAccessStatus(row.tenant_id,blocked);setConfirmTarget(null);setNotice(blocked?'Acesso bloqueado.':'Acesso restabelecido.');}
  catch(e){setError(message(e));}finally{await refresh();lock.current=false;setBusy(false);}
 }
 async function removeAccess(row:AccessRow){
  if(lock.current)return;
  lock.current=true;setBusy(true);setError('');setNotice('');
  try{await revokePersonalAccess(row.tenant_id);setRows(current=>current.filter(item=>item.tenant_id!==row.tenant_id));setDeleteTarget(null);setNotice('Acesso excluído. Convites anteriores não poderão ativar este ambiente.');}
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
 {loading?<p role="status">Consultando acessos…</p>:rows.length===0?<p>Nenhum acesso independente cadastrado. Seu ambiente atual permanece inalterado.</p>:<div className="personal-access-panel__list">{rows.map(row=><article key={row.tenant_id} className="personal-access-panel__row"><ShieldCheck size={23} aria-hidden="true"/><div><strong>{row.display_name}</strong><small>{row.owner_email}</small></div><span>{statusLabel[row.status]}</span>{row.status==='pending'&&<Button variant="secondary" size="sm" disabled={busy} onClick={()=>void invite(row.display_name,row.owner_email)}><Mail size={16} aria-hidden="true"/> Reenviar convite</Button>}<Button size="sm" variant={row.status==='blocked'?'secondary':'danger'} disabled={busy} onClick={()=>setConfirmTarget(row)}>{row.status==='blocked'?'Desbloquear':'Bloquear'}</Button><Button size="sm" variant="danger" disabled={busy} onClick={()=>{setError('');setDeleteTarget(row);}}><Trash2 size={16} aria-hidden="true"/> Excluir</Button></article>)}</div>}
 <Dialog open={confirmTarget!==null} variant="expense-batch" title={confirmTarget?.status==='blocked'?'Restabelecer acesso':'Bloquear acesso'} description={confirmTarget?.display_name} loading={busy} onClose={()=>{if(!busy)setConfirmTarget(null);}} footer={<><Button variant="secondary" disabled={busy} onClick={()=>setConfirmTarget(null)}>Cancelar</Button><Button variant={confirmTarget?.status==='blocked'?'primary':'danger'} loading={busy} onClick={()=>{if(confirmTarget)void changeStatus(confirmTarget);}}>Confirmar</Button></>}>
 <p>{confirmTarget?.status==='blocked'?'O usuário poderá acessar novamente o próprio ambiente.':'O usuário perderá o acesso ao ambiente. Seus dados serão preservados.'}</p>
 {error&&<Feedback tone="danger" title="Atenção" message={error}/>}
 </Dialog>
 <Dialog open={deleteTarget!==null} variant="expense-batch" title="Excluir acesso definitivamente" description={deleteTarget?deleteTarget.display_name+' · '+deleteTarget.owner_email:undefined} loading={busy} onClose={()=>{if(!busy)setDeleteTarget(null);}} footer={<><Button variant="secondary" disabled={busy} onClick={()=>setDeleteTarget(null)}>Cancelar</Button><Button variant="danger" loading={busy} onClick={()=>{if(deleteTarget)void removeAccess(deleteTarget);}}><Trash2 size={16} aria-hidden="true"/> Excluir acesso</Button></>}>
 <p>O usuário perderá o acesso ao Gestão Pessoal, mesmo que já tenha aceitado o convite. Convites anteriores serão invalidados para este ambiente e o acesso não poderá ser reativado por esta tela.</p>
 <p>Os dados financeiros serão preservados, sem acesso pelo aplicativo. O cadastro no Ponto Digital não será excluído.</p>
 {error&&<Feedback tone="danger" title="Não foi possível excluir" message={error}/>}
 </Dialog>
 </section>;
}
