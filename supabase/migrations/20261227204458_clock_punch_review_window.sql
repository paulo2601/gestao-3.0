CREATE OR REPLACE FUNCTION app_private.clock_punch_review_reason(p_day jsonb, p_kind text, p_time time without time zone)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
declare expected text; actual_minutes integer; expected_minutes integer;
begin
 if p_day is null or coalesce(p_day->>'active','false')<>'true' then return 'Batida em dia sem jornada ativa. Conferência do RH necessária.'; end if;
 expected:=p_day->>case p_kind when 'entry' then 'entry' when 'lunch_out' then 'lunchOut' when 'lunch_in' then 'lunchIn' when 'exit' then 'exit' end;
 if expected is null or expected !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then return 'Horário previsto não cadastrado. Conferência do RH necessária.'; end if;
 actual_minutes:=extract(hour from p_time)::int*60+extract(minute from p_time)::int;
 expected_minutes:=split_part(expected,':',1)::int*60+split_part(expected,':',2)::int;
 if abs(actual_minutes-expected_minutes)<=5 then return null; end if;
 return 'Batida fora da tolerância de 5 minutos. Horário previsto: '||expected||'. Registro original preservado para análise do RH.';
end $function$;

CREATE OR REPLACE FUNCTION app_private.queue_clock_punch_review()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare local_stamp timestamp; d date; planned jsonb; reason_text text;
begin
 -- Do not retroactively reopen old records, including delayed offline uploads.
 local_stamp:=new.captured_at at time zone 'America/Sao_Paulo';
 d:=local_stamp::date;
 if d<date '2026-12-27' or d>(now() at time zone 'America/Sao_Paulo')::date then return new; end if;
 select s.weekdays->(extract(isodow from d)::int-1) into planned from public.employee_work_schedules s
 where s.employment_contract_id=new.employment_contract_id and s.effective_on<=d order by s.effective_on desc limit 1;
 reason_text:=app_private.clock_punch_review_reason(planned,new.punch_kind,local_stamp::time);
 if reason_text is not null then
 insert into public.employee_clock_correction_requests(id,user_id,employment_contract_id,attendance_date,punch_kind,requested_time,reason,status)
 values(new.id,new.user_id,new.employment_contract_id,d,new.punch_kind,date_trunc('minute',local_stamp)::time,reason_text,'pending')
 on conflict do nothing;
 end if;
 return new;
end $function$;
revoke all on function app_private.clock_punch_review_reason(jsonb,text,time) from public,anon;
grant execute on function app_private.clock_punch_review_reason(jsonb,text,time) to authenticated;
revoke all on function app_private.queue_clock_punch_review() from public,anon;
grant execute on function app_private.queue_clock_punch_review() to authenticated;
drop trigger if exists clock_queue_review_after_insert on public.employee_clock_events;
create trigger clock_queue_review_after_insert after insert on public.employee_clock_events for each row execute function app_private.queue_clock_punch_review();
