alter table public.employee_attendance_daily add column if not exists holiday_name text;
comment on column public.employee_attendance_daily.holiday_name is 'Feriado aplicável ao vínculo nesta data, sem criar marcações de ponto.';
notify pgrst,'reload schema';
