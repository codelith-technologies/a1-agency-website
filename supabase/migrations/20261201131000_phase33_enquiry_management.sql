begin;

create index if not exists employer_requests_submitted_idx
  on public.employer_requests (submitted_at desc, id);
create index if not exists employer_requests_status_submitted_idx
  on public.employer_requests (status, submitted_at desc);
create index if not exists contact_messages_submitted_idx
  on public.contact_messages (submitted_at desc, id);
create index if not exists contact_messages_read_submitted_idx
  on public.contact_messages (read, submitted_at desc);

revoke insert, update, delete on public.employer_requests from PUBLIC, anon, authenticated;
grant select on public.employer_requests to authenticated;
grant insert (
  company_name, country, website, contact_person, position, email, phone, industry,
  job_title_required, number_of_workers, required_experience, qualifications, salary,
  benefits, expected_joining_date, additional_requirements
) on public.employer_requests to authenticated;
grant update (
  company_name, country, website, contact_person, position, email, phone, industry,
  job_title_required, number_of_workers, required_experience, qualifications, salary,
  benefits, expected_joining_date, additional_requirements, status
) on public.employer_requests to authenticated;
revoke insert, update, delete on public.contact_messages from PUBLIC, anon, authenticated;
grant select on public.contact_messages to authenticated;
grant insert (full_name, phone, email, subject, message)
  on public.contact_messages to authenticated;
grant update (read) on public.contact_messages to authenticated;

create or replace function public.phase33_guard_employer_request()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.status is distinct from 'pending' then
      raise exception using errcode = '22023', message = 'New employer requests must start pending.';
    end if;
  elsif new.id is distinct from old.id
    or new.submitted_at is distinct from old.submitted_at then
    raise exception using errcode = '22023', message = 'Employer request identity and submission time are immutable.';
  end if;
  return new;
end;
$$;

revoke all on function public.phase33_guard_employer_request() from PUBLIC, anon, authenticated;
drop trigger if exists phase33_guard_employer_request on public.employer_requests;
create trigger phase33_guard_employer_request
  before insert or update on public.employer_requests
  for each row execute function public.phase33_guard_employer_request();

create or replace function public.phase33_guard_contact_message()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.read is distinct from false then
      raise exception using errcode = '22023', message = 'New contact messages must start unread.';
    end if;
  elsif new.id is distinct from old.id
    or new.full_name is distinct from old.full_name
    or new.phone is distinct from old.phone
    or new.email is distinct from old.email
    or new.subject is distinct from old.subject
    or new.message is distinct from old.message
    or new.submitted_at is distinct from old.submitted_at then
    raise exception using errcode = '22023', message = 'Contact message content and submission time are immutable.';
  end if;
  return new;
end;
$$;

revoke all on function public.phase33_guard_contact_message() from PUBLIC, anon, authenticated;
drop trigger if exists phase33_guard_contact_message on public.contact_messages;
create trigger phase33_guard_contact_message
  before insert or update on public.contact_messages
  for each row execute function public.phase33_guard_contact_message();

create or replace function public.phase33_audit_employer_request_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status is distinct from old.status then
    if (select auth.uid()) is null
      or not public.has_staff_role(array['owner', 'administrator', 'recruiter']::text[]) then
      raise exception using errcode = '42501', message = 'Active recruitment staff authorization is required.';
    end if;
    insert into public.audit_logs(actor_id, action, table_name, record_id, metadata)
    values (
      (select auth.uid()),
      'employer_request_status_changed',
      'employer_requests',
      new.id,
      jsonb_build_object('old_status', old.status, 'new_status', new.status)
    );
  end if;
  return new;
end;
$$;

revoke all on function public.phase33_audit_employer_request_status() from PUBLIC, anon, authenticated;
drop trigger if exists phase33_audit_employer_request_status on public.employer_requests;
create trigger phase33_audit_employer_request_status
  after update of status on public.employer_requests
  for each row execute function public.phase33_audit_employer_request_status();

create or replace function public.enquiry_list_employer_requests(filters jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  search_term text := lower(left(btrim(coalesce(filters->>'search', '')), 200));
  country_filter text := left(btrim(coalesce(filters->>'country', '')), 100);
  status_filter text := nullif(filters->>'status', '');
  page_text text := filters->>'page';
  page_number integer := 0;
  result jsonb;
begin
  if not public.has_staff_role(array['owner', 'administrator', 'recruiter']::text[]) then
    raise exception using errcode = '42501', message = 'Active recruitment staff authorization is required.';
  end if;
  if status_filter is not null and status_filter not in ('pending', 'reviewed', 'in_progress', 'closed') then
    raise exception using errcode = '22023', message = 'Invalid employer request status filter.';
  end if;
  if page_text is not null then
    if page_text !~ '^[0-9]{1,6}$' then
      raise exception using errcode = '22023', message = 'Invalid page filter.';
    end if;
    page_number := least(page_text::integer, 10000);
  end if;

  with filtered as (
    select id, company_name, country, industry, job_title_required, number_of_workers,
      status, submitted_at, updated_at
    from public.employer_requests
    where (search_term = ''
      or position(search_term in lower(company_name)) > 0
      or position(search_term in lower(job_title_required)) > 0)
      and (country_filter = '' or lower(country) = lower(country_filter))
      and (status_filter is null or status = status_filter)
  )
  select jsonb_build_object(
    'count', (select count(*) from filtered),
    'rows', coalesce((
      select jsonb_agg(to_jsonb(page_rows) order by page_rows.submitted_at desc, page_rows.id)
      from (
        select * from filtered
        order by submitted_at desc, id
        limit 25 offset page_number * 25
      ) page_rows
    ), '[]'::jsonb)
  ) into result;
  return result;
end;
$$;

create or replace function public.enquiry_list_contact_messages(filters jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  search_term text := lower(left(btrim(coalesce(filters->>'search', '')), 200));
  read_filter text := nullif(filters->>'read', '');
  page_text text := filters->>'page';
  page_number integer := 0;
  result jsonb;
begin
  if not public.has_staff_role(array['owner', 'administrator', 'recruiter']::text[]) then
    raise exception using errcode = '42501', message = 'Active recruitment staff authorization is required.';
  end if;
  if read_filter is not null and read_filter not in ('read', 'unread') then
    raise exception using errcode = '22023', message = 'Invalid contact message read filter.';
  end if;
  if page_text is not null then
    if page_text !~ '^[0-9]{1,6}$' then
      raise exception using errcode = '22023', message = 'Invalid page filter.';
    end if;
    page_number := least(page_text::integer, 10000);
  end if;

  with filtered as (
    select id, full_name, phone, subject, left(message, 240) as message_preview, read, submitted_at
    from public.contact_messages
    where (search_term = ''
      or position(search_term in lower(full_name)) > 0
      or position(search_term in lower(email)) > 0
      or position(search_term in lower(subject)) > 0)
      and (read_filter is null or read = (read_filter = 'read'))
  )
  select jsonb_build_object(
    'count', (select count(*) from filtered),
    'rows', coalesce((
      select jsonb_agg(to_jsonb(page_rows) order by page_rows.submitted_at desc, page_rows.id)
      from (
        select * from filtered
        order by submitted_at desc, id
        limit 25 offset page_number * 25
      ) page_rows
    ), '[]'::jsonb)
  ) into result;
  return result;
end;
$$;

create or replace function public.enquiry_stats()
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if not public.has_staff_role(array['owner', 'administrator', 'recruiter']::text[]) then
    raise exception using errcode = '42501', message = 'Active recruitment staff authorization is required.';
  end if;
  return jsonb_build_object(
    'employer_requests', (select count(*) from public.employer_requests),
    'pending_employer_requests', (select count(*) from public.employer_requests where status = 'pending'),
    'in_progress_employer_requests', (select count(*) from public.employer_requests where status = 'in_progress'),
    'contact_messages', (select count(*) from public.contact_messages),
    'unread_contact_messages', (select count(*) from public.contact_messages where read = false)
  );
end;
$$;

revoke all on function public.enquiry_list_employer_requests(jsonb) from PUBLIC, anon, authenticated;
revoke all on function public.enquiry_list_contact_messages(jsonb) from PUBLIC, anon, authenticated;
revoke all on function public.enquiry_stats() from PUBLIC, anon, authenticated;
grant execute on function public.enquiry_list_employer_requests(jsonb) to authenticated;
grant execute on function public.enquiry_list_contact_messages(jsonb) to authenticated;
grant execute on function public.enquiry_stats() to authenticated;

commit;
