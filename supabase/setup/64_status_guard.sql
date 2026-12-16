-- Part 64: the server refuses status writes from app copies that can no longer update, so they can't put people back On Hand.
-- What happened: the web app used to live at antoniotyler22.github.io/eoop-muster. When the site moved to accountedforteam.com
-- (Nov 17) every phone that still opens the old address kept the copy it had that day (4.125.1) and can't fetch a newer one.
-- That copy sends its whole stale roster stamped "now" (everyone it still has as On Hand), which beat every newer status.
-- 1. put_status (what old copies call) drops writes that come from the old address, and counts them in status_blocked.
-- 2. put_status2 is what 4.163.0 and later call; it carries the app version. status_cfg.min_v can later shut out every
--    app older than a chosen version (0 = off).
-- 3. board_status_hist keeps what a status was before each overwrite for 14 days, so a bad overwrite can be put back.
-- Safe to re-run.
create table if not exists public.status_cfg (k text primary key, v bigint not null);
alter table public.status_cfg enable row level security;
insert into public.status_cfg(k, v) values ('min_v', 0) on conflict (k) do nothing;

create table if not exists public.status_blocked (
  day date not null, board_id text not null, src text not null,
  n int not null default 0, items int not null default 0, last_at timestamptz not null default now(),
  primary key (day, board_id, src));
alter table public.status_blocked enable row level security;

create table if not exists public.board_status_hist (
  id bigint generated always as identity primary key,
  board_id text not null, pid text not null, sec text, ct text, t bigint,
  replaced_at timestamptz not null default now());
create index if not exists board_status_hist_who on public.board_status_hist(board_id, pid, replaced_at desc);
create index if not exists board_status_hist_at on public.board_status_hist(replaced_at);
alter table public.board_status_hist enable row level security;

create or replace function public.board_status_keep() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.ct is distinct from new.ct then
    insert into public.board_status_hist(board_id, pid, sec, ct, t) values (old.board_id, old.pid, old.sec, old.ct, old.t);
  end if;
  return new;
end $$;
drop trigger if exists board_status_keep on public.board_status;
create trigger board_status_keep before update on public.board_status
  for each row execute function public.board_status_keep();

-- where a request came from: 'old-web' = the retired github.io address (those copies are frozen on an old version)
create or replace function public.status_src() returns text
language plpgsql stable set search_path = public as $$
declare h json; o text;
begin
  begin h := nullif(current_setting('request.headers', true), '')::json; exception when others then return ''; end;
  if h is null then return ''; end if;
  o := lower(coalesce(h->>'origin', '') || ' ' || coalesce(h->>'referer', ''));
  if o like '%antoniotyler22.github.io%' then return 'old-web'; end if;
  return '';
end $$;

create or replace function public.status_write_ok(p_board text, p_key text, p_sec text) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  return exists (select 1 from public.boards b where b.id = p_board
      and b.read_key_hash = encode(sha256(convert_to(p_key,'UTF8')),'hex'))
    or public.sec_ok(p_board, p_sec, p_key);
end $$;

create or replace function public.status_block_note(p_board text, p_src text, p_items jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.status_blocked(day, board_id, src, n, items)
    values ((now() at time zone 'utc')::date, p_board, p_src, 1,
      case when jsonb_typeof(p_items) = 'array' then jsonb_array_length(p_items) else 0 end)
  on conflict (day, board_id, src) do update
    set n = public.status_blocked.n + 1, items = public.status_blocked.items + excluded.items, last_at = now();
end $$;

-- the write itself (unchanged from part 63)
create or replace function public.put_status_core(p_board text, p_key text, p_sec text, p_items jsonb)
returns int language plpgsql security definer set search_path = public as $$
declare owner boolean; x jsonb; n int := 0; s text; mv boolean; mt bigint;
begin
  owner := exists (select 1 from public.boards b where b.id = p_board
    and b.read_key_hash = encode(sha256(convert_to(p_key,'UTF8')),'hex'));
  if not owner and not public.sec_ok(p_board, p_sec, p_key) then raise exception 'link not valid'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 400 then raise exception 'bad items'; end if;
  update public.boards b set used_at = now() where b.id = p_board;
  for x in select * from jsonb_array_elements(p_items) loop
    s := x->>'s';
    if s is null or s !~ '^[A-Z0-9]{1,6}$' or (x->>'p') !~ '^[0-9a-f]{16}$' then continue; end if;
    if not owner and s <> p_sec then continue; end if;
    mv := coalesce((x->>'mv')::boolean, false);
    mt := case when mv then coalesce((x->>'mt')::bigint, (x->>'t')::bigint) else 0 end;
    insert into public.board_status(board_id, pid, sec, ct, t, sec_t)
      values (p_board, x->>'p', s, x->>'c', (x->>'t')::bigint, mt)
    on conflict (board_id, pid) do update
      set ct = case when excluded.t >= public.board_status.t then excluded.ct else public.board_status.ct end,
          t = greatest(excluded.t, public.board_status.t),
          sec = case when mv and mt >= public.board_status.sec_t then excluded.sec else public.board_status.sec end,
          sec_t = case when mv and mt >= public.board_status.sec_t then mt else public.board_status.sec_t end,
          seq = nextval('public.board_status_seq')
      where excluded.t >= public.board_status.t or (mv and mt >= public.board_status.sec_t);
    n := n + 1;
  end loop;
  if random() < 0.02 then delete from public.board_status_hist where replaced_at < now() - interval '14 days'; end if;
  return n;
end $$;

-- what old app copies call: nothing from the retired address is written; with min_v set, nothing from any old copy is
create or replace function public.put_status(p_board text, p_key text, p_sec text, p_items jsonb)
returns int language plpgsql security definer set search_path = public as $$
declare src text := public.status_src(); minv bigint;
begin
  select v into minv from public.status_cfg where k = 'min_v';
  if src = 'old-web' or coalesce(minv, 0) > 0 then
    if not public.status_write_ok(p_board, p_key, p_sec) then raise exception 'link not valid'; end if;
    perform public.status_block_note(p_board, case when src = '' then 'old-app' else src end, p_items);
    return 0;
  end if;
  return public.put_status_core(p_board, p_key, p_sec, p_items);
end $$;

-- what 4.163.0 and later call. p_v = the app version as a number (4.163.0 -> 4163000)
create or replace function public.put_status2(p_board text, p_key text, p_sec text, p_items jsonb, p_v bigint)
returns int language plpgsql security definer set search_path = public as $$
declare minv bigint;
begin
  select v into minv from public.status_cfg where k = 'min_v';
  if coalesce(p_v, 0) < greatest(coalesce(minv, 0), 4163000) then
    if not public.status_write_ok(p_board, p_key, p_sec) then raise exception 'link not valid'; end if;
    perform public.status_block_note(p_board, 'old-app', p_items);
    return 0;
  end if;
  return public.put_status_core(p_board, p_key, p_sec, p_items);
end $$;

revoke execute on function public.put_status_core(text,text,text,jsonb), public.status_block_note(text,text,jsonb),
  public.status_write_ok(text,text,text), public.board_status_keep() from public, anon, authenticated;
revoke all on public.status_cfg, public.status_blocked, public.board_status_hist from anon, authenticated;
grant execute on function public.put_status(text,text,text,jsonb), public.put_status2(text,text,text,jsonb,bigint),
  public.status_src() to anon, authenticated;

insert into public.setup_log(part, note) values ('64_status_guard', 'status writes from the retired web address are dropped; put_status2 carries the app version; 14-day status history') on conflict (part) do nothing;
