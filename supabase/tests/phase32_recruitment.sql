-- Run only against the disposable local database named phase32_test.
-- Fixtures are fictional and rolled back. Never run this against hosted Supabase.
\set ON_ERROR_STOP on
begin;
do $$ begin
  if current_database() <> 'phase32_test' then raise exception 'Disposable phase32_test database required'; end if;
  if not exists (
    select 1 from pg_trigger where tgrelid = 'public.jobs'::regclass
      and tgname = 'guard_job_publication' and not tgisinternal and tgenabled = 'O'
  ) then raise exception 'Enabled Phase 29 publication guard required'; end if;
end $$;
create function pg_temp.assert_true(value boolean, label text) returns void language plpgsql as $$
begin if value is distinct from true then raise exception 'FAIL: %',label; end if; raise notice 'PASS: %',label; end $$;
create function pg_temp.expect_error(statement text, expected text, label text) returns void language plpgsql as $$
begin
  begin execute statement; exception when others then
    if sqlstate = expected then raise notice 'PASS: %',label; return; end if;
    raise exception 'FAIL: %, expected %, got %',label,expected,sqlstate;
  end;
  raise exception 'FAIL: % succeeded unexpectedly',label;
end $$;

insert into auth.users(id) select ('32000000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid from generate_series(1,6) n;
insert into public.staff_profiles(user_id,role,active) values
 ('32000000-0000-4000-8000-000000000001','owner',true),
 ('32000000-0000-4000-8000-000000000002','administrator',true),
 ('32000000-0000-4000-8000-000000000003','recruiter',true),
 ('32000000-0000-4000-8000-000000000004','content_editor',true),
 ('32000000-0000-4000-8000-000000000005','recruiter',false);
create temporary table legacy_nic_conflicts(nic text not null);
insert into legacy_nic_conflicts values ('901234567V'), (' 901234567v ');
select pg_temp.expect_error($q$create unique index legacy_nic_unique on pg_temp.legacy_nic_conflicts (upper(btrim(nic)))$q$,'23505','legacy normalized NIC conflict blocks index creation');
select pg_temp.assert_true((select count(*)=2 from legacy_nic_conflicts),'legacy NIC rows remain separate');
create temporary table legacy_application_conflicts(candidate_id uuid,job_id uuid);
insert into legacy_application_conflicts values
 ('32000000-0000-4000-8004-000000000001','32000000-0000-4000-8003-000000000001'),
 ('32000000-0000-4000-8004-000000000001','32000000-0000-4000-8003-000000000001');
select pg_temp.expect_error($q$create unique index legacy_application_unique on pg_temp.legacy_application_conflicts (candidate_id,job_id)$q$,'23505','legacy application conflict blocks index creation');
select pg_temp.assert_true((select count(*)=2 from legacy_application_conflicts),'legacy application rows remain separate');
set local role authenticated;
select set_config('request.jwt.claim.sub','32000000-0000-4000-8000-000000000003',true);
insert into public.applicants(id,full_name,nic,phone,email) values('32000000-0000-4000-8004-000000000001','Fictional Candidate',' 901234567v ','077 123 4567','fiction@example.invalid');
select pg_temp.assert_true((select nic='901234567V' and phone='0771234567' from public.applicants limit 1),'candidate registration and normalization');
select pg_temp.assert_true((public.recruitment_find_nic('901234567v')->>'id')='32000000-0000-4000-8004-000000000001','authorized NIC lookup');
select pg_temp.expect_error($q$insert into public.applicants(full_name,nic,phone) values('Duplicate fiction','901234567V','0771234567')$q$,'23505','duplicate normalized NIC');
select pg_temp.expect_error($q$insert into public.applicants(full_name,nic,phone) values('Bad phone','200012345678','bad')$q$,'23514','invalid phone');
select pg_temp.expect_error($q$insert into public.applicants(full_name,nic,phone,email) values('Bad email','200012345678','0771234567','bad')$q$,'23514','invalid email');
select pg_temp.expect_error($q$insert into public.applicants(full_name,nic,phone) values('Bad NIC','123','0771234567')$q$,'23514','invalid NIC');
do $$ declare stamp timestamptz; affected integer; begin
  select updated_at into stamp from public.applicants limit 1;
  update public.applicants set full_name='Fictional Candidate Edited' where id='32000000-0000-4000-8004-000000000001' and updated_at=stamp;
  get diagnostics affected=row_count;
  perform pg_temp.assert_true(affected=1,'candidate edit');
  update public.applicants set full_name='Stale overwrite' where id='32000000-0000-4000-8004-000000000001' and updated_at=stamp;
  get diagnostics affected=row_count;
  perform pg_temp.assert_true(affected=0,'candidate stale update rejected');
end $$;
select pg_temp.assert_true((public.recruitment_stats()->>'applications')::int=0,'independent candidate registration');
create function pg_temp.create_application(vacancy uuid, consent boolean default true, initial_status text default 'APPLIED') returns uuid language plpgsql as $$
declare result uuid;
begin
 insert into public.job_applications(job_id,applicant_id,date_of_birth,district,address,current_occupation,years_of_experience,highest_qualification,privacy_consent,status)
 values(vacancy,'32000000-0000-4000-8004-000000000001','1990-01-01','Colombo','Fictional address','Fictional occupation','2','Fictional qualification',consent,initial_status)
 returning id into result; return result;
end $$;
select pg_temp.expect_error($q$select pg_temp.create_application('32000000-0000-4000-8003-000000000002')$q$,'23514','draft vacancy rejection');
select pg_temp.expect_error($q$select pg_temp.create_application('32000000-0000-4000-8003-000000000003')$q$,'23514','closed vacancy rejection');
select pg_temp.expect_error($q$select pg_temp.create_application('32000000-0000-4000-8003-000000000004')$q$,'23514','expired vacancy rejection');
select pg_temp.expect_error($q$select pg_temp.create_application('32000000-0000-4000-8003-000000000005')$q$,'23514','future publication rejection');
select pg_temp.expect_error($q$select pg_temp.create_application('32000000-0000-4000-8003-000000000001',false)$q$,'23514','genuine consent required');
select pg_temp.expect_error($q$select pg_temp.create_application('32000000-0000-4000-8003-000000000001',true,'SELECTED')$q$,'23514','initial status restricted');
select pg_temp.create_application('32000000-0000-4000-8003-000000000001');
select pg_temp.assert_true((select count(*)=1 from public.application_status_history where from_status is null and to_status='APPLIED'),'initial history');
select pg_temp.expect_error($q$select pg_temp.create_application('32000000-0000-4000-8003-000000000001')$q$,'23505','duplicate application');
select pg_temp.create_application('32000000-0000-4000-8003-000000000006');
select pg_temp.assert_true((select count(*)=2 from public.job_applications),'multiple different jobs');
select pg_temp.assert_true((public.recruitment_list('{"search":"901234567V"}')->>'count')::int=2,'NIC application search');
select pg_temp.assert_true((public.recruitment_list('{"candidates":true}')->'rows'->0->>'masked_nic')='******567V','list masks NIC');
select pg_temp.assert_true((public.recruitment_list('{"job":"vacancy 1","country":"Fictional"}')->>'count')::int=1,'vacancy and country filters');
select pg_temp.assert_true(jsonb_array_length(public.recruitment_list('{"page":1}')->'rows')=0,'bounded pagination');
do $$ declare item public.job_applications; stamp timestamptz; result jsonb; begin
 select * into item from public.job_applications order by id limit 1;
 stamp:=item.updated_at;
 result:=public.recruitment_set_status(item.id,stamp,'SHORTLISTED','Fictional reason');
 perform pg_temp.assert_true(result->>'status'='SHORTLISTED','status update');
 perform pg_temp.assert_true(exists(select 1 from public.application_status_history where application_id=item.id and from_status='APPLIED' and to_status='SHORTLISTED' and changed_by=auth.uid() and note='Fictional reason'),'atomic authenticated history');
 perform pg_temp.expect_error(format('select public.recruitment_set_status(%L,%L,%L,%L)',item.id,stamp,'SELECTED',''),'40001','stale status update rejected');
 perform pg_temp.expect_error(format('select public.recruitment_set_status(%L,%L,%L,%L)',item.id,result->>'updated_at','INVALID',''),'23514','invalid status rejected');
 update public.job_applications set recruiter_notes='Fictional private notes' where id=item.id;
 perform pg_temp.assert_true((select recruiter_notes='Fictional private notes' from public.job_applications where id=item.id),'notes persist');
 perform pg_temp.assert_true((select count(*)=2 from public.application_status_history where application_id=item.id),'failed status and notes do not add history');
 perform pg_temp.expect_error(format('update public.job_applications set cv_storage_path=%L where id=%L','fiction/cv.pdf',item.id),'23514','CV association disabled');
end $$;
select pg_temp.expect_error($q$insert into public.application_status_history(application_id,to_status,changed_by) select id,'DEPARTED','32000000-0000-4000-8000-000000000001' from public.job_applications limit 1$q$,'42501','history forgery denied');
select pg_temp.expect_error($q$update public.application_status_history set note='forged'$q$,'42501','history update denied');
select pg_temp.expect_error($q$delete from public.application_status_history$q$,'42501','history delete denied');
select pg_temp.expect_error($q$delete from public.applicants$q$,'42501','candidate delete denied');
select pg_temp.expect_error($q$delete from public.job_applications$q$,'42501','application delete denied');
select pg_temp.expect_error($q$insert into storage.objects(bucket_id,name) values('recruitment-documents','fiction.pdf')$q$,'42501','document upload denied');
select pg_temp.expect_error($q$update public.jobs set status='published' where status='draft'$q$,'P0001','publication guard preserved');
select pg_temp.assert_true((public.recruitment_stats()->>'shortlisted')::int=1,'real recruitment counts');
select pg_temp.assert_true(jsonb_array_length(public.recruitment_eligible_jobs())=2,'eligible options only');
select set_config('request.jwt.claim.sub','32000000-0000-4000-8000-000000000001',true);
select pg_temp.assert_true((public.recruitment_stats()->>'candidates')::int=1,'owner access');
select set_config('request.jwt.claim.sub','32000000-0000-4000-8000-000000000002',true);
select pg_temp.assert_true((public.recruitment_stats()->>'candidates')::int=1,'administrator access');
update public.staff_profiles set role='owner' where user_id=auth.uid();
select pg_temp.assert_true((select role='administrator' from public.staff_profiles where user_id=auth.uid()),'administrator cannot promote self');
do $$ declare identity text; begin
 foreach identity in array array['32000000-0000-4000-8000-000000000004','32000000-0000-4000-8000-000000000005','32000000-0000-4000-8000-000000000006'] loop
  perform set_config('request.jwt.claim.sub',identity,true);
  perform pg_temp.assert_true((select count(*)=0 from public.applicants),'unauthorized identity cannot read candidates');
  perform pg_temp.assert_true((select count(*)=0 from public.job_applications),'unauthorized identity cannot read applications');
  perform pg_temp.assert_true((select count(*)=0 from public.application_status_history),'unauthorized identity cannot read history');
  perform pg_temp.expect_error('select public.recruitment_stats()','42501','unauthorized statistics denied');
  perform pg_temp.expect_error($q$select public.recruitment_find_nic('901234567V')$q$,'42501','unauthorized NIC lookup denied');
  perform pg_temp.expect_error($q$insert into public.applicants(full_name,nic,phone) values('Denied fixture','200012345678','0771234567')$q$,'42501','unauthorized registration denied');
 end loop;
end $$;
set local role anon;
select set_config('request.jwt.claim.sub','',true);
select pg_temp.expect_error('select * from public.applicants','42501','anonymous candidate read denied');
select pg_temp.expect_error('select * from public.job_applications','42501','anonymous application read denied');
select pg_temp.expect_error('select public.recruitment_list()','42501','anonymous RPC denied');
select pg_temp.assert_true((select count(*)=0 from storage.objects where bucket_id='recruitment-documents'),'anonymous documents unavailable');
rollback;
