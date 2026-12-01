-- Run only against the disposable local database named phase32_test.
-- The transaction rolls back every fictional request/message fixture.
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
begin
  if value is distinct from true then raise exception 'FAIL: %', label; end if;
  raise notice 'PASS: %', label;
end $$;
create function pg_temp.expect_error(statement text, expected text, label text) returns void language plpgsql as $$
begin
  begin execute statement; exception when others then
    if sqlstate = expected then raise notice 'PASS: %', label; return; end if;
    raise exception 'FAIL: %, expected %, got %', label, expected, sqlstate;
  end;
  raise exception 'FAIL: % succeeded unexpectedly', label;
end $$;

insert into auth.users(id) values
  ('33000000-0000-4000-8000-000000000001'),
  ('33000000-0000-4000-8000-000000000002'),
  ('33000000-0000-4000-8000-000000000003'),
  ('33000000-0000-4000-8000-000000000004'),
  ('33000000-0000-4000-8000-000000000005');
insert into public.staff_profiles(user_id, role, active) values
  ('33000000-0000-4000-8000-000000000001', 'owner', true),
  ('33000000-0000-4000-8000-000000000002', 'administrator', true),
  ('33000000-0000-4000-8000-000000000003', 'recruiter', true),
  ('33000000-0000-4000-8000-000000000004', 'content_editor', true),
  ('33000000-0000-4000-8000-000000000005', 'recruiter', false);

set local role authenticated;
select set_config('request.jwt.claim.sub', '33000000-0000-4000-8000-000000000003', true);
insert into public.employer_requests (
  company_name, country, website, contact_person, position, email, phone, industry,
  job_title_required, number_of_workers, required_experience
) values (
  'Fictional Company', 'Qatar', null, 'Fictional Contact', 'Recruitment Manager',
  'fiction@example.invalid', '+974 55500000', 'Fictional Industry', 'Fictional Role', 2, '1-2 years'
) returning id \gset employer_
select set_config('phase33.employer_id', :'employer_id', true);
select pg_temp.assert_true((select status = 'pending' from public.employer_requests where id = :'employer_id'), 'new employer requests default to pending');
select pg_temp.assert_true((select id is not null and submitted_at is not null and updated_at is not null from public.employer_requests where id = :'employer_id'), 'employer request identity and timestamps are generated');
select pg_temp.assert_true((public.enquiry_list_employer_requests('{"search":"Fictional Company","country":"Qatar","status":"pending"}')->>'count')::int = 1, 'employer request search and filters');
select pg_temp.assert_true((public.enquiry_list_employer_requests('{"page":1}')->>'count')::int = 1, 'employer request count is independent of page');
select pg_temp.assert_true(jsonb_array_length(public.enquiry_list_employer_requests('{"page":1}')->'rows') = 0, 'employer request pagination is bounded');
select pg_temp.expect_error($q$select public.enquiry_list_employer_requests('{"status":"forged"}')$q$, '22023', 'invalid employer status filter rejected');
select pg_temp.expect_error($q$select public.enquiry_list_employer_requests('{"page":"-1"}')$q$, '22023', 'invalid employer page rejected');
select pg_temp.expect_error(format('update public.employer_requests set status=%L where id=%L', 'invalid', :'employer_id'), '23514', 'database status constraint remains enforced');
select pg_temp.expect_error(format('update public.employer_requests set id=%L where id=%L', '33000000-0000-4000-8000-000000000099', :'employer_id'), '42501', 'employer request identity cannot be edited');
select pg_temp.expect_error(format('delete from public.employer_requests where id=%L', :'employer_id'), '42501', 'employer requests cannot be deleted by staff');
do $$ declare affected integer; begin
  update public.employer_requests set status = 'closed'
    where id = current_setting('phase33.employer_id')::uuid and updated_at = '2000-01-01T00:00:00Z';
  get diagnostics affected = row_count;
  perform pg_temp.assert_true(affected = 0, 'stale employer status update is rejected');
end $$;
update public.employer_requests set status = 'reviewed'
  where id = :'employer_id' and updated_at = (select updated_at from public.employer_requests where id = :'employer_id');
select pg_temp.assert_true((select status = 'reviewed' from public.employer_requests where id = :'employer_id'), 'authorized recruiter can update request status');
insert into public.contact_messages(full_name, phone, email, subject, message)
values ('Fictional Sender', '+94771234567', 'sender@example.invalid', 'Fictional subject', 'This is a fictional contact message.')
returning id \gset contact_
select pg_temp.assert_true((select read = false and submitted_at is not null from public.contact_messages where id = :'contact_id'), 'new contact messages default unread with a generated timestamp');
select pg_temp.assert_true((public.enquiry_list_contact_messages('{"search":"sender@example.invalid","read":"unread"}')->>'count')::int = 1, 'contact search includes email without returning it in the list');
select pg_temp.assert_true((public.enquiry_list_contact_messages('{"read":"read"}')->>'count')::int = 0, 'contact read-state filtering');
update public.contact_messages set read = true where id = :'contact_id';
select pg_temp.assert_true((select read from public.contact_messages where id = :'contact_id'), 'staff can mark contact message read');
update public.contact_messages set read = false where id = :'contact_id';
select pg_temp.assert_true((select read = false from public.contact_messages where id = :'contact_id'), 'staff can mark contact message unread');
select pg_temp.expect_error(format('update public.contact_messages set message=%L where id=%L', 'altered', :'contact_id'), '42501', 'contact content is not editable');
select pg_temp.expect_error(format('delete from public.contact_messages where id=%L', :'contact_id'), '42501', 'contact messages cannot be deleted by staff');
select pg_temp.expect_error($q$insert into public.audit_logs(action, table_name) values ('forged', 'employer_requests')$q$, '42501', 'staff cannot forge audit records');

select pg_temp.assert_true((public.enquiry_stats()->>'employer_requests')::int = 1, 'enquiry statistics return authorized counts');
select pg_temp.assert_true((public.enquiry_stats()->>'unread_contact_messages')::int = 1, 'unread message statistic reflects current state');
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub', '33000000-0000-4000-8000-000000000001', true);
select pg_temp.assert_true((select count(*) = 1 from public.audit_logs where actor_id = '33000000-0000-4000-8000-000000000003' and record_id = :'employer_id' and action = 'employer_request_status_changed'), 'status change is atomically audited');
select pg_temp.assert_true((select metadata = '{"old_status":"pending","new_status":"reviewed"}'::jsonb from public.audit_logs where record_id = :'employer_id' and action = 'employer_request_status_changed'), 'audit metadata excludes contact and company details');
select pg_temp.assert_true((public.enquiry_stats()->>'contact_messages')::int = 1, 'administrator can read enquiry statistics');
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub', '33000000-0000-4000-8000-000000000004', true);
select pg_temp.assert_true((select count(*) = 0 from public.employer_requests), 'content editor cannot read employer requests');
select pg_temp.assert_true((select count(*) = 0 from public.contact_messages), 'content editor cannot read contact messages');
select pg_temp.expect_error($q$select public.enquiry_list_contact_messages('{}')$q$, '42501', 'content editor cannot call contact list RPC');
select pg_temp.expect_error($q$select public.enquiry_stats()$q$, '42501', 'content editor cannot call private statistics RPC');
select pg_temp.expect_error($q$insert into public.contact_messages(full_name,phone,email,subject,message) values ('Denied Person','0771234567','denied@example.invalid','Denied','This message is denied')$q$, '42501', 'content editor cannot insert private contact records');
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub', '33000000-0000-4000-8000-000000000005', true);
select pg_temp.expect_error($q$select public.enquiry_list_employer_requests('{}')$q$, '42501', 'inactive recruiter cannot call enquiry list RPC');
select pg_temp.expect_error($q$select public.enquiry_stats()$q$, '42501', 'inactive recruiter cannot call enquiry statistics RPC');
reset role;

set local role anon;
select pg_temp.expect_error($q$select public.enquiry_list_contact_messages('{}')$q$, '42501', 'anonymous users cannot read contact messages');
select pg_temp.expect_error($q$insert into public.contact_messages(full_name,phone,email,subject,message) values ('Denied Person','0771234567','denied@example.invalid','Denied','This message is denied')$q$, '42501', 'anonymous users cannot persist contact form submissions');
select pg_temp.expect_error($q$insert into public.employer_requests(company_name,country,contact_person,position,email,phone,industry,job_title_required,number_of_workers,required_experience) values ('Denied Company','Qatar','Denied Person','Manager','denied@example.invalid','0771234567','Fictional','Denied Role',1,'None')$q$, '42501', 'anonymous users cannot persist employer form submissions');
reset role;

rollback;
