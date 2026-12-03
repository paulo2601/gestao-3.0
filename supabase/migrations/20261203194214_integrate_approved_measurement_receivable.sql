begin;
CREATE OR REPLACE FUNCTION public.generate_measurement_receivable(p_measurement_id uuid, p_due_date date)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare m public.measurements%rowtype; c public.engineering_contracts%rowtype; w public.works%rowtype; net numeric; cat uuid; center uuid; entry_id uuid; inst uuid; existing_count int;
begin
 if auth.uid() is null or p_due_date is null then raise exception 'Informe o vencimento e autentique-se'; end if;
 select * into m from public.measurements where id=p_measurement_id for update;
 if not found or not app_private.can_manage_company(m.tenant_id,m.company_id) then raise exception 'Medição não autorizada'; end if;
 if m.status<>'approved' then raise exception 'Apenas medições aprovadas geram contas a receber'; end if;
 select l.financial_entry_id into entry_id from public.measurement_finance_links l where l.tenant_id=m.tenant_id and l.company_id=m.company_id and l.measurement_id=m.id;
 if found then return entry_id; end if;
 if m.competence<date '2026-11-01' or m.legacy_source is not null then raise exception 'Medição histórica: geração financeira automática bloqueada'; end if;
 select count(*) into existing_count from public.financial_entries e where e.tenant_id=m.tenant_id and e.company_id=m.company_id and e.measurement_id=m.id;
 if existing_count>0 then raise exception 'Já existe lançamento desta medição sem vínculo; confira antes de gerar'; end if;
 select * into strict c from public.engineering_contracts where id=m.contract_id and tenant_id=m.tenant_id and company_id=m.company_id;
 select * into strict w from public.works where id=c.work_id and tenant_id=m.tenant_id and company_id=m.company_id;
 select s.net_amount into net from public.measurement_financial_summary s where s.measurement_id=m.id and s.company_id=m.company_id and s.tenant_id=m.tenant_id;
 if coalesce(net,0)<=0 then raise exception 'Valor líquido da medição precisa ser positivo'; end if;
 select f.id into strict cat from public.financial_categories f where f.tenant_id=m.tenant_id and f.company_id=m.company_id and f.status='active' and f.kind in ('income','both') and upper(trim(f.name))='MEDIÇÃO DE OBRA';
 select cc.id into center from public.cost_centers cc where cc.tenant_id=m.tenant_id and cc.company_id=m.company_id and cc.status='active' and lower(trim(cc.name))=lower(trim(w.name)) order by cc.id limit 1;
 insert into public.financial_entries(tenant_id,company_id,entry_type,description,counterparty_name,category_id,cost_center_id,competence_month,notes,created_by,work_id,engineering_contract_id,measurement_id,payment_method)
 values(m.tenant_id,m.company_id,'income','Medição '||m.measurement_number||' - '||w.name,coalesce(c.client_name,w.client_name),cat,center,m.competence,'Gerado pela aprovação da medição '||m.measurement_number,auth.uid(),w.id,c.id,m.id,case when m.payment_method in ('pix','debit','credit','cash','transfer','boleto','other') then m.payment_method else null end) returning id into entry_id;
 insert into public.financial_installments(tenant_id,company_id,entry_id,installment_number,installment_count,due_date,amount,competence_month)
 values(m.tenant_id,m.company_id,entry_id,1,1,p_due_date,net,m.competence) returning id into inst;
 insert into public.measurement_finance_links(tenant_id,company_id,measurement_id,financial_entry_id,financial_installment_id,linked_by)
 values(m.tenant_id,m.company_id,m.id,entry_id,inst,auth.uid());
 return entry_id;
end;$function$;
CREATE OR REPLACE FUNCTION app_private.integrate_measurement_on_approval()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 if new.status='approved' and old.status is distinct from new.status and new.competence>=date '2026-11-01' and new.legacy_source is null then
  perform public.generate_measurement_receivable(new.id,coalesce(new.expected_payment_date,new.due_date));
 end if;
 return new;
end;$function$;
drop trigger if exists integrate_measurement_on_approval on public.measurements;
create trigger integrate_measurement_on_approval after update of status on public.measurements for each row execute function app_private.integrate_measurement_on_approval();
notify pgrst,'reload schema';
commit;
