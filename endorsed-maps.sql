-- Admin endorsed maps (Zombie Apocalypse maps made in Unbloxed Studio's Map creator).
-- Only endorsed maps pay out Bux. Players send a map from the Map creator; duke or a sub-admin endorses it on admin.html.
-- Endorsed maps show in Zombie Apocalypse under "Admin endorsed maps" for everyone to play.
-- Run once in Supabase -> SQL Editor, after subadmin-setup.sql (uses dr_is_duke / dr_is_sub).

create table if not exists public.zmap_maps (
  id          bigserial primary key,
  hash        text not null unique,          -- sha-256 of the map's content (see zmapHash in maps/custom.js)
  name        text not null default '',
  author      text not null default '',
  map         jsonb not null,
  status      text not null default 'pending',  -- pending | endorsed | rejected
  decided_by  text,
  created_at  timestamptz not null default now(),
  decided_at  timestamptz
);
alter table public.zmap_maps enable row level security;

-- anyone: send a map for endorsement (one row per map content; capped size and queue)
create or replace function public.zmap_submit(p_hash text, p_name text, p_author text, p_map jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare s text;
begin
  if p_hash !~ '^[0-9a-f]{64}$' then raise exception 'bad hash'; end if;
  if length(p_map::text) > 150000 then raise exception 'map too big'; end if;
  select status into s from zmap_maps where hash = p_hash;
  if s is not null then return s; end if;
  if (select count(*) from zmap_maps where status = 'pending') >= 300 then raise exception 'too many maps waiting, try later'; end if;
  insert into zmap_maps (hash, name, author, map) values (p_hash, left(coalesce(p_name, ''), 24), left(coalesce(p_author, ''), 24), p_map);
  return 'pending';
end $$;

-- anyone: is this map endorsed? (returns pending | endorsed | rejected | none)
create or replace function public.zmap_status(p_hash text) returns text
language sql security definer set search_path = public as $$
  select coalesce((select status from zmap_maps where hash = p_hash), 'none');
$$;

-- anyone: the list of endorsed maps (to play them)
create or replace function public.zmap_endorsed() returns jsonb
language sql security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'author', author, 'map', map) order by decided_at desc), '[]'::jsonb)
  from (select * from zmap_maps where status = 'endorsed' order by decided_at desc limit 100) m;
$$;

-- duke or sub-admin: maps waiting (and recent decisions)
create or replace function public.zmap_queue(p_user text, p_hash text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not (dr_is_duke(p_user, p_hash) or dr_is_sub(p_user, p_hash)) then raise exception 'not admin' using errcode = '28000'; end if;
  return coalesce((select jsonb_agg(to_jsonb(m) order by m.status <> 'pending', m.id desc) from (select * from zmap_maps order by (status = 'pending') desc, id desc limit 80) m), '[]'::jsonb);
end $$;

-- duke or sub-admin: endorse / reject / un-endorse
create or replace function public.zmap_decide(p_user text, p_hash text, p_id bigint, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (dr_is_duke(p_user, p_hash) or dr_is_sub(p_user, p_hash)) then raise exception 'not admin' using errcode = '28000'; end if;
  if p_status not in ('endorsed','rejected','pending') then raise exception 'bad status'; end if;
  update zmap_maps set status = p_status, decided_by = p_user, decided_at = now() where id = p_id;
end $$;

grant execute on function public.zmap_submit(text,text,text,jsonb), public.zmap_status(text), public.zmap_endorsed(),
  public.zmap_queue(text,text), public.zmap_decide(text,text,bigint,text) to anon, authenticated;
