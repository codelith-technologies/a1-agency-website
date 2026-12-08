\set ON_ERROR_STOP on

create extension if not exists dblink;

select gen_random_uuid()::text as owner_id \gset
insert into auth.users(id) values (:'owner_id');
insert into public.staff_profiles(user_id, role, active)
values (:'owner_id', 'owner', true);

insert into public.countries(slug, name, short_name, flag, region, summary)
values ('phase34b-concurrency-' || :'owner_id', 'Fictional Concurrent Country', 'Test', 'FC', 'Test', 'Fictional test data.')
returning id as country_id \gset
insert into public.job_categories(slug, name, icon, description, agency_confirmed, is_published)
values ('phase34b-concurrency-' || :'owner_id', 'Fictional Concurrent Category', 'Briefcase', 'Fictional test data.', true, true)
returning id as category_id \gset
insert into public.jobs(
  reference, slug, title, country_id, category_id, employer_name, currency,
  vacancy_count, description, closing_date, status
) values (
  'TEST-' || left(:'owner_id', 8),
  'phase34b-concurrency-' || :'owner_id',
  'Fictional Closed Vacancy',
  :'country_id',
  :'category_id',
  'Fictional Test Employer',
  'LKR',
  1,
  'Fictional test details.',
  (now() at time zone 'Asia/Colombo')::date - 1,
  'closed'
)
returning id as job_id \gset
insert into public.applicants(full_name, nic, phone, email)
values ('Fictional Existing Candidate', '991231123V', '+94770000002', 'concurrent@example.invalid')
returning id as applicant_id \gset
insert into public.public_application_intakes(
  job_id, payload, privacy_consent, privacy_notice_version, status
) values (
  :'job_id',
  '{
    "fullName":"Fictional Submitted Name",
    "nic":"991231123V",
    "dateOfBirth":"1990-01-01",
    "district":"Kandy",
    "address":"123 Fictional Street",
    "phone":"+94771234567",
    "whatsapp":"",
    "email":null,
    "currentOccupation":"Fictional occupation",
    "yearsOfExperience":"1-2 years",
    "highestQualification":"Diploma",
    "professionalQualifications":"",
    "relevantSkills":"",
    "hasDrivingLicence":false,
    "overseasExperience":""
  }'::jsonb,
  true,
  'fictional-test-v1',
  'reviewed'
)
returning id as intake_id, updated_at::text as expected_version \gset
create temp table phase34b_test_ids(
  owner_id uuid,
  job_id uuid,
  applicant_id uuid,
  intake_id uuid
);
insert into phase34b_test_ids values (:'owner_id', :'job_id', :'applicant_id', :'intake_id');

select dblink_connect(
  'conversion_a',
  format(
    'host=%s port=%s dbname=%s user=postgres',
    inet_server_addr(),
    current_setting('port'),
    current_database()
  )
);
select dblink_connect(
  'conversion_b',
  format(
    'host=%s port=%s dbname=%s user=postgres',
    inet_server_addr(),
    current_setting('port'),
    current_database()
  )
);
select dblink_exec('conversion_a', format('set request.jwt.claim.sub = %L', :'owner_id'));
select dblink_exec('conversion_b', format('set request.jwt.claim.sub = %L', :'owner_id'));

begin;
select id from public.public_application_intakes where id = :'intake_id' for update;
select dblink_send_query(
  'conversion_a',
  format(
    'select public.recruitment_convert_public_application_intake(%L::uuid, %L::timestamptz, true)',
    :'intake_id',
    :'expected_version'
  )
);
select dblink_send_query(
  'conversion_b',
  format(
    'select public.recruitment_convert_public_application_intake(%L::uuid, %L::timestamptz, true)',
    :'intake_id',
    :'expected_version'
  )
);
select pg_sleep(0.1);
do $$
begin
  if dblink_is_busy('conversion_a') <> 1 or dblink_is_busy('conversion_b') <> 1 then
    raise exception 'Both conversion requests must be waiting on the same intake lock.';
  end if;
end;
$$;
commit;

create temp table phase34b_conversion_results(response jsonb);
insert into phase34b_conversion_results
select response from dblink_get_result('conversion_a') as result(response jsonb);
insert into phase34b_conversion_results
select response from dblink_get_result('conversion_b') as result(response jsonb);
select dblink_disconnect('conversion_a');
select dblink_disconnect('conversion_b');

do $$
begin
  if (select count(*) from phase34b_conversion_results) <> 2
    or (select count(*) from phase34b_conversion_results where response->>'already_converted' = 'false') <> 1
    or (select count(*) from phase34b_conversion_results where response->>'already_converted' = 'true') <> 1 then
    raise exception 'Concurrent conversion did not produce one creation and one idempotent result.';
  end if;
  if (select count(*) from public.job_applications
      where applicant_id = (select applicant_id from phase34b_test_ids)
        and job_id = (select job_id from phase34b_test_ids)) <> 1
    or not exists (
      select 1 from public.public_application_intakes
      where id = (select intake_id from phase34b_test_ids)
        and status = 'converted'
        and converted_applicant_id = (select applicant_id from phase34b_test_ids)
    ) then
    raise exception 'Concurrent conversion created duplicate records or lost the conversion link.';
  end if;
end;
$$;

delete from public.application_status_history
where application_id in (
  select id from public.job_applications where applicant_id = :'applicant_id' and job_id = :'job_id'
);
delete from public.audit_logs where record_id = :'intake_id';
delete from public.public_application_intakes where id = :'intake_id';
delete from public.job_applications where applicant_id = :'applicant_id' and job_id = :'job_id';
delete from public.applicants where id = :'applicant_id';
delete from public.jobs where id = :'job_id';
delete from public.job_categories where id = :'category_id';
delete from public.countries where id = :'country_id';
delete from public.staff_profiles where user_id = :'owner_id';
delete from auth.users where id = :'owner_id';
