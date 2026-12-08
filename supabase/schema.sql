-- CampusConnect UMECI : schema initial Supabase.
-- Exécuter une seule fois dans Supabase > SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  first_name text not null constraint profiles_first_name_check check (char_length(trim(first_name)) between 1 and 60),
  last_name text not null constraint profiles_last_name_check check (char_length(trim(last_name)) between 1 and 60),
  program text not null default '' constraint profiles_program_check check (char_length(program) <= 100),
  year text not null default '' constraint profiles_year_check check (char_length(year) <= 40),
  bio text not null default '' constraint profiles_bio_check check (char_length(bio) <= 160),
  interests text[] not null default '{}' constraint profiles_interests_check check (cardinality(interests) <= 8),
  profile_visibility text not null default 'students' check (profile_visibility in ('students','private')),
  avatar_path text,
  created_at timestamptz not null default now()
);
alter table public.profiles drop constraint if exists profiles_first_name_check;
alter table public.profiles add constraint profiles_first_name_check
  check (char_length(trim(first_name)) between 1 and 60) not valid;
alter table public.profiles drop constraint if exists profiles_last_name_check;
alter table public.profiles add constraint profiles_last_name_check
  check (char_length(trim(last_name)) between 1 and 60) not valid;
alter table public.profiles drop constraint if exists profiles_program_check;
alter table public.profiles add constraint profiles_program_check check (char_length(program) <= 100) not valid;
alter table public.profiles drop constraint if exists profiles_year_check;
alter table public.profiles add constraint profiles_year_check check (char_length(year) <= 40) not valid;
alter table public.profiles drop constraint if exists profiles_bio_check;
alter table public.profiles add constraint profiles_bio_check check (char_length(bio) <= 160) not valid;
alter table public.profiles drop constraint if exists profiles_interests_check;
alter table public.profiles add constraint profiles_interests_check check (cardinality(interests) <= 8) not valid;

create table if not exists public.student_verifications (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  matricule text not null unique check (matricule ~ '^(CM|UM)[A-Z0-9]{6,8}$'),
  created_at timestamptz not null default now()
);
create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null constraint posts_author_id_fkey references public.profiles(id) on delete cascade,
  body text not null default '' check (char_length(body) <= 500),
  tags text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.post_photos (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  storage_path text not null unique,
  file_name text not null,
  sort_order smallint not null default 0 check (sort_order between 0 and 2),
  created_at timestamptz not null default now()
);
create table if not exists public.post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  author_id uuid not null constraint post_comments_author_id_fkey references public.profiles(id) on delete cascade,
  parent_id uuid references public.post_comments(id) on delete cascade,
  body text not null check (length(trim(body)) between 1 and 240),
  created_at timestamptz not null default now()
);
create table if not exists public.post_reactions (
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null check (emoji in ('❤️','😂','👏','💡','🎉')),
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create table if not exists public.saved_posts (
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create table if not exists public.post_reports (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null check (reason in ('harassment','spam','unsafe','other')),
  details text not null default '' check (char_length(details) <= 240),
  created_at timestamptz not null default now()
);

-- Les contraintes s'appliquent aussi lorsque le schéma existe déjà.
alter table public.post_reports drop constraint if exists post_reports_reason_check;
alter table public.post_reports add constraint post_reports_reason_check
  check (reason in ('harassment','spam','unsafe','other')) not valid;
alter table public.post_reports drop constraint if exists post_reports_details_check;
alter table public.post_reports add constraint post_reports_details_check
  check (char_length(details) <= 240) not valid;

create index if not exists posts_feed_created_at_idx on public.posts (created_at desc);
create index if not exists posts_author_created_at_idx on public.posts (author_id, created_at desc);
create index if not exists post_photos_order_idx on public.post_photos (post_id, sort_order);
create index if not exists post_comments_created_at_idx on public.post_comments (post_id, created_at);
create index if not exists post_reactions_post_id_idx on public.post_reactions (post_id);

create or replace function public.handle_new_umeci_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare v_matricule text;
begin
  v_matricule := upper(regexp_replace(coalesce(new.raw_user_meta_data ->> 'matricule', ''), '\s+', '', 'g'));
  if v_matricule !~ '^(CM|UM)[A-Z0-9]{6,8}$' then
    raise exception 'INVALID_UMECI_MATRICULE';
  end if;
  insert into public.profiles (id, first_name, last_name, program, year)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'first_name', ''), 'Étudiant·e'),
    coalesce(nullif(new.raw_user_meta_data ->> 'last_name', ''), ''),
    coalesce(new.raw_user_meta_data ->> 'program', ''),
    coalesce(new.raw_user_meta_data ->> 'year', '')
  );
  insert into public.student_verifications (user_id, matricule) values (new.id, v_matricule);
  -- Le matricule est conservé dans la table privée, pas dans les métadonnées Auth.
  update auth.users
  set raw_user_meta_data = coalesce(auth.users.raw_user_meta_data, '{}'::jsonb) - 'matricule'
  where id = new.id;
  return new;
end;
$$;
revoke all on function public.handle_new_umeci_user() from public, anon, authenticated;
-- Supabase adds this event-trigger helper to new tables; keep its RPC surface private.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    execute 'revoke all on function public.rls_auto_enable() from public, anon, authenticated';
  end if;
end
$$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_umeci_user();

alter table public.profiles enable row level security;
alter table public.student_verifications enable row level security;
alter table public.posts enable row level security;
alter table public.post_photos enable row level security;
alter table public.post_comments enable row level security;
alter table public.post_reactions enable row level security;
alter table public.saved_posts enable row level security;
alter table public.post_reports enable row level security;

-- Retirer les privilèges implicites avant de redonner uniquement ceux de l'application.
revoke all on table public.profiles, public.student_verifications, public.posts,
  public.post_photos, public.post_comments, public.post_reactions,
  public.saved_posts, public.post_reports from anon, authenticated, public;

grant select on public.profiles to authenticated;
grant update (bio, interests, profile_visibility) on public.profiles to authenticated;
grant select on public.student_verifications to authenticated;
grant select, insert, delete on public.posts to authenticated;
grant update (body, updated_at) on public.posts to authenticated;
grant select, insert, delete on public.post_photos to authenticated;
grant select, insert, delete on public.post_comments to authenticated;
grant select, insert, delete on public.post_reactions to authenticated;
grant update (emoji) on public.post_reactions to authenticated;
grant select, insert, delete on public.saved_posts to authenticated;
grant select, insert on public.post_reports to authenticated;

drop policy if exists "Students read available profiles" on public.profiles;
create policy "Students read available profiles" on public.profiles
for select to authenticated using (profile_visibility = 'students' or id = (select auth.uid()));
drop policy if exists "Students update own profile" on public.profiles;
create policy "Students update own profile" on public.profiles
for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

drop policy if exists "Students read own matricule" on public.student_verifications;
create policy "Students read own matricule" on public.student_verifications
for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists "Students read campus posts" on public.posts;
create policy "Students read campus posts" on public.posts for select to authenticated using (true);
drop policy if exists "Students create own posts" on public.posts;
create policy "Students create own posts" on public.posts for insert to authenticated with check (author_id = (select auth.uid()));
drop policy if exists "Authors update own posts" on public.posts;
create policy "Authors update own posts" on public.posts for update to authenticated
using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
drop policy if exists "Authors delete own posts" on public.posts;
create policy "Authors delete own posts" on public.posts for delete to authenticated using (author_id = (select auth.uid()));

drop policy if exists "Students read post photo records" on public.post_photos;
create policy "Students read post photo records" on public.post_photos for select to authenticated using (true);
drop policy if exists "Authors attach photos to own posts" on public.post_photos;
create policy "Authors attach photos to own posts" on public.post_photos for insert to authenticated
with check (storage_path like (select auth.uid())::text || '/%' and exists (select 1 from public.posts p where p.id = post_id and p.author_id = (select auth.uid())));
drop policy if exists "Authors remove photos from own posts" on public.post_photos;
create policy "Authors remove photos from own posts" on public.post_photos for delete to authenticated
using (exists (select 1 from public.posts p where p.id = post_id and p.author_id = (select auth.uid())));

drop policy if exists "Students read comments" on public.post_comments;
create policy "Students read comments" on public.post_comments for select to authenticated using (true);
drop policy if exists "Students add own comments" on public.post_comments;
create policy "Students add own comments" on public.post_comments for insert to authenticated with check (
  author_id = (select auth.uid()) and exists (select 1 from public.posts p where p.id = post_id)
  and (post_comments.parent_id is null or exists (
    select 1 from public.post_comments parent_comment
    where parent_comment.id = post_comments.parent_id
      and parent_comment.post_id = post_comments.post_id
  ))
);
drop policy if exists "Authors delete own comments" on public.post_comments;
create policy "Authors delete own comments" on public.post_comments for delete to authenticated using (author_id = (select auth.uid()));

drop policy if exists "Students read reactions" on public.post_reactions;
create policy "Students read reactions" on public.post_reactions for select to authenticated using (true);
drop policy if exists "Students add own reaction" on public.post_reactions;
create policy "Students add own reaction" on public.post_reactions for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "Students update own reaction" on public.post_reactions;
create policy "Students update own reaction" on public.post_reactions for update to authenticated
using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "Students remove own reaction" on public.post_reactions;
create policy "Students remove own reaction" on public.post_reactions for delete to authenticated using (user_id = (select auth.uid()));

drop policy if exists "Students manage own saved posts" on public.saved_posts;
create policy "Students manage own saved posts" on public.saved_posts for all to authenticated
using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "Students create own reports" on public.post_reports;
create policy "Students create own reports" on public.post_reports for insert to authenticated with check (reporter_id = (select auth.uid()));
drop policy if exists "Students read own reports" on public.post_reports;
create policy "Students read own reports" on public.post_reports for select to authenticated using (reporter_id = (select auth.uid()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('post-photos', 'post-photos', false, 8388608, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false, file_size_limit = 8388608, allowed_mime_types = array['image/jpeg','image/png','image/webp'];
drop policy if exists "Students read post photo files" on storage.objects;
create policy "Students read post photo files" on storage.objects for select to authenticated using (bucket_id = 'post-photos');
drop policy if exists "Students upload own post photo files" on storage.objects;
create policy "Students upload own post photo files" on storage.objects for insert to authenticated
with check (bucket_id = 'post-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "Students delete own post photo files" on storage.objects;
create policy "Students delete own post photo files" on storage.objects for delete to authenticated
using (bucket_id = 'post-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
