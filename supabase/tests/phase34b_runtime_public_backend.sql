begin;

do $$
begin
  if exists (select 1 from public.runtime_feature_flags where enabled) then
    raise exception 'Runtime features must be off after migration.';
  end if;
  if has_table_privilege('anon', 'public.runtime_feature_flags', 'select')
    or has_table_privilege('authenticated', 'public.runtime_feature_flags', 'select')
    or has_table_privilege('anon', 'public.runtime_feature_flags', 'insert')
    or has_table_privilege('anon', 'public.runtime_feature_flags', 'delete')
    or has_table_privilege('anon', 'public.runtime_feature_flags', 'truncate')
    or has_table_privilege('authenticated', 'public.runtime_feature_flags', 'insert')
    or has_table_privilege('authenticated', 'public.runtime_feature_flags', 'delete')
    or has_table_privilege('authenticated', 'public.runtime_feature_flags', 'truncate')
    or has_table_privilege('anon', 'public.runtime_feature_flags', 'update')
    or has_table_privilege('authenticated', 'public.runtime_feature_flags', 'update')
    or has_table_privilege('service_role', 'public.runtime_feature_flags', 'insert')
    or has_table_privilege('service_role', 'public.runtime_feature_flags', 'update')
    or has_table_privilege('service_role', 'public.runtime_feature_flags', 'delete')
    or has_table_privilege('service_role', 'public.runtime_feature_flags', 'truncate') then
    raise exception 'Runtime feature flags must not be directly modifiable by API roles.';
  end if;
  if not has_table_privilege('service_role', 'public.runtime_feature_flags', 'select') then
    raise exception 'The server role must retain read access to runtime feature flags.';
  end if;
  if has_function_privilege('service_role', 'public.phase34b_configure_runtime_feature(text,boolean)', 'execute')
    or has_function_privilege('authenticated', 'public.phase34b_configure_runtime_feature(text,boolean)', 'execute')
    or has_function_privilege('anon', 'public.phase34b_configure_runtime_feature(text,boolean)', 'execute') then
    raise exception 'Runtime feature activation must not be executable by API roles.';
  end if;
  if not has_function_privilege('service_role', 'public.phase34b_prepare_public_submission(text,uuid,text,text)', 'execute')
    or has_function_privilege('anon', 'public.phase34b_prepare_public_submission(text,uuid,text,text)', 'execute')
    or has_function_privilege('authenticated', 'public.phase34b_prepare_public_submission(text,uuid,text,text)', 'execute')
    or has_function_privilege('service_role', 'public.phase34b_take_submission_slot(text,text)', 'execute') then
    raise exception 'Submission preparation must be exposed only as the service-role RPC.';
  end if;
  if has_table_privilege('anon', 'public.public_application_intakes', 'select')
    or has_table_privilege('authenticated', 'public.public_application_intakes', 'select') then
    raise exception 'Public application intake rows must not be directly readable.';
  end if;
  if has_function_privilege('anon', 'public.recruitment_get_public_application_intake(uuid)', 'execute') then
    raise exception 'Anonymous users must not execute the intake detail RPC.';
  end if;
  if has_function_privilege('authenticated', 'public.phase34b_submit_public_application(text,jsonb,text,uuid,text)', 'execute') then
    raise exception 'Browser-authenticated users must not execute public intake writes.';
  end if;
  if has_function_privilege('anon', 'public.recruitment_convert_public_application_intake(uuid,timestamptz,boolean)', 'execute') then
    raise exception 'Anonymous users must not convert public application enquiries.';
  end if;
  if not has_function_privilege('service_role', 'public.phase34b_cleanup_public_submissions(integer)', 'execute')
    or has_function_privilege('authenticated', 'public.phase34b_cleanup_public_submissions(integer)', 'execute')
    or has_function_privilege('anon', 'public.phase34b_cleanup_public_submissions(integer)', 'execute') then
    raise exception 'Operational cleanup must be callable only by the service role.';
  end if;
  if to_regclass('public.applicants_normalized_nic_idx') is null
    or to_regclass('public.applications_candidate_job_unique') is null then
    raise exception 'Phase 32 identity and application history protections must remain installed.';
  end if;
  if (select public from storage.buckets where id = 'recruitment-documents') then
    raise exception 'Recruitment documents must remain private.';
  end if;
  if exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and qual ilike '%recruitment-documents%'
  ) then
    raise exception 'No recruitment-document storage access policy should be introduced.';
  end if;
end;
$$;

insert into auth.users(id) values
  ('00000000-0000-4000-8000-000000000001'),
  ('00000000-0000-4000-8000-000000000002'),
  ('00000000-0000-4000-8000-000000000003');
insert into public.staff_profiles(user_id, role, active) values
  ('00000000-0000-4000-8000-000000000001', 'owner', true),
  ('00000000-0000-4000-8000-000000000002', 'recruiter', true),
  ('00000000-0000-4000-8000-000000000003', 'content_editor', true);

grant execute on function public.phase34b_configure_runtime_feature(text, boolean) to authenticated;
set session authorization authenticated;
do $$
begin
  begin
    perform public.phase34b_configure_runtime_feature('public_applications', true);
    raise exception 'A browser-authenticated role unexpectedly activated a runtime feature.';
  exception when insufficient_privilege then
    null;
  end;
end;
$$;
reset session authorization;
revoke all on function public.phase34b_configure_runtime_feature(text, boolean) from authenticated;

insert into public.countries(slug, name, short_name, flag, region, summary)
values ('fictional-test-country', 'Fictional Test Country', 'Test', 'FT', 'Test Region', 'Fictional test destination.');
insert into public.job_categories(slug, name, icon, description, agency_confirmed, is_published)
values ('fictional-test-field', 'Fictional Test Field', 'Briefcase', 'Fictional test category.', true, true);
insert into public.jobs(
  reference, slug, title, country_id, category_id, employer_name, currency,
  vacancy_count, description, closing_date, status
)
select 'TEST-34B-001', 'fictional-test-vacancy', 'Fictional Test Vacancy',
  c.id, cat.id, 'Fictional Test Employer', 'LKR', 2, 'Fictional test description.',
  (now() at time zone 'Asia/Colombo')::date + 30, 'draft'
from public.countries c cross join public.job_categories cat
where c.slug = 'fictional-test-country' and cat.slug = 'fictional-test-field';

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', true);
set role authenticated;

do $$
begin
  begin
    update public.jobs set status = 'published' where slug = 'fictional-test-vacancy';
    raise exception 'Publication unexpectedly succeeded while the flag was off.';
  exception when insufficient_privilege then
    null;
  end;
end;
$$;

reset role;
select public.phase34b_configure_runtime_feature('job_publication', true);
set role authenticated;
update public.jobs set status = 'published' where slug = 'fictional-test-vacancy';
do $$
begin
  begin
    update public.jobs set title = '   ' where slug = 'fictional-test-vacancy';
    raise exception 'An invalid edit to a published vacancy unexpectedly succeeded.';
  exception when check_violation then
    null;
  end;
  update public.jobs
  set title = 'Fictional Test Vacancy - Updated',
      description = 'Updated fictional publication details.'
  where slug = 'fictional-test-vacancy';
  if not exists (
    select 1 from public.jobs
    where slug = 'fictional-test-vacancy'
      and title = 'Fictional Test Vacancy - Updated'
      and description = 'Updated fictional publication details.'
      and status = 'published'
      and published_at is not null
  ) then
    raise exception 'Valid edits to a published vacancy were not preserved.';
  end if;
end;
$$;
reset role;

do $$
begin
  if (select published_at is null from public.jobs where slug = 'fictional-test-vacancy') then
    raise exception 'Publication timestamp was not set.';
  end if;
  if not exists (
    select 1 from public.jobs j
    join public.countries c on c.id = j.country_id and c.active
    join public.job_categories cat on cat.id = j.category_id and cat.is_published
    where j.slug = 'fictional-test-vacancy'
      and j.status = 'published'
      and j.published_at <= now()
      and j.closing_date >= (now() at time zone 'Asia/Colombo')::date
      and j.vacancy_count > 0
  ) then
    raise exception 'The fictional vacancy is not eligible after publication.';
  end if;
end;
$$;

set role anon;
do $$
begin
  if (select count(*) from public.jobs where slug = 'fictional-test-vacancy') <> 1
    or exists (select 1 from public.jobs where slug = 'fictional-recruiter-vacancy') then
    raise exception 'Anonymous job reads exposed unpublished vacancies or hid the published one.';
  end if;
end;
$$;
reset role;

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000002', true);
set role authenticated;
insert into public.jobs(
  reference, slug, title, country_id, category_id, employer_name, currency,
  vacancy_count, description, closing_date, status
)
select 'TEST-34B-002', 'fictional-recruiter-vacancy', 'Fictional Recruiter Vacancy',
  c.id, cat.id, 'Fictional Test Employer', 'LKR', 1, 'Fictional test description.',
  (now() at time zone 'Asia/Colombo')::date + 30, 'draft'
from public.countries c cross join public.job_categories cat
where c.slug = 'fictional-test-country' and cat.slug = 'fictional-test-field';
do $$
begin
  begin
    update public.jobs set status = 'published' where slug = 'fictional-recruiter-vacancy';
    raise exception 'Recruiter publication unexpectedly succeeded.';
  exception when insufficient_privilege then
    null;
  end;
end;
$$;
reset role;

set role service_role;
do $$
begin
  begin
    perform public.phase34b_submit_public_application(
      'fictional-test-vacancy',
      '{"privacyConsent":true}'::jsonb,
      'fictional-privacy-v1',
      '00000000-0000-4000-8000-000000000010',
      repeat('0', 64)
    );
    raise exception 'Public application submission unexpectedly succeeded while disabled.';
  exception when insufficient_privilege then
    null;
  end;
end;
$$;
reset role;

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', true);
select public.phase34b_configure_runtime_feature('public_applications', true);
select public.phase34b_configure_runtime_feature('public_contact_messages', true);
select public.phase34b_configure_runtime_feature('public_employer_requests', true);
select public.phase34b_configure_runtime_feature('public_cv_uploads', false);

set role service_role;
do $$
declare
  request_payload jsonb := '{
    "fullName":"Fictional Applicant",
    "nic":"900101123V",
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
    "overseasExperience":"",
    "privacyConsent":true
  }'::jsonb;
  first_result jsonb;
  retry_result jsonb;
  preparation_result jsonb;
  limit_hash text := repeat('a', 64);
  application_index integer;
  current_key uuid;
begin
  preparation_result := public.phase34b_prepare_public_submission(
    'application', '00000000-0000-4000-8000-000000000011',
    repeat('1', 64), limit_hash
  );
  if preparation_result->>'allowed' <> 'true' or preparation_result->>'replayed' <> 'false' then
    raise exception 'A new application attempt was not admitted by the rate limiter.';
  end if;
  first_result := public.phase34b_submit_public_application(
    'fictional-test-vacancy', request_payload, 'fictional-privacy-v1',
    '00000000-0000-4000-8000-000000000011', repeat('1', 64)
  );
  preparation_result := public.phase34b_prepare_public_submission(
    'application', '00000000-0000-4000-8000-000000000011',
    repeat('1', 64), limit_hash
  );
  if preparation_result->>'allowed' <> 'true' or preparation_result->>'replayed' <> 'true'
    or preparation_result->'response' <> first_result then
    raise exception 'An idempotent retry was not replayed without consuming another rate-limit slot.';
  end if;
  retry_result := public.phase34b_submit_public_application(
    'fictional-test-vacancy', request_payload, 'fictional-privacy-v1',
    '00000000-0000-4000-8000-000000000011', repeat('1', 64)
  );
  if first_result <> retry_result then
    raise exception 'An idempotent retry did not return the original receipt.';
  end if;
  begin
    perform public.phase34b_prepare_public_submission(
      'application', '00000000-0000-4000-8000-000000000011',
      repeat('2', 64), limit_hash
    );
    raise exception 'An idempotency key was reused with a different request fingerprint.';
  exception when SQLSTATE '22023' then
    null;
  end;

  preparation_result := public.phase34b_prepare_public_submission(
    'application', '00000000-0000-4000-8000-000000000012',
    repeat('3', 64), limit_hash
  );
  if preparation_result->>'allowed' <> 'true' then
    raise exception 'A second distinct application was not admitted.';
  end if;
  perform public.phase34b_submit_public_application(
    'fictional-test-vacancy', request_payload, 'fictional-privacy-v1',
    '00000000-0000-4000-8000-000000000012', repeat('3', 64)
  );

  for application_index in 1..5 loop
    current_key := gen_random_uuid();
    preparation_result := public.phase34b_prepare_public_submission(
      'application', current_key, repeat('4', 64), repeat('b', 64)
    );
    if preparation_result->>'allowed' <> 'true' then
      raise exception 'An application within the rate limit was rejected.';
    end if;
    perform public.phase34b_submit_public_application(
      'fictional-test-vacancy', request_payload, 'fictional-privacy-v1',
      current_key, repeat('4', 64)
    );
  end loop;
  preparation_result := public.phase34b_prepare_public_submission(
    'application', gen_random_uuid(), repeat('5', 64), repeat('b', 64)
  );
  if preparation_result->>'allowed' <> 'false' then
    raise exception 'The application rate limit did not reject the excess request.';
  end if;

  preparation_result := public.phase34b_prepare_public_submission(
    'contact_message', '00000000-0000-4000-8000-000000000020',
    repeat('6', 64), repeat('c', 64)
  );
  if preparation_result->>'allowed' <> 'true' then
    raise exception 'The contact submission was not admitted.';
  end if;
  perform public.phase34b_submit_public_contact(
    '{"full_name":"Fictional Contact","phone":"+94771234567","email":"test@example.invalid","subject":"Fictional enquiry","message":"This is a fictional database test enquiry."}'::jsonb,
    'fictional-privacy-v1', '00000000-0000-4000-8000-000000000020', repeat('6', 64)
  );
  preparation_result := public.phase34b_prepare_public_submission(
    'employer_request', '00000000-0000-4000-8000-000000000021',
    repeat('7', 64), repeat('d', 64)
  );
  if preparation_result->>'allowed' <> 'true' then
    raise exception 'The employer submission was not admitted.';
  end if;
  perform public.phase34b_submit_public_employer_request(
    '{"company_name":"Fictional Company","country":"Fictional Country","website":null,"contact_person":"Fictional Contact","position":"Fictional Role","email":"test@example.invalid","phone":"+94771234567","industry":"Fictional Industry","job_title_required":"Fictional Role","number_of_workers":2,"required_experience":"1-2 years","qualifications":null,"salary":null,"benefits":null,"expected_joining_date":null,"additional_requirements":null}'::jsonb,
    'fictional-authorization-v1', '00000000-0000-4000-8000-000000000021', repeat('7', 64)
  );
end;
$$;
reset role;

do $$
begin
  if (select count(*) from public.public_application_intakes) <> 7 then
    raise exception 'Separate fictional submissions were incorrectly merged or rate-limited incorrectly.';
  end if;
  if (select count(*) from public.applicants) <> 0 or (select count(*) from public.job_applications) <> 0 then
    raise exception 'Public intake must not create candidate or formal application records.';
  end if;
  if (select request_count from public.public_submission_rate_limits where client_hash = repeat('a', 64)) <> 2
    or (select request_count from public.public_submission_rate_limits where client_hash = repeat('b', 64)) <> 6 then
    raise exception 'Idempotent success retries were double-counted or rate limit attempts were not retained.';
  end if;
end;
$$;

do $$
begin
  begin
    perform public.phase34b_configure_runtime_feature('public_cv_uploads', true);
    raise exception 'CV upload activation unexpectedly succeeded.';
  exception when SQLSTATE '22023' then
    null;
  end;
  if (select enabled from public.runtime_feature_flags where feature_key = 'public_cv_uploads') then
    raise exception 'CV uploads must remain disabled.';
  end if;
end;
$$;

update public.jobs
set closing_date = (now() at time zone 'Asia/Colombo')::date - 1
where slug = 'fictional-test-vacancy';
update public.jobs set status = 'closed' where slug = 'fictional-test-vacancy';
do $$
begin
  if not exists (
    select 1 from public.jobs
    where slug = 'fictional-test-vacancy'
      and status = 'closed'
      and closing_date < (now() at time zone 'Asia/Colombo')::date
  ) then
    raise exception 'Closing an already-published vacancy did not remain available.';
  end if;
end;
$$;
set role service_role;
do $$
declare
  preparation_result jsonb;
begin
  preparation_result := public.phase34b_prepare_public_submission(
    'application',
    '00000000-0000-4000-8000-000000000030',
    repeat('8', 64),
    repeat('e', 64)
  );
  if preparation_result->>'allowed' <> 'true' then
    raise exception 'The failed submission attempt was not counted before processing.';
  end if;
  begin
    perform public.phase34b_submit_public_application(
      'fictional-test-vacancy',
      '{"privacyConsent":true}'::jsonb,
      'fictional-privacy-v1',
      '00000000-0000-4000-8000-000000000030',
      repeat('8', 64)
    );
    raise exception 'A closed vacancy accepted a public application.';
  exception when SQLSTATE '22023' then
    null;
  end;
end;
$$;
reset role;
do $$
begin
  if (select request_count from public.public_submission_rate_limits where client_hash = repeat('e', 64)) <> 1 then
    raise exception 'A failed public submission transaction rolled back its separately recorded rate-limit attempt.';
  end if;
end;
$$;

insert into public.applicants(full_name, nic, phone, email)
values ('Fictional Existing Candidate', '900101123V', '+94770000001', 'preserved@example.invalid');

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000002', true);
set role authenticated;
do $$
declare
  intake_page jsonb;
  intake_detail jsonb;
  intake_id uuid;
  expected_version timestamptz;
  status_result jsonb;
  conversion_result jsonb;
  duplicate_intake_id uuid;
  duplicate_version timestamptz;
begin
  intake_page := public.recruitment_list_public_application_intakes('{"status":"pending"}'::jsonb);
  if intake_page->'rows'->0->>'masked_nic' = '900101123V' then
    raise exception 'The intake list exposed an unmasked NIC.';
  end if;
  intake_id := (intake_page->'rows'->0->>'id')::uuid;
  intake_detail := public.recruitment_get_public_application_intake(intake_id);
  if intake_detail->'payload'->>'nic' <> '900101123V' then
    raise exception 'Authorized staff did not receive the requested intake detail.';
  end if;
  expected_version := (intake_page->'rows'->0->>'updated_at')::timestamptz;
  begin
    perform public.recruitment_convert_public_application_intake(intake_id, expected_version, true);
    raise exception 'An unreviewed enquiry unexpectedly converted.';
  exception when SQLSTATE '22023' then
    null;
  end;
  status_result := public.recruitment_set_public_application_intake_status(intake_id, expected_version, 'reviewed');
  if status_result->>'status' <> 'reviewed' then
    raise exception 'Authorized intake status update failed.';
  end if;
  begin
    perform public.recruitment_convert_public_application_intake(
      intake_id,
      (status_result->>'updated_at')::timestamptz,
      false
    );
    raise exception 'Conversion unexpectedly succeeded without staff identity confirmation.';
  exception when SQLSTATE '22023' then
    null;
  end;
  conversion_result := public.recruitment_convert_public_application_intake(
    intake_id,
    (status_result->>'updated_at')::timestamptz,
    true
  );
  if conversion_result->>'status' <> 'converted'
    or conversion_result->>'already_converted' <> 'false'
    or conversion_result->>'reference' is null then
    raise exception 'Reviewed enquiry did not create its candidate and formal application.';
  end if;
  if not exists (
    select 1 from public.jobs
    where slug = 'fictional-test-vacancy' and status = 'closed'
  ) then
    raise exception 'The conversion-after-closure test did not use a closed vacancy.';
  end if;
  if not exists (
    select 1 from public.applicants
    where id = (conversion_result->>'applicant_id')::uuid
      and full_name = 'Fictional Existing Candidate'
      and phone = '+94770000001'
      and email = 'preserved@example.invalid'
  ) then
    raise exception 'Conversion overwrote a pre-existing candidate record.';
  end if;
  status_result := public.recruitment_convert_public_application_intake(intake_id, expected_version, true);
  if status_result->>'already_converted' <> 'true'
    or status_result->>'application_id' <> conversion_result->>'application_id'
    or status_result->>'reference' <> conversion_result->>'reference' then
    raise exception 'Repeated conversion did not return the existing application.';
  end if;

  select (entry->>'id')::uuid, (entry->>'updated_at')::timestamptz
  into duplicate_intake_id, duplicate_version
  from jsonb_array_elements(intake_page->'rows') as pending_rows(entry)
  where entry->>'id' <> intake_id::text
  limit 1;
  status_result := public.recruitment_set_public_application_intake_status(
    duplicate_intake_id, duplicate_version, 'reviewed'
  );
  begin
    perform public.recruitment_convert_public_application_intake(
      duplicate_intake_id,
      (status_result->>'updated_at')::timestamptz,
      true
    );
    raise exception 'A duplicate candidate/vacancy application unexpectedly converted.';
  exception when unique_violation then
    null;
  end;
  intake_detail := public.recruitment_get_public_application_intake(duplicate_intake_id);
  if intake_detail->>'status' <> 'reviewed' then
    raise exception 'A duplicate application did not remain available for staff review.';
  end if;

  update public.jobs set status = 'archived' where slug = 'fictional-test-vacancy';
  update public.jobs set title = 'Fictional Archived Vacancy - Edited' where slug = 'fictional-test-vacancy';
  if not exists (
    select 1 from public.jobs
    where slug = 'fictional-test-vacancy'
      and status = 'archived'
      and title = 'Fictional Archived Vacancy - Edited'
  ) then
    raise exception 'Archiving or editing an archived vacancy was blocked.';
  end if;
end;
$$;
reset role;

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000003', true);
set role authenticated;
do $$
begin
  begin
    perform public.recruitment_list_public_application_intakes('{}'::jsonb);
    raise exception 'Content editor unexpectedly read recruitment intake.';
  exception when insufficient_privilege then
    null;
  end;
  begin
    perform public.recruitment_convert_public_application_intake(
      '00000000-0000-4000-8000-000000000040',
      now(),
      true
    );
    raise exception 'Content editor unexpectedly converted an application enquiry.';
  exception when insufficient_privilege then
    null;
  end;
end;
$$;
reset role;

set local session_replication_role = replica;
update public.public_application_intakes set submitted_at = now() - interval '2 years';
update public.employer_requests set submitted_at = now() - interval '2 years' where submission_channel = 'public_web';
update public.contact_messages set submitted_at = now() - interval '2 years' where submission_channel = 'public_web';
update public.public_submission_receipts set created_at = now() - interval '2 years';
update public.public_submission_rate_limits set window_started_at = now() - interval '2 years';
set local session_replication_role = origin;
do $$
declare
  before_intakes bigint;
  before_employers bigint;
  before_contacts bigint;
  before_candidates bigint;
  before_applications bigint;
  cleanup_result jsonb;
begin
  select count(*) into before_intakes from public.public_application_intakes;
  select count(*) into before_employers from public.employer_requests where submission_channel = 'public_web';
  select count(*) into before_contacts from public.contact_messages where submission_channel = 'public_web';
  select count(*) into before_candidates from public.applicants;
  select count(*) into before_applications from public.job_applications;

  cleanup_result := public.phase34b_cleanup_public_submissions(1);
  if (cleanup_result->>'applications')::bigint <> 0
    or (cleanup_result->>'employer_requests')::bigint <> 0
    or (cleanup_result->>'contact_messages')::bigint <> 0 then
    raise exception 'Operational cleanup reported business-record deletions.';
  end if;
  if (select count(*) from public.public_application_intakes) <> before_intakes
    or (select count(*) from public.employer_requests where submission_channel = 'public_web') <> before_employers
    or (select count(*) from public.contact_messages where submission_channel = 'public_web') <> before_contacts
    or (select count(*) from public.applicants) <> before_candidates
    or (select count(*) from public.job_applications) <> before_applications then
    raise exception 'Operational cleanup deleted business records.';
  end if;
  if (cleanup_result->>'receipts')::bigint = 0 or (cleanup_result->>'rate_limits')::bigint = 0 then
    raise exception 'Operational cleanup did not expire old receipts and counters.';
  end if;
end;
$$;

do $$
begin
  if has_table_privilege('anon', 'public.contact_messages', 'select')
    or has_table_privilege('anon', 'public.employer_requests', 'select') then
    raise exception 'Public form submissions must remain private to staff.';
  end if;
  if not exists (select 1 from public.audit_logs where action = 'public_application_intake_viewed')
    or not exists (select 1 from public.audit_logs where action = 'public_submission_received') then
    raise exception 'Public submission and sensitive-detail access audit events are missing.';
  end if;
  if not exists (
    select 1 from public.audit_logs
    where action = 'public_application_intake_converted'
      and metadata ? 'applicant_id' and metadata ? 'application_id'
      and metadata->>'identity_confirmed' = 'true'
  ) then
    raise exception 'Application conversion provenance is missing.';
  end if;
  if not exists (
    select 1 from public.audit_logs
    where action = 'runtime_feature_changed'
      and metadata->>'database_session_user' = 'postgres'
  ) then
    raise exception 'Runtime feature activation database provenance is missing.';
  end if;
  if (select count(*) from public.applicants) <> 1
    or (select count(*) from public.job_applications) <> 1 then
    raise exception 'One reviewed enquiry must create exactly one candidate and application.';
  end if;
  if exists (select 1 from public.runtime_feature_flags where feature_key = 'public_cv_uploads' and enabled) then
    raise exception 'CV uploads must remain disabled.';
  end if;
end;
$$;

rollback;
