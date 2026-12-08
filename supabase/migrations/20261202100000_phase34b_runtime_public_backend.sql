begin;

create table public.runtime_feature_flags (
  feature_key text primary key check (feature_key in (
    'job_publication',
    'public_applications',
    'public_employer_requests',
    'public_contact_messages',
    'public_cv_uploads'
  )),
  enabled boolean not null default false,
  changed_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.runtime_feature_flags(feature_key, enabled) values
  ('job_publication', false),
  ('public_applications', false),
  ('public_employer_requests', false),
  ('public_contact_messages', false),
  ('public_cv_uploads', false);

alter table public.runtime_feature_flags enable row level security;
revoke all on public.runtime_feature_flags from public, anon, authenticated, service_role;
grant select on public.runtime_feature_flags to service_role;

create table public.public_submission_rate_limits (
  form_key text not null,
  client_hash text not null check (client_hash ~ '^[0-9a-f]{64}$'),
  window_started_at timestamptz not null,
  request_count integer not null check (request_count > 0),
  primary key (form_key, client_hash),
  check (form_key in ('application', 'employer_request', 'contact_message'))
);

create table public.public_submission_receipts (
  form_key text not null,
  idempotency_key uuid not null,
  request_fingerprint text not null check (request_fingerprint ~ '^[0-9a-f]{64}$'),
  response jsonb not null,
  created_at timestamptz not null default now(),
  primary key (form_key, idempotency_key),
  check (form_key in ('application', 'employer_request', 'contact_message')),
  check (jsonb_typeof(response) = 'object')
);

create table public.public_application_intakes (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs(id) on delete restrict,
  payload jsonb not null,
  privacy_consent boolean not null check (privacy_consent),
  privacy_notice_version text not null check (length(btrim(privacy_notice_version)) between 1 and 80),
  status text not null default 'pending' check (status in ('pending', 'reviewed', 'rejected')),
  submitted_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (jsonb_typeof(payload) = 'object')
);

create index public_application_intakes_status_submitted_idx
  on public.public_application_intakes(status, submitted_at desc, id);

alter table public.public_application_intakes
  drop constraint public_application_intakes_status_check,
  add constraint public_application_intakes_status_check
    check (status in ('pending', 'reviewed', 'rejected', 'converted')),
  add column converted_applicant_id uuid references public.applicants(id) on delete restrict,
  add column converted_application_id uuid references public.job_applications(id) on delete restrict,
  add column converted_at timestamptz,
  add constraint public_application_intakes_conversion_fields_check check (
    (converted_applicant_id is null and converted_application_id is null and converted_at is null)
    or (converted_applicant_id is not null and converted_application_id is not null and converted_at is not null)
  );

alter table public.public_application_intakes enable row level security;
revoke all on public.public_application_intakes from public, anon, authenticated;

create or replace function public.recruitment_guard_application()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  vacancy public.jobs;
  conversion_intake_id uuid;
begin
  if tg_op = 'INSERT' then
    conversion_intake_id := nullif(
      pg_catalog.current_setting('recruitment.public_intake_conversion', true),
      ''
    )::uuid;
    if conversion_intake_id is not null then
      if (select auth.uid()) is null
        or not public.has_staff_role(array['owner', 'administrator', 'recruiter']::text[])
        or not exists (
          select 1 from public.public_application_intakes i
          where i.id = conversion_intake_id
            and i.job_id = new.job_id
            and i.status = 'reviewed'
            and i.converted_application_id is null
        ) then
        raise exception using errcode = '42501', message = 'A reviewed public application enquiry is required for conversion.';
      end if;
    else
      select * into vacancy from public.jobs where id = new.job_id for share;
      if not found or not public.job_accepts_applications(vacancy) then
        raise exception using errcode = '23514', message = 'Vacancy not eligible';
      end if;
    end if;
    if new.status <> 'APPLIED' then
      raise exception using errcode = '23514', message = 'Initial status must be APPLIED';
    end if;
    new.reference := 'APP-' || gen_random_uuid()::text;
    new.submitted_at := clock_timestamp();
  else
    if new.id is distinct from old.id or new.reference is distinct from old.reference
      or new.applicant_id is distinct from old.applicant_id or new.job_id is distinct from old.job_id
      or new.submitted_at is distinct from old.submitted_at or new.privacy_consent is distinct from old.privacy_consent then
      raise exception using errcode = '23514', message = 'Immutable application fields';
    end if;
    new.updated_at := clock_timestamp();
  end if;
  if new.privacy_consent is distinct from true or new.date_of_birth is null or new.date_of_birth > current_date
    or coalesce(length(btrim(new.district)),0) < 2 or coalesce(length(btrim(new.address)),0) < 5
    or coalesce(length(btrim(new.current_occupation)),0) < 1
    or coalesce(length(btrim(new.years_of_experience)),0) < 1
    or coalesce(length(btrim(new.highest_qualification)),0) < 1
    or (coalesce(new.whatsapp,'') <> '' and new.whatsapp !~ '^(0\d{9}|\+[1-9]\d{7,14})$')
    or length(coalesce(new.recruiter_notes,'')) > 10000
    or greatest(length(new.address),length(new.district),length(new.current_occupation),length(new.years_of_experience),
      length(new.highest_qualification),length(new.professional_qualifications),length(new.relevant_skills),length(new.overseas_experience)) > 4000 then
    raise exception using errcode = '23514', message = 'Invalid application fields or consent';
  end if;
  if (tg_op = 'INSERT' and new.cv_storage_path is not null)
    or (tg_op = 'UPDATE' and new.cv_storage_path is distinct from old.cv_storage_path) then
    raise exception using errcode = '23514', message = 'Document collection is disabled';
  end if;
  return new;
end;
$$;
revoke all on function public.recruitment_guard_application()
  from public, anon, authenticated, service_role;

alter table public.contact_messages
  add column submission_channel text not null default 'staff_admin'
    check (submission_channel in ('staff_admin', 'public_web')),
  add column public_notice_version text,
  add column idempotency_key uuid;
create unique index contact_messages_public_idempotency_idx
  on public.contact_messages(idempotency_key) where idempotency_key is not null;

alter table public.employer_requests
  add column submission_channel text not null default 'staff_admin'
    check (submission_channel in ('staff_admin', 'public_web')),
  add column authorization_version text,
  add column authorization_confirmed_at timestamptz,
  add column idempotency_key uuid;
create unique index employer_requests_public_idempotency_idx
  on public.employer_requests(idempotency_key) where idempotency_key is not null;

alter table public.public_submission_rate_limits enable row level security;
alter table public.public_submission_receipts enable row level security;
revoke all on public.public_submission_rate_limits, public.public_submission_receipts from public, anon, authenticated;

create or replace function public.phase34b_take_submission_slot(
  p_form_key text,
  p_client_hash text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  limit_count integer;
  limit_seconds integer := 900;
  current_count integer;
begin
  if p_form_key not in ('application', 'employer_request', 'contact_message')
    or p_client_hash is null
    or p_client_hash !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = '22023', message = 'Invalid public submission controls.';
  end if;

  limit_count := case p_form_key
    when 'application' then 5
    when 'employer_request' then 5
    else 10
  end;

  insert into public.public_submission_rate_limits(form_key, client_hash, window_started_at, request_count)
  values (p_form_key, p_client_hash, pg_catalog.clock_timestamp(), 1)
  on conflict (form_key, client_hash) do update
    set window_started_at = case
          when public.public_submission_rate_limits.window_started_at
            <= pg_catalog.clock_timestamp() - pg_catalog.make_interval(secs => limit_seconds)
          then pg_catalog.clock_timestamp()
          else public.public_submission_rate_limits.window_started_at
        end,
        request_count = case
          when public.public_submission_rate_limits.window_started_at
            <= pg_catalog.clock_timestamp() - pg_catalog.make_interval(secs => limit_seconds)
          then 1
          else public.public_submission_rate_limits.request_count + 1
        end
  returning request_count into current_count;

  return current_count <= limit_count;
end;
$$;

revoke all on function public.phase34b_take_submission_slot(text, text)
  from public, anon, authenticated, service_role;

create or replace function public.phase34b_prepare_public_submission(
  p_form_key text,
  p_idempotency_key uuid,
  p_request_fingerprint text,
  p_client_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  existing_response jsonb;
  existing_fingerprint text;
begin
  if p_form_key not in ('application', 'employer_request', 'contact_message')
    or p_idempotency_key is null
    or p_request_fingerprint is null
    or p_request_fingerprint !~ '^[0-9a-f]{64}$'
    or p_client_hash is null
    or p_client_hash !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = '22023', message = 'Invalid public submission controls.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_form_key || ':' || p_idempotency_key::text, 34)
  );
  select response, request_fingerprint
  into existing_response, existing_fingerprint
  from public.public_submission_receipts
  where form_key = p_form_key and idempotency_key = p_idempotency_key;

  if found then
    if existing_fingerprint <> p_request_fingerprint then
      raise exception using errcode = '22023', message = 'Idempotency key was reused with different submission data.';
    end if;
    return pg_catalog.jsonb_build_object(
      'allowed', true,
      'replayed', true,
      'response', existing_response
    );
  end if;

  return pg_catalog.jsonb_build_object(
    'allowed', public.phase34b_take_submission_slot(p_form_key, p_client_hash),
    'replayed', false
  );
end;
$$;

revoke all on function public.phase34b_prepare_public_submission(text, uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.phase34b_prepare_public_submission(text, uuid, text, text)
  to service_role;

create or replace function public.phase34b_guard_job_publication()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  is_transition boolean;
  publication_fields_changed boolean;
begin
  if tg_op = 'INSERT' then
    is_transition := true;
    publication_fields_changed := true;
  else
    is_transition := old.status is distinct from new.status;
    publication_fields_changed :=
      old.country_id is distinct from new.country_id
      or old.category_id is distinct from new.category_id
      or old.reference is distinct from new.reference
      or old.slug is distinct from new.slug
      or old.title is distinct from new.title
      or old.employer_name is distinct from new.employer_name
      or old.currency is distinct from new.currency
      or old.vacancy_count is distinct from new.vacancy_count
      or old.description is distinct from new.description
      or old.closing_date is distinct from new.closing_date;
  end if;

  if new.status = 'published' and is_transition then
    if not exists (
      select 1 from public.runtime_feature_flags
      where feature_key = 'job_publication' and enabled
    ) then
      raise exception using errcode = '42501', message = 'Job publication is disabled by the runtime feature control.';
    end if;
    if (select auth.uid()) is null
      or not public.has_staff_role(array['owner', 'administrator']::text[]) then
      raise exception using errcode = '42501', message = 'Owner or administrator authorization is required to publish jobs.';
    end if;
    if new.country_id is null or new.category_id is null
      or nullif(pg_catalog.btrim(new.reference), '') is null
      or nullif(pg_catalog.btrim(new.slug), '') is null
      or nullif(pg_catalog.btrim(new.title), '') is null
      or nullif(pg_catalog.btrim(new.employer_name), '') is null
      or nullif(pg_catalog.btrim(new.description), '') is null
      or new.currency <> 'LKR'
      or new.vacancy_count < 1
      or new.closing_date is null
      or new.closing_date <= (pg_catalog.now() at time zone 'Asia/Colombo')::date then
      raise exception using errcode = '23514', message = 'Job is missing required publication fields or has expired.';
    end if;
    if not exists (
      select 1 from public.countries c where c.id = new.country_id and c.active
    ) or not exists (
      select 1 from public.job_categories c where c.id = new.category_id and c.is_published
    ) then
      raise exception using errcode = '23514', message = 'Job requires an active country and a published category.';
    end if;
    new.published_at := pg_catalog.now();
  elsif new.status = 'published' and publication_fields_changed then
    if new.country_id is null or new.category_id is null
      or nullif(pg_catalog.btrim(new.reference), '') is null
      or nullif(pg_catalog.btrim(new.slug), '') is null
      or nullif(pg_catalog.btrim(new.title), '') is null
      or nullif(pg_catalog.btrim(new.employer_name), '') is null
      or nullif(pg_catalog.btrim(new.description), '') is null
      or new.currency <> 'LKR'
      or new.vacancy_count < 1
      or new.closing_date is null then
      raise exception using errcode = '23514', message = 'Published job edits must retain required publication fields.';
    end if;
    if not exists (
      select 1 from public.countries c where c.id = new.country_id and c.active
    ) or not exists (
      select 1 from public.job_categories c where c.id = new.category_id and c.is_published
    ) then
      raise exception using errcode = '23514', message = 'Published jobs require an active country and a published category.';
    end if;
    new.published_at := coalesce(old.published_at, pg_catalog.now());
  elsif new.status = 'published' then
    new.published_at := coalesce(old.published_at, pg_catalog.now());
  end if;
  return new;
end;
$$;

revoke all on function public.phase34b_guard_job_publication()
  from public, anon, authenticated, service_role;
drop trigger if exists guard_job_publication on public.jobs;
create trigger guard_job_publication
  before insert or update on public.jobs
  for each row execute function public.phase34b_guard_job_publication();

create or replace function public.phase34b_configure_runtime_feature(
  p_feature_key text,
  p_enabled boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  previous_value boolean;
begin
  -- Technical activation is a database-operator action, not an agency role.
  -- SECURITY DEFINER changes current_user, so check the original connection.
  if session_user <> 'postgres' then
    raise exception using errcode = '42501', message = 'Database operator authorization is required.';
  end if;
  if p_enabled is null or (p_feature_key = 'public_cv_uploads' and p_enabled) then
    raise exception using errcode = '22023', message = 'CV collection is unavailable; activation requires implemented and tested scanning infrastructure.';
  end if;
  if p_feature_key not in (
    'job_publication', 'public_applications', 'public_employer_requests',
    'public_contact_messages', 'public_cv_uploads'
  ) then
    raise exception using errcode = '22023', message = 'Unknown runtime feature.';
  end if;

  select enabled into previous_value
  from public.runtime_feature_flags where feature_key = p_feature_key for update;
  if not found then
    raise exception using errcode = '22023', message = 'Unknown runtime feature.';
  end if;

  update public.runtime_feature_flags
  set enabled = p_enabled, changed_by = (select auth.uid()), updated_at = pg_catalog.clock_timestamp()
  where feature_key = p_feature_key;

  if previous_value is distinct from p_enabled then
    insert into public.audit_logs(actor_id, action, table_name, metadata)
    values (
      (select auth.uid()),
      'runtime_feature_changed',
      'runtime_feature_flags',
      pg_catalog.jsonb_build_object(
        'feature_key', p_feature_key,
        'enabled', p_enabled,
        'database_session_user', session_user
      )
    );
  end if;
end;
$$;

revoke all on function public.phase34b_configure_runtime_feature(text, boolean) from public, anon, authenticated, service_role;

create or replace function public.phase34b_audit_public_submission()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.submission_channel = 'public_web' then
    insert into public.audit_logs(actor_id, action, table_name, record_id, metadata)
    values (
      null,
      'public_submission_received',
      tg_table_name,
      new.id,
      pg_catalog.jsonb_build_object('channel', 'public_web')
    );
  end if;
  return new;
end;
$$;

revoke all on function public.phase34b_audit_public_submission()
  from public, anon, authenticated, service_role;
create trigger phase34b_audit_public_contact
  after insert on public.contact_messages
  for each row execute function public.phase34b_audit_public_submission();
create trigger phase34b_audit_public_employer
  after insert on public.employer_requests
  for each row execute function public.phase34b_audit_public_submission();

create or replace function public.phase34b_submit_public_application(
  p_job_slug text,
  p_payload jsonb,
  p_privacy_notice_version text,
  p_idempotency_key uuid,
  p_request_fingerprint text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  job_row public.jobs;
  intake_id uuid;
  result jsonb;
  existing_fingerprint text;
begin
  if not exists (
    select 1 from public.runtime_feature_flags
    where feature_key = 'public_applications' and enabled
  ) then
    raise exception using errcode = '42501', message = 'Public application submissions are disabled.';
  end if;
  if p_idempotency_key is null
    or p_request_fingerprint is null or p_request_fingerprint !~ '^[0-9a-f]{64}$'
    or nullif(pg_catalog.btrim(p_job_slug), '') is null
    or p_payload is null
    or pg_catalog.jsonb_typeof(p_payload) <> 'object'
    or p_payload->>'privacyConsent' is distinct from 'true'
    or pg_catalog.length(pg_catalog.btrim(p_privacy_notice_version)) not between 1 and 80 then
    raise exception using errcode = '22023', message = 'Invalid application submission.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_idempotency_key::text, 34));
  select response, request_fingerprint into result, existing_fingerprint from public.public_submission_receipts
    where form_key = 'application' and idempotency_key = p_idempotency_key;
  if found then
    if existing_fingerprint <> p_request_fingerprint then
      raise exception using errcode = '22023', message = 'Idempotency key was reused with different submission data.';
    end if;
    return result;
  end if;

  select j.* into job_row from public.jobs j
  where j.slug = p_job_slug
    and j.status = 'published'
    and j.published_at is not null and j.published_at <= pg_catalog.now()
    and j.closing_date is not null
    and j.closing_date >= (pg_catalog.now() at time zone 'Asia/Colombo')::date
    and j.vacancy_count > 0
    and exists (select 1 from public.countries c where c.id = j.country_id and c.active)
    and exists (select 1 from public.job_categories c where c.id = j.category_id and c.is_published)
  for share;
  if not found then
    raise exception using errcode = '22023', message = 'The vacancy is not accepting applications.';
  end if;

  insert into public.public_application_intakes(
    job_id, payload, privacy_consent, privacy_notice_version
  ) values (
    job_row.id,
    p_payload - 'privacyConsent',
    true,
    pg_catalog.btrim(p_privacy_notice_version)
  ) returning id into intake_id;

  result := pg_catalog.jsonb_build_object(
    'reference', 'A1I-' || pg_catalog.upper(pg_catalog.substr(pg_catalog.replace(intake_id::text, '-', ''), 1, 12)),
    'status', 'received_for_review'
  );
  insert into public.public_submission_receipts(form_key, idempotency_key, request_fingerprint, response)
  values ('application', p_idempotency_key, p_request_fingerprint, result);
  insert into public.audit_logs(actor_id, action, table_name, record_id, metadata)
  values (null, 'public_application_intake_received', 'public_application_intakes', intake_id,
    pg_catalog.jsonb_build_object('job_id', job_row.id));
  return result;
end;
$$;

create or replace function public.phase34b_submit_public_contact(
  p_payload jsonb,
  p_notice_version text,
  p_idempotency_key uuid,
  p_request_fingerprint text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  contact_id uuid;
  result jsonb;
  existing_fingerprint text;
begin
  if not exists (
    select 1 from public.runtime_feature_flags
    where feature_key = 'public_contact_messages' and enabled
  ) then
    raise exception using errcode = '42501', message = 'Public contact submissions are disabled.';
  end if;
  if p_idempotency_key is null
    or p_request_fingerprint is null or p_request_fingerprint !~ '^[0-9a-f]{64}$'
    or p_payload is null
    or pg_catalog.jsonb_typeof(p_payload) <> 'object'
    or pg_catalog.length(pg_catalog.btrim(p_notice_version)) not between 1 and 80 then
    raise exception using errcode = '22023', message = 'Invalid contact submission.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_idempotency_key::text, 33));
  select response, request_fingerprint into result, existing_fingerprint from public.public_submission_receipts
    where form_key = 'contact_message' and idempotency_key = p_idempotency_key;
  if found then
    if existing_fingerprint <> p_request_fingerprint then
      raise exception using errcode = '22023', message = 'Idempotency key was reused with different submission data.';
    end if;
    return result;
  end if;
  insert into public.contact_messages(
    full_name, phone, email, subject, message, read, submission_channel,
    public_notice_version, idempotency_key
  ) values (
    p_payload->>'full_name', p_payload->>'phone', p_payload->>'email',
    p_payload->>'subject', p_payload->>'message', false, 'public_web',
    pg_catalog.btrim(p_notice_version), p_idempotency_key
  ) returning id into contact_id;

  result := pg_catalog.jsonb_build_object('reference', contact_id, 'status', 'received');
  insert into public.public_submission_receipts(form_key, idempotency_key, request_fingerprint, response)
  values ('contact_message', p_idempotency_key, p_request_fingerprint, result);
  return result;
end;
$$;

create or replace function public.phase34b_submit_public_employer_request(
  p_payload jsonb,
  p_authorization_version text,
  p_idempotency_key uuid,
  p_request_fingerprint text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  request_id uuid;
  result jsonb;
  existing_fingerprint text;
begin
  if not exists (
    select 1 from public.runtime_feature_flags
    where feature_key = 'public_employer_requests' and enabled
  ) then
    raise exception using errcode = '42501', message = 'Public employer submissions are disabled.';
  end if;
  if p_idempotency_key is null
    or p_request_fingerprint is null or p_request_fingerprint !~ '^[0-9a-f]{64}$'
    or p_payload is null
    or pg_catalog.jsonb_typeof(p_payload) <> 'object'
    or pg_catalog.length(pg_catalog.btrim(p_authorization_version)) not between 1 and 80 then
    raise exception using errcode = '22023', message = 'Invalid employer request.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_idempotency_key::text, 32));
  select response, request_fingerprint into result, existing_fingerprint from public.public_submission_receipts
    where form_key = 'employer_request' and idempotency_key = p_idempotency_key;
  if found then
    if existing_fingerprint <> p_request_fingerprint then
      raise exception using errcode = '22023', message = 'Idempotency key was reused with different submission data.';
    end if;
    return result;
  end if;
  insert into public.employer_requests(
    company_name, country, website, contact_person, position, email, phone, industry,
    job_title_required, number_of_workers, required_experience, qualifications, salary,
    benefits, expected_joining_date, additional_requirements, status, submission_channel,
    authorization_version, authorization_confirmed_at, idempotency_key
  ) values (
    p_payload->>'company_name', p_payload->>'country', nullif(p_payload->>'website', ''),
    p_payload->>'contact_person', p_payload->>'position', p_payload->>'email',
    p_payload->>'phone', p_payload->>'industry', p_payload->>'job_title_required',
    (p_payload->>'number_of_workers')::integer, p_payload->>'required_experience',
    nullif(p_payload->>'qualifications', ''), nullif(p_payload->>'salary', ''),
    nullif(p_payload->>'benefits', ''), nullif(p_payload->>'expected_joining_date', '')::date,
    nullif(p_payload->>'additional_requirements', ''), 'pending', 'public_web',
    pg_catalog.btrim(p_authorization_version), pg_catalog.clock_timestamp(), p_idempotency_key
  ) returning id into request_id;

  result := pg_catalog.jsonb_build_object('reference', request_id, 'status', 'received');
  insert into public.public_submission_receipts(form_key, idempotency_key, request_fingerprint, response)
  values ('employer_request', p_idempotency_key, p_request_fingerprint, result);
  return result;
end;
$$;

revoke all on function public.phase34b_submit_public_application(text, jsonb, text, uuid, text),
  public.phase34b_submit_public_contact(jsonb, text, uuid, text),
  public.phase34b_submit_public_employer_request(jsonb, text, uuid, text)
  from public, anon, authenticated;
grant execute on function public.phase34b_submit_public_application(text, jsonb, text, uuid, text),
  public.phase34b_submit_public_contact(jsonb, text, uuid, text),
  public.phase34b_submit_public_employer_request(jsonb, text, uuid, text)
  to service_role;

create or replace function public.recruitment_list_public_application_intakes(filters jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  term text := pg_catalog.left(pg_catalog.btrim(coalesce(filters->>'search', '')), 200);
  status_filter text := nullif(filters->>'status', '');
  page_text text := filters->>'page';
  page_number integer := 0;
  result jsonb;
begin
  if not public.has_staff_role(array['owner', 'administrator', 'recruiter']::text[]) then
    raise exception using errcode = '42501', message = 'Active recruitment staff authorization is required.';
  end if;
  if status_filter is not null and status_filter not in ('pending', 'reviewed', 'rejected', 'converted') then
    raise exception using errcode = '22023', message = 'Invalid intake status filter.';
  end if;
  if page_text is not null then
    if page_text !~ '^[0-9]{1,6}$' then
      raise exception using errcode = '22023', message = 'Invalid intake page filter.';
    end if;
    page_number := least(page_text::integer, 10000);
  end if;

  with matches as (
    select i.id, i.status, i.submitted_at, i.updated_at, j.title as job_title,
      j.reference as job_reference,
      i.payload->>'fullName' as full_name,
      repeat('*', greatest(length(i.payload->>'nic') - 4, 0)) || right(i.payload->>'nic', 4) as masked_nic
    from public.public_application_intakes i
    join public.jobs j on j.id = i.job_id
    where (status_filter is null or i.status = status_filter)
      and (term = '' or i.payload->>'fullName' ilike '%' || term || '%'
        or i.payload->>'nic' = upper(term) or j.reference ilike '%' || term || '%')
  ), page_rows as (
    select * from matches order by submitted_at desc, id limit 25 offset page_number * 25
  )
  select pg_catalog.jsonb_build_object(
    'count', (select count(*) from matches),
    'rows', coalesce((select pg_catalog.jsonb_agg(to_jsonb(page_rows)) from page_rows), '[]'::jsonb)
  ) into result;
  return result;
end;
$$;

create or replace function public.recruitment_get_public_application_intake(intake_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  if not public.has_staff_role(array['owner', 'administrator', 'recruiter']::text[]) then
    raise exception using errcode = '42501', message = 'Active recruitment staff authorization is required.';
  end if;
  select pg_catalog.jsonb_build_object(
    'id', i.id, 'status', i.status, 'submitted_at', i.submitted_at, 'updated_at', i.updated_at,
    'privacy_consent', i.privacy_consent, 'privacy_notice_version', i.privacy_notice_version,
    'payload', i.payload, 'job', pg_catalog.jsonb_build_object('id', j.id, 'title', j.title, 'reference', j.reference, 'slug', j.slug)
  ) into result
  from public.public_application_intakes i join public.jobs j on j.id = i.job_id
  where i.id = intake_id;
  if result is null then return null; end if;

  insert into public.audit_logs(actor_id, action, table_name, record_id, metadata)
  values ((select auth.uid()), 'public_application_intake_viewed', 'public_application_intakes', intake_id, '{}'::jsonb);
  return result;
end;
$$;

create or replace function public.recruitment_set_public_application_intake_status(
  intake_id uuid,
  expected_updated_at timestamptz,
  new_status text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  result public.public_application_intakes;
begin
  if not public.has_staff_role(array['owner', 'administrator', 'recruiter']::text[]) then
    raise exception using errcode = '42501', message = 'Active recruitment staff authorization is required.';
  end if;
  if new_status not in ('reviewed', 'rejected') then
    raise exception using errcode = '22023', message = 'Invalid intake status.';
  end if;
  update public.public_application_intakes
  set status = new_status, updated_at = pg_catalog.clock_timestamp()
  where id = intake_id and updated_at = expected_updated_at and status = 'pending'
  returning * into result;
  if not found then
    raise exception using errcode = '40001', message = 'Missing or changed intake record.';
  end if;
  insert into public.audit_logs(actor_id, action, table_name, record_id, metadata)
  values ((select auth.uid()), 'public_application_intake_status_changed',
    'public_application_intakes', intake_id, pg_catalog.jsonb_build_object('status', new_status));
  return pg_catalog.jsonb_build_object('id', result.id, 'status', result.status, 'updated_at', result.updated_at);
end;
$$;

create or replace function public.recruitment_convert_public_application_intake(
  intake_id uuid,
  expected_updated_at timestamptz,
  p_identity_confirmed boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  intake public.public_application_intakes;
  v_applicant_id uuid;
  v_application_id uuid;
  v_application_reference text;
  v_candidate_nic text;
  v_payload jsonb;
begin
  if not public.has_staff_role(array['owner', 'administrator', 'recruiter']::text[]) then
    raise exception using errcode = '42501', message = 'Active recruitment staff authorization is required.';
  end if;

  select * into intake from public.public_application_intakes i
  where i.id = intake_id for update;
  if not found then
    raise exception using errcode = '22023', message = 'Application enquiry not found.';
  end if;
  if intake.status = 'converted' then
    select a.reference into v_application_reference
    from public.job_applications a
    where a.id = intake.converted_application_id;
    return pg_catalog.jsonb_build_object(
      'intake_id', intake.id,
      'applicant_id', intake.converted_applicant_id,
      'application_id', intake.converted_application_id,
      'reference', v_application_reference,
      'status', 'converted',
      'already_converted', true
    );
  end if;
  if p_identity_confirmed is distinct from true then
    raise exception using errcode = '22023', message = 'Confirm the applicant identity before conversion.';
  end if;
  if intake.updated_at is distinct from expected_updated_at then
    raise exception using errcode = '40001', message = 'Application enquiry changed. Reload before converting.';
  end if;
  if intake.status <> 'reviewed' then
    raise exception using errcode = '22023', message = 'Review the application enquiry before conversion.';
  end if;

  v_payload := intake.payload;
  v_candidate_nic := pg_catalog.upper(pg_catalog.btrim(v_payload->>'nic'));
  if v_candidate_nic !~ '^([0-9]{9}[VX]|[0-9]{12})$' then
    raise exception using errcode = '22023', message = 'The submitted candidate identity is invalid.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_candidate_nic, 3402));
  select a.id into v_applicant_id from public.applicants a
  where pg_catalog.upper(pg_catalog.btrim(a.nic)) = v_candidate_nic
  for update;
  if not found then
    insert into public.applicants(full_name, nic, phone, email)
    values (
      v_payload->>'fullName',
      v_candidate_nic,
      v_payload->>'phone',
      nullif(v_payload->>'email', '')
    )
    returning id into v_applicant_id;
  end if;

  if exists (
    select 1 from public.job_applications a
    where a.applicant_id = v_applicant_id and a.job_id = intake.job_id
  ) then
    raise exception using errcode = '23505', message = 'This candidate already has an application for this vacancy; the enquiry was not converted.';
  end if;

  perform pg_catalog.set_config(
    'recruitment.public_intake_conversion',
    intake.id::text,
    true
  );
  insert into public.job_applications(
    job_id, applicant_id, date_of_birth, district, address, whatsapp,
    current_occupation, years_of_experience, highest_qualification,
    professional_qualifications, relevant_skills, driving_licence,
    overseas_experience, privacy_consent, status
  ) values (
    intake.job_id, v_applicant_id, (v_payload->>'dateOfBirth')::date,
    v_payload->>'district', v_payload->>'address', nullif(v_payload->>'whatsapp', ''),
    v_payload->>'currentOccupation', v_payload->>'yearsOfExperience',
    v_payload->>'highestQualification', nullif(v_payload->>'professionalQualifications', ''),
    nullif(v_payload->>'relevantSkills', ''), coalesce((v_payload->>'hasDrivingLicence')::boolean, false),
    nullif(v_payload->>'overseasExperience', ''), intake.privacy_consent, 'APPLIED'
  )
  returning id, reference into v_application_id, v_application_reference;
  perform pg_catalog.set_config('recruitment.public_intake_conversion', '', true);

  update public.public_application_intakes
  set status = 'converted',
      converted_applicant_id = v_applicant_id,
      converted_application_id = v_application_id,
      converted_at = pg_catalog.clock_timestamp(),
      updated_at = pg_catalog.clock_timestamp()
  where id = intake.id;

  insert into public.audit_logs(actor_id, action, table_name, record_id, metadata)
  values (
    (select auth.uid()),
    'public_application_intake_converted',
    'public_application_intakes',
    intake.id,
    pg_catalog.jsonb_build_object(
      'applicant_id', v_applicant_id,
      'application_id', v_application_id,
      'job_id', intake.job_id,
      'identity_confirmed', p_identity_confirmed
    )
  );

  return pg_catalog.jsonb_build_object(
    'intake_id', intake.id,
    'applicant_id', v_applicant_id,
    'application_id', v_application_id,
    'reference', v_application_reference,
    'status', 'converted',
    'already_converted', false
  );
end;
$$;

revoke all on function public.recruitment_list_public_application_intakes(jsonb),
  public.recruitment_get_public_application_intake(uuid),
  public.recruitment_set_public_application_intake_status(uuid, timestamptz, text),
  public.recruitment_convert_public_application_intake(uuid, timestamptz, boolean)
  from public, anon;
grant execute on function public.recruitment_list_public_application_intakes(jsonb),
  public.recruitment_get_public_application_intake(uuid),
  public.recruitment_set_public_application_intake_status(uuid, timestamptz, text),
  public.recruitment_convert_public_application_intake(uuid, timestamptz, boolean)
  to authenticated;
revoke all on function public.recruitment_convert_public_application_intake(uuid, timestamptz, boolean)
  from service_role;

create or replace function public.phase34b_cleanup_public_submissions(retention_days integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  cutoff timestamptz;
  removed_applications bigint;
  removed_employer_requests bigint;
  removed_contact_messages bigint;
  removed_receipts bigint;
  removed_rate_limits bigint;
begin
  if retention_days is null or retention_days < 1 or retention_days > 3650 then
    raise exception using errcode = '22023', message = 'Retention period must be between 1 and 3650 days.';
  end if;
  cutoff := pg_catalog.now() - pg_catalog.make_interval(days => retention_days);

  -- Business records require a separately approved retention/legal-hold policy.
  -- This operation only expires operational counters and retry receipts.
  removed_applications := 0;
  removed_employer_requests := 0;
  removed_contact_messages := 0;
  delete from public.public_submission_receipts where created_at < cutoff;
  get diagnostics removed_receipts = row_count;
  delete from public.public_submission_rate_limits where window_started_at < cutoff;
  get diagnostics removed_rate_limits = row_count;

  return pg_catalog.jsonb_build_object(
    'applications', removed_applications,
    'employer_requests', removed_employer_requests,
    'contact_messages', removed_contact_messages,
    'receipts', removed_receipts,
    'rate_limits', removed_rate_limits
  );
end;
$$;

revoke all on function public.phase34b_cleanup_public_submissions(integer) from public, anon, authenticated;
grant execute on function public.phase34b_cleanup_public_submissions(integer) to service_role;

commit;
