revoke execute on function public.create_ongoing_card_purchase(uuid,uuid,uuid,uuid,date,text,text,uuid,uuid,numeric,integer,integer,text,text) from public,anon;
grant execute on function public.create_ongoing_card_purchase(uuid,uuid,uuid,uuid,date,text,text,uuid,uuid,numeric,integer,integer,text,text) to authenticated;
