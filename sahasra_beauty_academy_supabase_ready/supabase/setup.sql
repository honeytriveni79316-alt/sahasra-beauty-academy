-- Run once in Supabase SQL Editor. Safe to run again; no existing data deleted.
create extension if not exists pgcrypto with schema extensions;
create table if not exists public.academy_records (
  kind text not null check (kind in ('products','categories','banners','courses','students','orders','settings')),
  id text not null,
  body jsonb not null check (jsonb_typeof(body)='object'),
  created_at timestamptz not null default now(),
  primary key (kind,id)
);
alter table public.academy_records enable row level security;
revoke all on public.academy_records from anon, authenticated, PUBLIC;
grant select,insert,update,delete on public.academy_records to service_role;
create unique index if not exists academy_roll_uq on public.academy_records((body->>'roll')) where kind='students';
create unique index if not exists academy_verification_uq on public.academy_records((body->>'verificationId')) where kind='students';
create unique index if not exists academy_course_name_uq on public.academy_records((body->>'name')) where kind='courses' and coalesce((body->>'archived')::boolean,false)=false;
create index if not exists academy_product_category on public.academy_records((body->>'category')) where kind='products';

create table if not exists public.academy_student_sessions (
  token_hash text primary key,
  student_id text not null,
  expires_at timestamptz not null
);
alter table public.academy_student_sessions enable row level security;
revoke all on public.academy_student_sessions from anon,authenticated,PUBLIC;
grant select,insert,update,delete on public.academy_student_sessions to service_role;
create index if not exists academy_session_expiry on public.academy_student_sessions(expires_at);

create table if not exists public.academy_request_limits (
  bucket text primary key,
  hits integer not null,
  expires_at timestamptz not null
);
create index if not exists academy_request_limit_expiry on public.academy_request_limits(expires_at);
alter table public.academy_request_limits enable row level security;
revoke all on public.academy_request_limits from anon,authenticated,PUBLIC;
grant select,insert,update,delete on public.academy_request_limits to service_role;

-- Atomic fixed-window limiter. Client roles cannot call privileged helpers.
create or replace function public.academy_allow_request(p_bucket text,p_limit integer,p_seconds integer)
returns boolean language plpgsql security definer set search_path='' as $$
declare n integer;
begin
  if random()<0.01 then delete from public.academy_request_limits where expires_at<now(); end if;
  insert into public.academy_request_limits as r(bucket,hits,expires_at)
    values(p_bucket,1,now()+make_interval(secs=>p_seconds))
  on conflict(bucket) do update
    set hits=case when r.expires_at <= now() then 1 else r.hits+1 end,
        expires_at=case when r.expires_at <= now() then excluded.expires_at else r.expires_at end
  returning hits into n;
  return n<=p_limit;
end $$;
create or replace function public.academy_hash_password(p_password text)
returns text language sql security definer set search_path='' as $$
  select extensions.crypt(p_password,extensions.gen_salt('bf',12))
$$;
create or replace function public.academy_check_password(p_password text,p_hash text)
returns boolean language sql security definer set search_path='' as $$
  select extensions.crypt(p_password,p_hash)=p_hash
$$;
create or replace function public.academy_rename_category(p_old text,p_new text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not exists(select 1 from public.academy_records where kind='categories' and id=p_old) then
    raise exception 'Category not found';
  end if;
  update public.academy_records set id=p_new,body=jsonb_build_object('name',p_new)
    where kind='categories' and id=p_old;
  update public.academy_records set body=jsonb_set(body,'{category}',to_jsonb(p_new))
    where kind='products' and body->>'category'=p_old;
end $$;
revoke all on function public.academy_allow_request(text,integer,integer), public.academy_hash_password(text), public.academy_check_password(text,text), public.academy_rename_category(text,text) from PUBLIC,anon,authenticated;
grant execute on function public.academy_allow_request(text,integer,integer), public.academy_hash_password(text), public.academy_check_password(text,text), public.academy_rename_category(text,text) to service_role;
insert into public.academy_records(kind,id,body)
select 'categories',name,jsonb_build_object('name',name)
from unnest(array['Skin Care','Hair Care','Makeup','Waxing','Nail Care','Salon Tools']) name
on conflict do nothing;
insert into public.academy_records(kind,id,body)
values('settings','store','{"brand":"Sahasra Beauty Academy","whatsapp":"918247731232"}'::jsonb)
on conflict do nothing;

-- Public product images only; certificate PDFs private. No client write policies.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('sahasra-images','sahasra-images',true,1048576,array['image/webp','image/jpeg','image/png']),
      ('sahasra-certificates','sahasra-certificates',false,12582912,array['application/pdf'])
on conflict(id) do update set public=excluded.public,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
