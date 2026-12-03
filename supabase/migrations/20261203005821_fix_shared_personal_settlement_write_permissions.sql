begin;
create function app_private.can_manage_personal_settlement_row(p_tenant_id uuid,p_company_id uuid,p_owner_id uuid)
returns boolean language sql stable security invoker set search_path='' as $$
select auth.uid() is not null
 and app_private.can_manage_company(p_tenant_id,p_company_id)
 and (p_owner_id=auth.uid() or p_company_id='a01d9c46-fc5b-46ef-b742-5e54dca94d01'::uuid);
$$;
revoke all on function app_private.can_manage_personal_settlement_row(uuid,uuid,uuid) from public,anon,authenticated;
CREATE OR REPLACE FUNCTION public.add_personal_settlement_item(p_settlement_id uuid, p_item_date date, p_description text, p_amount numeric, p_notes text DEFAULT NULL::text, p_account_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_parent public.personal_settlements%rowtype;v_item uuid;v_type text;v_link record;begin
 if auth.uid() is null then raise exception 'authentication required';end if;select * into v_parent from public.personal_settlements where id=p_settlement_id and app_private.can_manage_personal_settlement_row(tenant_id,company_id,user_id) for update;if not found or not app_private.can_manage_company(v_parent.tenant_id,v_parent.company_id) then raise exception 'Acerto não encontrado ou sem permissão.';end if;
 if p_amount is null or p_amount<=0 or round(p_amount,2)<>p_amount then raise exception 'Informe um valor válido.';end if;if length(btrim(coalesce(p_description,'')))=0 then raise exception 'Informe a descrição.';end if;
 insert into public.personal_settlement_items(settlement_id,tenant_id,company_id,user_id,item_date,description,amount,notes) values(v_parent.id,v_parent.tenant_id,v_parent.company_id,auth.uid(),p_item_date,btrim(p_description),p_amount,nullif(btrim(coalesce(p_notes,'')),'')) returning id into v_item;
 if p_account_id is not null then v_type:=case when v_parent.direction='owes_me' then 'expense' else 'income' end;select * into v_link from app_private.create_personal_finance_link(v_parent.tenant_id,v_parent.company_id,p_account_id,p_item_date,v_type,v_parent.person_name,p_description,p_notes,p_amount::text||'|'||v_item::text);update public.personal_settlement_items set financial_entry_id=v_link.financial_entry_id,financial_settlement_id=v_link.financial_settlement_id,financial_account_id=p_account_id where id=v_item;end if;perform app_private.recompute_personal_settlement(v_parent.id);return v_item;end;$function$;
revoke execute on function public.add_personal_settlement_item(p_settlement_id uuid, p_item_date date, p_description text, p_amount numeric, p_notes text, p_account_id uuid) from public,anon;
grant execute on function public.add_personal_settlement_item(p_settlement_id uuid, p_item_date date, p_description text, p_amount numeric, p_notes text, p_account_id uuid) to authenticated;

CREATE OR REPLACE FUNCTION public.delete_personal_settlement(p_settlement_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ declare v_parent public.personal_settlements%rowtype;begin
 if auth.uid() is null then raise exception 'authentication required';end if;select * into v_parent from public.personal_settlements where id=p_settlement_id and app_private.can_manage_personal_settlement_row(tenant_id,company_id,user_id) for update;if not found then raise exception 'Acerto não encontrado.';end if;if not app_private.can_manage_company(v_parent.tenant_id,v_parent.company_id) then raise exception 'Sem permissão.';end if;delete from public.personal_settlements where id=p_settlement_id;end;$function$;
revoke execute on function public.delete_personal_settlement(p_settlement_id uuid) from public,anon;
grant execute on function public.delete_personal_settlement(p_settlement_id uuid) to authenticated;

CREATE OR REPLACE FUNCTION public.delete_personal_settlement_item(p_item_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_item public.personal_settlement_items%rowtype;v_parent public.personal_settlements%rowtype;v_paid numeric(14,2);v_remaining numeric(14,2);begin
 if auth.uid() is null then raise exception 'authentication required';end if;select * into v_item from public.personal_settlement_items where id=p_item_id and app_private.can_manage_personal_settlement_row(tenant_id,company_id,user_id) for update;if not found then raise exception 'Item não encontrado.';end if;select * into v_parent from public.personal_settlements where id=v_item.settlement_id and tenant_id=v_item.tenant_id and company_id=v_item.company_id and app_private.can_manage_personal_settlement_row(tenant_id,company_id,user_id) for update;if not found or not app_private.can_manage_company(v_parent.tenant_id,v_parent.company_id) then raise exception 'Sem permissão.';end if;
 select coalesce(sum(amount),0) into v_paid from public.personal_settlement_movements where settlement_id=v_parent.id;select coalesce(sum(amount),0) into v_remaining from public.personal_settlement_items where settlement_id=v_parent.id and id<>p_item_id;if v_remaining<v_paid then raise exception 'Este item não pode ser excluído porque o total restante ficaria abaixo do valor já abatido.';end if;perform app_private.delete_personal_finance_link(v_parent.tenant_id,v_parent.company_id,v_item.financial_entry_id,v_item.financial_settlement_id);delete from public.personal_settlement_items where id=p_item_id;perform app_private.recompute_personal_settlement(v_parent.id);end;$function$;
revoke execute on function public.delete_personal_settlement_item(p_item_id uuid) from public,anon;
grant execute on function public.delete_personal_settlement_item(p_item_id uuid) to authenticated;

CREATE OR REPLACE FUNCTION public.delete_personal_settlement_movement(p_movement_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_move public.personal_settlement_movements%rowtype;v_parent public.personal_settlements%rowtype;begin
 if auth.uid() is null then raise exception 'authentication required';end if;select * into v_move from public.personal_settlement_movements where id=p_movement_id and app_private.can_manage_personal_settlement_row(tenant_id,company_id,user_id) for update;if not found then raise exception 'Movimentação não encontrada.';end if;select * into v_parent from public.personal_settlements where id=v_move.settlement_id and tenant_id=v_move.tenant_id and company_id=v_move.company_id and app_private.can_manage_personal_settlement_row(tenant_id,company_id,user_id) for update;if not found or not app_private.can_manage_company(v_parent.tenant_id,v_parent.company_id) then raise exception 'Sem permissão.';end if;perform app_private.delete_personal_finance_link(v_parent.tenant_id,v_parent.company_id,v_move.financial_entry_id,v_move.financial_settlement_id);delete from public.personal_settlement_movements where id=p_movement_id;perform app_private.recompute_personal_settlement(v_parent.id);end;$function$;
revoke execute on function public.delete_personal_settlement_movement(p_movement_id uuid) from public,anon;
grant execute on function public.delete_personal_settlement_movement(p_movement_id uuid) to authenticated;

CREATE OR REPLACE FUNCTION public.record_personal_settlement_movement(p_settlement_id uuid, p_movement_date date, p_amount numeric, p_note text, p_account_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_parent public.personal_settlements%rowtype;v_paid numeric(14,2);v_movement uuid;v_type text;v_link record;begin
 if auth.uid() is null then raise exception 'authentication required';end if;select * into v_parent from public.personal_settlements where id=p_settlement_id and app_private.can_manage_personal_settlement_row(tenant_id,company_id,user_id) for update;if not found or not app_private.can_manage_company(v_parent.tenant_id,v_parent.company_id) then raise exception 'Acerto não encontrado ou sem permissão.';end if;if p_account_id is null then raise exception 'Selecione a conta da movimentação.';end if;
 select coalesce(sum(amount),0) into v_paid from public.personal_settlement_movements where settlement_id=v_parent.id;if p_amount is null or p_amount<=0 or v_paid+p_amount>v_parent.original_amount then raise exception 'O abatimento não pode ultrapassar o saldo do acerto.';end if;
 insert into public.personal_settlement_movements(settlement_id,tenant_id,company_id,user_id,movement_date,amount,note) values(v_parent.id,v_parent.tenant_id,v_parent.company_id,auth.uid(),p_movement_date,p_amount,nullif(btrim(coalesce(p_note,'')),'')) returning id into v_movement;
 v_type:=case when v_parent.direction='i_owe' then 'expense' else 'income' end;select * into v_link from app_private.create_personal_finance_link(v_parent.tenant_id,v_parent.company_id,p_account_id,p_movement_date,v_type,v_parent.person_name,case when v_parent.direction='i_owe' then 'Pagamento do acerto' else 'Recebimento do acerto' end,p_note,p_amount::text||'|'||v_movement::text);update public.personal_settlement_movements set financial_entry_id=v_link.financial_entry_id,financial_settlement_id=v_link.financial_settlement_id,financial_account_id=p_account_id where id=v_movement;perform app_private.recompute_personal_settlement(v_parent.id);return v_movement;end;$function$;
revoke execute on function public.record_personal_settlement_movement(p_settlement_id uuid, p_movement_date date, p_amount numeric, p_note text, p_account_id uuid) from public,anon;
grant execute on function public.record_personal_settlement_movement(p_settlement_id uuid, p_movement_date date, p_amount numeric, p_note text, p_account_id uuid) to authenticated;

CREATE OR REPLACE FUNCTION public.update_personal_settlement_item(p_item_id uuid, p_item_date date, p_description text, p_amount numeric, p_notes text DEFAULT NULL::text, p_account_id uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_item public.personal_settlement_items%rowtype;v_parent public.personal_settlements%rowtype;v_paid numeric(14,2);v_other numeric(14,2);v_type text;v_link record;begin
 if auth.uid() is null then raise exception 'authentication required';end if;select * into v_item from public.personal_settlement_items where id=p_item_id and app_private.can_manage_personal_settlement_row(tenant_id,company_id,user_id) for update;if not found then raise exception 'Item não encontrado.';end if;select * into v_parent from public.personal_settlements where id=v_item.settlement_id and tenant_id=v_item.tenant_id and company_id=v_item.company_id and app_private.can_manage_personal_settlement_row(tenant_id,company_id,user_id) for update;if not found or not app_private.can_manage_company(v_parent.tenant_id,v_parent.company_id) then raise exception 'Sem permissão.';end if;
 if p_amount is null or p_amount<=0 or round(p_amount,2)<>p_amount then raise exception 'Informe um valor válido.';end if;select coalesce(sum(amount),0) into v_paid from public.personal_settlement_movements where settlement_id=v_parent.id;select coalesce(sum(amount),0) into v_other from public.personal_settlement_items where settlement_id=v_parent.id and id<>p_item_id;if v_other+p_amount<v_paid then raise exception 'O total dos itens não pode ficar abaixo do valor já abatido.';end if;
 perform app_private.delete_personal_finance_link(v_parent.tenant_id,v_parent.company_id,v_item.financial_entry_id,v_item.financial_settlement_id);update public.personal_settlement_items set item_date=p_item_date,description=btrim(p_description),amount=p_amount,notes=nullif(btrim(coalesce(p_notes,'')),''),financial_entry_id=null,financial_settlement_id=null,financial_account_id=null where id=p_item_id;
 if p_account_id is not null then v_type:=case when v_parent.direction='owes_me' then 'expense' else 'income' end;select * into v_link from app_private.create_personal_finance_link(v_parent.tenant_id,v_parent.company_id,p_account_id,p_item_date,v_type,v_parent.person_name,p_description,p_notes,p_amount::text||'|'||p_item_id::text);update public.personal_settlement_items set financial_entry_id=v_link.financial_entry_id,financial_settlement_id=v_link.financial_settlement_id,financial_account_id=p_account_id where id=p_item_id;end if;perform app_private.recompute_personal_settlement(v_parent.id);end;$function$;
revoke execute on function public.update_personal_settlement_item(p_item_id uuid, p_item_date date, p_description text, p_amount numeric, p_notes text, p_account_id uuid) from public,anon;
grant execute on function public.update_personal_settlement_item(p_item_id uuid, p_item_date date, p_description text, p_amount numeric, p_notes text, p_account_id uuid) to authenticated;

CREATE OR REPLACE FUNCTION public.update_personal_settlement_movement(p_movement_id uuid, p_movement_date date, p_amount numeric, p_note text, p_account_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_move public.personal_settlement_movements%rowtype;v_parent public.personal_settlements%rowtype;v_other numeric(14,2);v_type text;v_link record;begin
 if auth.uid() is null then raise exception 'authentication required';end if;select * into v_move from public.personal_settlement_movements where id=p_movement_id and app_private.can_manage_personal_settlement_row(tenant_id,company_id,user_id) for update;if not found then raise exception 'Movimentação não encontrada.';end if;select * into v_parent from public.personal_settlements where id=v_move.settlement_id and tenant_id=v_move.tenant_id and company_id=v_move.company_id and app_private.can_manage_personal_settlement_row(tenant_id,company_id,user_id) for update;if not found or not app_private.can_manage_company(v_parent.tenant_id,v_parent.company_id) then raise exception 'Sem permissão.';end if;
 select coalesce(sum(amount),0) into v_other from public.personal_settlement_movements where settlement_id=v_parent.id and id<>p_movement_id;if p_account_id is null then raise exception 'Selecione a conta da movimentação.';end if;if p_amount is null or p_amount<=0 or v_other+p_amount>v_parent.original_amount then raise exception 'O abatimento não pode ultrapassar o saldo do acerto.';end if;
 perform app_private.delete_personal_finance_link(v_parent.tenant_id,v_parent.company_id,v_move.financial_entry_id,v_move.financial_settlement_id);update public.personal_settlement_movements set movement_date=p_movement_date,amount=p_amount,note=nullif(btrim(coalesce(p_note,'')),''),financial_entry_id=null,financial_settlement_id=null,financial_account_id=null where id=p_movement_id;
 v_type:=case when v_parent.direction='i_owe' then 'expense' else 'income' end;select * into v_link from app_private.create_personal_finance_link(v_parent.tenant_id,v_parent.company_id,p_account_id,p_movement_date,v_type,v_parent.person_name,case when v_parent.direction='i_owe' then 'Pagamento do acerto' else 'Recebimento do acerto' end,p_note,p_amount::text||'|'||p_movement_id::text);update public.personal_settlement_movements set financial_entry_id=v_link.financial_entry_id,financial_settlement_id=v_link.financial_settlement_id,financial_account_id=p_account_id where id=p_movement_id;perform app_private.recompute_personal_settlement(v_parent.id);end;$function$;
revoke execute on function public.update_personal_settlement_movement(p_movement_id uuid, p_movement_date date, p_amount numeric, p_note text, p_account_id uuid) from public,anon;
grant execute on function public.update_personal_settlement_movement(p_movement_id uuid, p_movement_date date, p_amount numeric, p_note text, p_account_id uuid) to authenticated;
notify pgrst,'reload schema';
commit;
