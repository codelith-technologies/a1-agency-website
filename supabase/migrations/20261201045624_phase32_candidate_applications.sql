-- Candidate identity is registered independently; application creation is one INSERT.
-- Existing publication guard is intentionally unchanged.
begin;
create or replace function public.job_accepts_applications(job_row public.jobs)
returns boolean language sql stable set search_path = '' as $$
  select job_row.status = 'published' and job_row.published_at is not null
    and job_row.published_at <= now() and job_row.vacancy_count > 0
    and (job_row.closing_date is null or job_row.closing_date >= (now() at time zone 'Asia/Colombo')::date);
$$;

-- Fail migration on conflicting legacy identities; never silently merge people.
create unique index applicants_normalized_nic_idx on public.applicants (upper(btrim(nic)));
create unique index applications_candidate_job_unique on public.job_applications(applicant_id, job_id);
create index application_history_order_idx on public.application_status_history(application_id, created_at desc);
create index applications_status_submitted_idx on public.job_applications(status, submitted_at desc);

revoke delete on public.applicants, public.job_applications from authenticated;
revoke insert, update, delete on public.application_status_history from authenticated;
drop policy "staff can manage application history" on public.application_status_history;
create policy "recruitment history read only" on public.application_status_history for select to authenticated
  using (public.has_staff_role(array['owner','administrator','recruiter']));

create or replace function public.recruitment_guard_candidate()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.nic := upper(btrim(new.nic));
  new.full_name := btrim(new.full_name);
  new.phone := regexp_replace(btrim(new.phone), '[ ()-]', '', 'g');
  new.email := nullif(btrim(new.email), '');
  if new.nic !~ '^(\d{9}[VX]|\d{12})$' or length(new.full_name) not between 2 and 200
    or new.phone !~ '^(0\d{9}|\+[1-9]\d{7,14})$'
    or (new.email is not null and (length(new.email) > 254 or new.email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$')) then
    raise exception using errcode = '23514', message = 'Invalid candidate fields';
  end if;
  if tg_op = 'UPDATE' then
    if new.id is distinct from old.id or new.created_at is distinct from old.created_at then
      raise exception using errcode = '23514', message = 'Immutable candidate fields';
    end if;
    new.updated_at := clock_timestamp();
  end if;
  return new;
end;
$$;
create trigger zz_recruitment_guard_candidate before insert or update on public.applicants
  for each row execute function public.recruitment_guard_candidate();

create or replace function public.recruitment_guard_application()
returns trigger language plpgsql set search_path = '' as $$
declare vacancy public.jobs;
begin
  if tg_op = 'INSERT' then
    -- Lock against simultaneous closure/expiry edits until this transaction commits.
    select * into vacancy from public.jobs where id = new.job_id for share;
    if not found or not public.job_accepts_applications(vacancy) then
      raise exception using errcode = '23514', message = 'Vacancy not eligible';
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
create trigger zz_recruitment_guard_application before insert or update on public.job_applications
  for each row execute function public.recruitment_guard_application();

-- Definer is needed ONLY to append history after browser write grants are revoked.
-- It cannot be called as an RPC and derives actor and statuses from trusted trigger state.
create or replace function public.recruitment_record_history()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.has_staff_role(array['owner','administrator','recruiter']) then
    raise exception using errcode = '42501', message = 'Recruitment staff required';
  end if;
  if tg_op = 'INSERT' or old.status is distinct from new.status then
    insert into public.application_status_history(application_id,from_status,to_status,changed_by,note)
    values(new.id,case when tg_op = 'UPDATE' then old.status else null end,new.status,auth.uid(),
      nullif(left(current_setting('recruitment.status_reason',true),4000),''));
  end if;
  return new;
end;
$$;
revoke all on function public.recruitment_record_history() from public, anon, authenticated;
create trigger recruitment_record_history after insert or update on public.job_applications
  for each row execute function public.recruitment_record_history();

create function public.recruitment_set_status(application_id uuid, expected_updated_at timestamptz, new_status text, reason text default '')
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare result public.job_applications;
begin
  if not public.has_staff_role(array['owner','administrator','recruiter']) then
    raise exception using errcode = '42501', message = 'Recruitment staff required';
  end if;
  if length(reason) > 4000 then raise exception using errcode='22023', message='Reason too long'; end if;
  perform set_config('recruitment.status_reason', coalesce(reason,''), true);
  update public.job_applications set status = new_status
    where id = application_id and updated_at = expected_updated_at returning * into result;
  if not found then raise exception using errcode = '40001', message = 'Missing or changed record'; end if;
  perform set_config('recruitment.status_reason','',true);
  return jsonb_build_object('updated_at',result.updated_at,'status',result.status);
end;
$$;

-- POST RPC keeps sensitive search terms out of request URLs. Output masks NICs.
create function public.recruitment_list(filters jsonb default '{}')
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare result jsonb; term text := left(coalesce(filters->>'search',''),200);
  page_number integer := greatest(0,least(coalesce((filters->>'page')::integer,0),100000));
begin
  if not public.has_staff_role(array['owner','administrator','recruiter']) then
    raise exception using errcode='42501', message='Recruitment staff required';
  end if;
  if coalesce((filters->>'candidates')::boolean,false) then
    with matches as (
      select a.id,a.full_name,repeat('*',greatest(length(a.nic)-4,0)) || right(a.nic,4) as masked_nic,a.created_at
      from public.applicants a where term = '' or a.full_name ilike '%' || term || '%' or upper(btrim(a.nic)) = upper(btrim(term))
    ), page_rows as (select * from matches order by created_at desc,id limit 25 offset page_number*25)
    select jsonb_build_object('rows',coalesce((select jsonb_agg(to_jsonb(p)-'created_at') from page_rows p),'[]'::jsonb),
      'count',(select count(*) from matches)) into result;
  else
    with matches as (
      select x.id,x.reference,a.full_name,repeat('*',greatest(length(a.nic)-4,0)) || right(a.nic,4) as masked_nic,
        j.title,c.name as country,x.district,x.status,x.submitted_at
      from public.job_applications x join public.applicants a on a.id=x.applicant_id
        join public.jobs j on j.id=x.job_id left join public.countries c on c.id=j.country_id
      where (term='' or a.full_name ilike '%' || term || '%' or x.reference ilike '%' || term || '%' or upper(btrim(a.nic))=upper(btrim(term)))
        and (coalesce(filters->>'status','')='' or x.status=filters->>'status')
        and (coalesce(filters->>'job','')='' or j.title ilike '%' || (filters->>'job') || '%')
        and (coalesce(filters->>'country','')='' or c.name ilike '%' || (filters->>'country') || '%')
        and (coalesce(filters->>'candidate','')='' or x.applicant_id=(filters->>'candidate')::uuid)
    ), page_rows as (select * from matches order by submitted_at desc,id limit 25 offset page_number*25)
    select jsonb_build_object('rows',coalesce((select jsonb_agg(to_jsonb(p)) from page_rows p),'[]'::jsonb),
      'count',(select count(*) from matches)) into result;
  end if;
  return result;
end;
$$;

create function public.recruitment_find_nic(candidate_nic text)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
begin
  if not public.has_staff_role(array['owner','administrator','recruiter']) then
    raise exception using errcode='42501', message='Recruitment staff required';
  end if;
  return (select to_jsonb(a) from public.applicants a where upper(btrim(a.nic))=upper(btrim(candidate_nic)));
end;
$$;

create function public.recruitment_eligible_jobs()
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
begin
  if not public.has_staff_role(array['owner','administrator','recruiter']) then
    raise exception using errcode='42501', message='Recruitment staff required';
  end if;
  return coalesce((select jsonb_agg(to_jsonb(q)) from (
    select j.id,j.title,c.name as country from public.jobs j left join public.countries c on c.id=j.country_id
    where public.job_accepts_applications(j) order by j.title limit 500) q),'[]'::jsonb);
end;
$$;
create function public.recruitment_stats()
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
begin
  if not public.has_staff_role(array['owner','administrator','recruiter']) then
    raise exception using errcode='42501', message='Recruitment staff required';
  end if;
  return (select jsonb_build_object('candidates',(select count(*) from public.applicants),'applications',count(*),
    'applied',count(*) filter(where status='APPLIED'),'shortlisted',count(*) filter(where status='SHORTLISTED'),
    'selected',count(*) filter(where status='SELECTED'),'departed',count(*) filter(where status='DEPARTED')) from public.job_applications);
end;
$$;

revoke all on function public.recruitment_set_status(uuid,timestamptz,text,text),public.recruitment_list(jsonb),
  public.recruitment_find_nic(text),public.recruitment_eligible_jobs(),public.recruitment_stats() from public,anon;
grant execute on function public.recruitment_set_status(uuid,timestamptz,text,text),public.recruitment_list(jsonb),
  public.recruitment_find_nic(text),public.recruitment_eligible_jobs(),public.recruitment_stats() to authenticated;
revoke all on function public.recruitment_guard_candidate(),public.recruitment_guard_application() from public,anon,authenticated;

-- All document operations remain unavailable until server validation/scanning/retention exists.
drop policy "staff can access recruitment documents" on storage.objects;
commit;
