create or replace function public.hr_replace_future_vacation(p_tenant uuid,p_company uuid,p_contract uuid,p_cycle date,p_occurrence uuid,p_old_start date,p_old_end date,p_start date,p_end date,p_notes text,p_past boolean)
returns uuid language plpgsql security invoker set search_path='' as $$
declare old_v public.employee_occurrences%rowtype; v public.hr_vacation_cycle_reviews%rowtype; today date:=(now() at time zone 'America/Sao_Paulo')::date; n integer; old_days integer; deleted integer; result uuid;
begin
 if auth.uid() is null or not app_private.can_manage_company(p_tenant,p_company) or not public.platform_module_allowed(p_tenant,'rh') then raise exception 'Sem autorização para alterar férias';end if;
 if p_past is null or p_start is null or p_end is null or p_end<p_start or p_end-p_start>=30 then raise exception 'Confira o período de gozo';end if;
 if p_past and (p_end>=today or length(btrim(coalesce(p_notes,'')))=0) then raise exception 'Informe gozo encerrado e referência do recibo';end if;
 if not p_past and p_start<today then raise exception 'A nova programação deve ser futura';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_tenant::text||':'||p_company::text||':'||p_contract::text,0));
 select * into v from public.hr_vacation_cycle_reviews where tenant_id=p_tenant and company_id=p_company and employment_contract_id=p_contract and cycle_start=p_cycle for update;
 if not found then raise exception 'Período aquisitivo não conferido';end if;
 select * into old_v from public.employee_occurrences where id=p_occurrence and tenant_id=p_tenant and company_id=p_company and employment_contract_id=p_contract and vacation_cycle_start=p_cycle and occurrence_type='vacation' and status='active' for update;
 if not found then raise exception 'Programação não encontrada. Atualize a tela.';end if;
 if old_v.starts_on is distinct from p_old_start or old_v.ends_on is distinct from p_old_end then raise exception 'A programação foi alterada. Atualize a tela.';end if;
 if old_v.starts_on<=today then raise exception 'Férias iniciadas ou concluídas não podem ser reagendadas por este fluxo';end if;
 if not exists(select 1 from public.employment_contracts where tenant_id=p_tenant and company_id=p_company and id=p_contract and status='active' and employment_type='clt') then raise exception 'Vínculo CLT ativo não encontrado';end if;
 if exists(select 1 from public.payroll_closings where tenant_id=p_tenant and company_id=p_company and employment_contract_id=p_contract and status='closed' and competence_month between date_trunc('month',old_v.starts_on)::date and date_trunc('month',old_v.ends_on)::date) then raise exception 'Há folha fechada na programação anterior';end if;
 if exists(select 1 from public.employee_occurrences o where o.tenant_id=p_tenant and o.company_id=p_company and o.employment_contract_id=p_contract and o.id<>old_v.id and o.status='active' and o.starts_on<=old_v.ends_on and o.ends_on>=old_v.starts_on) then raise exception 'Outra ocorrência utiliza o intervalo anterior. Confira o ponto.';end if;
 if exists(select 1 from public.employee_clock_events e where e.employment_contract_id=p_contract and ((e.captured_at at time zone 'America/Sao_Paulo')::date between old_v.starts_on and old_v.ends_on or (not p_past and (e.captured_at at time zone 'America/Sao_Paulo')::date between p_start and p_end))) or exists(select 1 from public.employee_clock_adjustments a where a.tenant_id=p_tenant and a.company_id=p_company and a.employment_contract_id=p_contract and (a.attendance_date between old_v.starts_on and old_v.ends_on or (not p_past and a.attendance_date between p_start and p_end))) then raise exception 'Há registros ou ajustes do ponto digital no intervalo. Confira a frequência.';end if;
 old_days:=old_v.ends_on-old_v.starts_on+1;
 -- Legacy schedules created daily vacation entries in the same transaction.
 -- Remove only pristine rows matching the original occurrence, never manual attendance.
 perform 1 from public.employee_attendance_daily a where a.tenant_id=p_tenant and a.company_id=p_company and a.employment_contract_id=p_contract and a.attendance_date between old_v.starts_on and old_v.ends_on for update;
 if (select count(*) from public.employee_attendance_daily a where a.tenant_id=p_tenant and a.company_id=p_company and a.employment_contract_id=p_contract and a.attendance_date between old_v.starts_on and old_v.ends_on and a.status='vacation' and a.source_system='gestao-3.0' and a.check_in is null and a.check_out is null and a.notes is not distinct from old_v.description and a.created_at=old_v.created_at and a.updated_at=a.created_at)<>old_days then raise exception 'O ponto anterior foi alterado ou não pertence integralmente à programação. Revise antes de reagendar.';end if;
 delete from public.employee_attendance_daily a where a.tenant_id=p_tenant and a.company_id=p_company and a.employment_contract_id=p_contract and a.attendance_date between old_v.starts_on and old_v.ends_on and a.status='vacation' and a.source_system='gestao-3.0' and a.check_in is null and a.check_out is null and a.notes is not distinct from old_v.description and a.created_at=old_v.created_at and a.updated_at=a.created_at;
 get diagnostics deleted=row_count;
 if deleted<>old_days then raise exception 'Não foi possível liberar a programação anterior';end if;
 update public.employee_occurrences set status='cancelled',updated_at=now() where id=old_v.id and tenant_id=p_tenant and company_id=p_company and employment_contract_id=p_contract and status='active';
 if not found then raise exception 'Não foi possível cancelar a programação anterior';end if;
 if p_past then
  insert into public.hr_vacation_past_gozo(tenant_id,company_id,employment_contract_id,cycle_start,starts_on,ends_on,notes,already_counted) values(p_tenant,p_company,p_contract,p_cycle,p_start,p_end,btrim(p_notes),false) returning id into result;
 else
  if exists(select 1 from public.employee_attendance_daily a where a.tenant_id=p_tenant and a.company_id=p_company and a.employment_contract_id=p_contract and a.attendance_date between p_start and p_end) then raise exception 'Existem registros no novo intervalo. Confira o ponto antes de reagendar.';end if;
  if exists(select 1 from public.hr_vacation_past_gozo h where h.tenant_id=p_tenant and h.company_id=p_company and h.employment_contract_id=p_contract and h.starts_on<=p_end and h.ends_on>=p_start) then raise exception 'Novo intervalo sobrepõe gozo histórico';end if;
  if exists(select 1 from public.employee_occurrences o where o.tenant_id=p_tenant and o.company_id=p_company and o.employment_contract_id=p_contract and o.status='active' and o.starts_on<=p_end and o.ends_on>=p_start) then raise exception 'Outra ocorrência utiliza o novo intervalo';end if;
  result:=public.hr_schedule_reviewed_vacation(p_tenant,p_company,p_contract,p_cycle,p_start,p_end,p_notes);
 end if;
 return result;
end $$;
revoke all on function public.hr_replace_future_vacation(uuid,uuid,uuid,date,uuid,date,date,date,date,text,boolean) from public,anon;
grant execute on function public.hr_replace_future_vacation(uuid,uuid,uuid,date,uuid,date,date,date,date,text,boolean) to authenticated;
