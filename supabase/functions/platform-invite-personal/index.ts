import { createClient } from 'npm:@supabase/supabase-js@2.49.4';
const personalUrl='https://gestao-3-0-2.pauloroberto-87.workers.dev/?recovery=1';
Deno.serve(async(req:Request)=>{
 const headers={'Content-Type':'application/json','Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'};
 const reply=(data:Record<string,unknown>,status=200)=>new Response(JSON.stringify(data),{status,headers});
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method!=='POST')return reply({error:'Método não permitido.'},405);
 try{
  const token=req.headers.get('Authorization');
  if(!token?.startsWith('Bearer '))return reply({error:'Sessão obrigatória.'},401);
  const url=Deno.env.get('SUPABASE_URL')!,key=Deno.env.get('SUPABASE_ANON_KEY')!,service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const caller=createClient(url,key,{global:{headers:{Authorization:token}},auth:{persistSession:false,autoRefreshToken:false}});
  const {data:{user},error:authError}=await caller.auth.getUser();
  if(authError||!user)return reply({error:'Sessão inválida.'},401);
  const {data:operator,error:opError}=await caller.rpc('is_platform_operator');
  if(opError||operator!==true)return reply({error:'Acesso negado.'},403);
  const body=await req.json();
  if(!body||typeof body.name!=='string'||typeof body.email!=='string')return reply({error:'Informe nome e e-mail.'},400);
  const name=body.name.trim(),email=body.email.trim().toLowerCase();
  if(name.length<2||name.length>160||email.length>320||!(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)))return reply({error:'Nome ou e-mail inválido.'},400);
  const reserved=await caller.rpc('reserve_personal_access',{p_name:name,p_email:email});
  if(reserved.error||typeof reserved.data!=='string')return reply({error:reserved.error?.message??'Não foi possível reservar o ambiente.'});
  const tenantId=reserved.data;
  const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
  const invited=await admin.auth.admin.inviteUserByEmail(email,{redirectTo:personalUrl});
  if(invited.error){
   if(!/already (?:been )?registered|already exists|already been invited|user_already_exists|email_exists/i.test(invited.error.message+' '+(invited.error.code??'')))return reply({error:'Ambiente reservado, mas o convite não foi enviado: '+invited.error.message});
   const anonymous=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
   const recovery=await anonymous.auth.resetPasswordForEmail(email,{redirectTo:personalUrl});
   if(recovery.error)return reply({error:'Ambiente reservado; não foi possível enviar o link de senha: '+recovery.error.message});
  }
  const marked=await caller.rpc('mark_personal_invited',{p_tenant:tenantId});
  if(marked.error)return reply({error:'O serviço aceitou o envio, mas não confirmou o registro do convite. Atualize a lista.'});
  return reply({sent:true,tenantId,message:'Solicitação de envio aceita. O acesso será ativado no primeiro login com e-mail confirmado.'});
 }catch{return reply({error:'Falha ao processar convite.'},500);}
});