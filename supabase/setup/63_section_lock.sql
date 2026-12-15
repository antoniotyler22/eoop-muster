-- Part 63: the server keeps each person's section. A status write can never move a person; only an explicit
-- move (item flag "mv": true with its time "mt") changes the section, and an older move can't undo a newer one.
-- Phones read the section back with get_sections and put anyone who drifted back where the server says. Safe to re-run.
alter table public.board_status add column if not exists sec_t bigint not null default 0;

create or replace function public.put_status(p_board text, p_key text, p_sec text, p_items jsonb)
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
  return n;
end $$;

create or replace function public.get_sections(p_board text, p_key text)
returns table(pid text, sec text, sec_t bigint)
language plpgsql security definer set search_path = public as $$
begin
  if not public.status_read_ok(p_board, p_key) then raise exception 'link not valid'; end if;
  return query select s.pid, s.sec, s.sec_t from public.board_status s where s.board_id = p_board limit 5000;
end $$;
grant execute on function public.put_status(text,text,text,jsonb), public.get_sections(text,text) to anon;

insert into public.setup_log(part, note) values ('63_section_lock', 'server keeps each person''s section; only an explicit move changes it') on conflict (part) do nothing;
