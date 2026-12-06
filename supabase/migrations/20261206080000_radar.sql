create table public.catalog_entities (
  id text primary key check (id ~ '^[a-z0-9][a-z0-9-]+$'),
  kind text not null check (kind in ('associations','institutions','museums','trips','quarries','fairs','bibliography','communities','research','events','sites')),
  title text not null check (length(title) > 0),
  city text not null default '',
  record jsonb not null check (jsonb_typeof(record) = 'object'),
  verified date not null,
  unique (kind, title, city)
);

create table public.catalog_relations (
  from_id text references public.catalog_entities(id) on delete cascade,
  to_id text references public.catalog_entities(id) on delete cascade,
  relation text not null check (relation in ('unit_of','organized_by','related_site','published_by','held_at','related_to')),
  primary key (from_id, to_id, relation),
  check (from_id <> to_id)
);

create table public.watch_sources (
  id text primary key,
  name text not null,
  url text not null unique check (url like 'https://%'),
  category text not null,
  enabled boolean not null default true
);

create table public.catalog_history (
  id bigint generated always as identity primary key,
  entity_id text,
  entity_type text not null,
  action text not null check (action in ('INSERT','UPDATE','DELETE')),
  occurred_at timestamptz not null default now()
);

create table public.radar_members (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create table public.radar_watchers (
  user_id uuid primary key references public.radar_members(user_id) on delete cascade
);

create table public.candidate_review (
  url text primary key check (char_length(url) <= 1500 and url like 'https://%'),
  title text not null check (char_length(title) between 6 and 200),
  source_id text not null references public.watch_sources(id),
  detected_at timestamptz not null default now()
);

create table public.candidates (
  id text primary key check (id ~ '^p-[0-9]{3,}$'),
  identity_key text not null unique,
  profile jsonb not null check (
    jsonb_typeof(profile) = 'object'
    and profile ? 'identity' and profile->>'identity' in ('confirmed','historical','unresolved')
    and profile ? 'title' and length(profile->>'title') > 0
    and (profile->>'identity' = 'unresolved' or
      (profile ? 'verified' and jsonb_typeof(profile->'sources') = 'array' and jsonb_array_length(profile->'sources') >= 1))
  )
);

create table public.candidate_relations (
  person_id text references public.candidates(id) on delete cascade,
  entity_id text references public.catalog_entities(id) on delete cascade,
  relation text not null check (relation in ('affiliated_with','authored','participated','organized','studied')),
  primary key (person_id, entity_id, relation)
);

create table public.contact_records (
  owner_id uuid not null references auth.users(id) on delete cascade,
  person_id text not null references public.candidates(id) on delete cascade,
  state text not null default 'new' check (state in ('new','contacted','replied')),
  willingness text not null default 'undecided' check (willingness in ('undecided','yes','no')),
  meetings text not null default '' check (length(meetings) <= 4000),
  replies text not null default '' check (length(replies) <= 4000),
  next text not null default '' check (length(next) <= 4000),
  notes text not null default '' check (length(notes) <= 4000),
  updated_at timestamptz not null default now(),
  primary key (owner_id, person_id)
);

create table public.contact_history (
  id bigint generated always as identity primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  person_id text not null,
  action text not null check (action in ('INSERT','UPDATE','DELETE')),
  occurred_at timestamptz not null default now()
);
create index contact_history_owner_time on public.contact_history(owner_id, occurred_at desc);

create function public.radar_is_member() returns boolean language sql stable security definer
set search_path = '' as $$
  select exists (select 1 from public.radar_members where user_id = (select auth.uid()));
$$;

create function public.radar_contactable(candidate text) returns boolean language sql stable security definer
set search_path = '' as $$
  select public.radar_is_member() and exists (
    select 1 from public.candidates where id = candidate and profile->>'identity' = 'confirmed'
  );
$$;

create function public.radar_can_watch() returns boolean language sql stable security definer
set search_path = '' as $$
  select exists (select 1 from public.radar_watchers where user_id = (select auth.uid()));
$$;

create function public.radar_touch_contact() returns trigger language plpgsql
set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
create trigger contact_touch before update on public.contact_records for each row execute function public.radar_touch_contact();

create function public.radar_log_contact() returns trigger language plpgsql security definer
set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    -- Skip cascades triggered by deletion of the owner's Auth account.
    if exists (select 1 from auth.users where id = old.owner_id) then
      insert into public.contact_history(owner_id,person_id,action) values(old.owner_id,old.person_id,tg_op);
    end if;
    return old;
  end if;
  insert into public.contact_history(owner_id,person_id,action) values(new.owner_id,new.person_id,tg_op);
  return new;
end;
$$;
create trigger contact_log after insert or update or delete on public.contact_records for each row execute function public.radar_log_contact();

create function public.radar_log_catalog() returns trigger language plpgsql security definer
set search_path = '' as $$
begin
  insert into public.catalog_history(entity_id,entity_type,action)
  values (case when tg_op = 'DELETE' then old.id else new.id end, tg_table_name, tg_op);
  return null;
end;
$$;
create trigger catalog_log after insert or update or delete on public.catalog_entities for each row execute function public.radar_log_catalog();
create trigger sources_log after insert or update or delete on public.watch_sources for each row execute function public.radar_log_catalog();

alter table public.catalog_entities enable row level security;
alter table public.catalog_relations enable row level security;
alter table public.watch_sources enable row level security;
alter table public.catalog_history enable row level security;
alter table public.radar_members enable row level security;
alter table public.radar_watchers enable row level security;
alter table public.candidate_review enable row level security;
alter table public.candidates enable row level security;
alter table public.candidate_relations enable row level security;
alter table public.contact_records enable row level security;
alter table public.contact_history enable row level security;

revoke all on public.catalog_entities, public.catalog_relations, public.watch_sources, public.catalog_history,
  public.radar_members, public.radar_watchers, public.candidate_review, public.candidates, public.candidate_relations, public.contact_records, public.contact_history from public, anon, authenticated;
grant select on public.catalog_entities, public.catalog_relations, public.watch_sources, public.catalog_history to anon, authenticated;
grant select on public.candidates, public.candidate_relations, public.contact_history, public.candidate_review to authenticated;
grant insert (url,title,source_id) on public.candidate_review to authenticated;
grant select, delete on public.contact_records to authenticated;
grant insert (owner_id, person_id, state, willingness, meetings, replies, next, notes),
  update (owner_id, person_id, state, willingness, meetings, replies, next, notes) on public.contact_records to authenticated;
revoke all on function public.radar_is_member(), public.radar_contactable(text), public.radar_can_watch(), public.radar_touch_contact(), public.radar_log_contact(), public.radar_log_catalog()
  from public, anon, authenticated;
grant execute on function public.radar_is_member(), public.radar_contactable(text), public.radar_can_watch() to authenticated;

create policy catalog_read on public.catalog_entities for select to anon, authenticated using (true);
create policy catalog_relation_read on public.catalog_relations for select to anon, authenticated using (true);
create policy watch_sources_read on public.watch_sources for select to anon, authenticated using (true);
create policy catalog_history_read on public.catalog_history for select to anon, authenticated using (true);
create policy candidate_read on public.candidates for select to authenticated using ((select public.radar_is_member()));
create policy candidate_review_read on public.candidate_review for select to authenticated using ((select public.radar_is_member()));
create policy candidate_review_insert on public.candidate_review for insert to authenticated with check ((select public.radar_can_watch()));
create policy candidate_relation_read on public.candidate_relations for select to authenticated using ((select public.radar_is_member()));
create policy contacts_read on public.contact_records for select to authenticated
  using ((select public.radar_is_member()) and owner_id = (select auth.uid()));
create policy contacts_insert on public.contact_records for insert to authenticated
  with check (owner_id = (select auth.uid()) and public.radar_contactable(person_id));
create policy contacts_update on public.contact_records for update to authenticated
  using ((select public.radar_is_member()) and owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()) and public.radar_contactable(person_id));
create policy contacts_delete on public.contact_records for delete to authenticated
  using ((select public.radar_is_member()) and owner_id = (select auth.uid()));
create policy contact_history_read on public.contact_history for select to authenticated
  using ((select public.radar_is_member()) and owner_id = (select auth.uid()));
