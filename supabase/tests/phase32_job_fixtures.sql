-- Run against phase32_test after Phase 28 and before Phase 29.
-- These fictional job rows are seeded before the publication guard is installed;
-- the regression suite verifies that guard remains enabled afterward.
\set ON_ERROR_STOP on
do $$ begin
  if current_database() <> 'phase32_test' then raise exception 'Disposable phase32_test database required'; end if;
  if exists (
    select 1 from pg_trigger where tgrelid = 'public.jobs'::regclass
      and tgname = 'guard_job_publication' and not tgisinternal
  ) then raise exception 'Seed fixtures before installing the Phase 29 publication guard'; end if;
end $$;
insert into public.countries(id,slug,name,flag,region,summary)
values('32000000-0000-4000-8001-000000000001','phase32-fiction','Fictional destination','X','test','Fictional');
insert into public.job_categories(id,slug,name,icon,description,is_published)
values('32000000-0000-4000-8002-000000000001','phase32-fiction','Fictional category','test','Fictional',true);
insert into public.jobs(id,reference,slug,title,country_id,category_id,employer_name,description,status,published_at,closing_date)
select ('32000000-0000-4000-8003-' || lpad(n::text,12,'0'))::uuid,'FICTION-'||n,'fiction-'||n,'Fictional vacancy '||n,
 '32000000-0000-4000-8001-000000000001','32000000-0000-4000-8002-000000000001','Fictional employer','Fictional fixture',
 case n when 2 then 'draft' when 3 then 'closed' else 'published' end,
 case n when 5 then now()+interval '1 day' else now()-interval '1 day' end,
 case n when 4 then current_date-2 else current_date+10 end from generate_series(1,6) n;
