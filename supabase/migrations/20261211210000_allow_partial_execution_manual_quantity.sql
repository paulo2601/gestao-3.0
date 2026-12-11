-- Quantitative manual measurement lines may be executed in installments.
do $migration$
declare f text; old text:='v_indivisible:=v_avulso or'; new text:='v_indivisible:=(v_avulso and v_line.measured_quantity<=1) or';
begin
 select pg_get_functiondef('public.record_measurement_line_execution(uuid,date,numeric,text)'::regprocedure) into f;
 if strpos(f,old)=0 then raise exception 'Expected indivisible execution rule not found'; end if;
 execute replace(f,old,new);
end $migration$;
