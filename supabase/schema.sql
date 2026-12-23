create extension if not exists pgcrypto;
create table if not exists public.lectures(id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users(id) on delete cascade,title text not null,storage_path text not null,original_name text not null,mime_type text not null,file_size bigint not null,status text not null default 'uploaded',progress int not null default 0,error text,created_at timestamptz not null default now());
create table if not exists public.study_materials(id uuid primary key default gen_random_uuid(),lecture_id uuid not null references public.lectures(id) on delete cascade,kind text not null check(kind in ('summary','flashcards','quiz')),content jsonb not null,created_at timestamptz not null default now());
create table if not exists public.flashcard_progress(user_id uuid not null references auth.users(id) on delete cascade,card_id uuid not null references public.study_materials(id) on delete cascade,card_index int not null default 0,status text not null default 'need_review' check(status in ('learned','need_review','not_learned')),level text not null default 'new',due_at timestamptz,last_reviewed_at timestamptz,review_count int not null default 0,primary key(user_id,card_id,card_index));
create table if not exists public.quiz_attempts(id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users(id) on delete cascade,lecture_id uuid not null references public.lectures(id) on delete cascade,score numeric not null,answers jsonb not null,created_at timestamptz not null default now());
create table if not exists public.reading_progress(user_id uuid not null references auth.users(id) on delete cascade,lecture_id uuid not null references public.lectures(id) on delete cascade,percent int not null default 0,updated_at timestamptz not null default now(),primary key(user_id,lecture_id));
alter table public.lectures enable row level security;alter table public.study_materials enable row level security;alter table public.flashcard_progress enable row level security;alter table public.quiz_attempts enable row level security;alter table public.reading_progress enable row level security;
create policy "own lectures" on public.lectures for all using(auth.uid()=user_id) with check(auth.uid()=user_id);
create policy "own materials" on public.study_materials for all using(exists(select 1 from public.lectures l where l.id=lecture_id and l.user_id=auth.uid())) with check(exists(select 1 from public.lectures l where l.id=lecture_id and l.user_id=auth.uid()));
create policy "own card progress" on public.flashcard_progress for all using(auth.uid()=user_id) with check(auth.uid()=user_id);
create policy "own attempts" on public.quiz_attempts for all using(auth.uid()=user_id) with check(auth.uid()=user_id);
create policy "own reading" on public.reading_progress for all using(auth.uid()=user_id) with check(auth.uid()=user_id);

-- Table privileges for signed-in users. Row-level security policies above
-- continue to restrict every operation to the current user's own records.
grant select, insert, update, delete on public.lectures to authenticated;
grant select, insert, update, delete on public.study_materials to authenticated;
grant select, insert, update, delete on public.flashcard_progress to authenticated;
grant select, insert, update, delete on public.quiz_attempts to authenticated;
grant select, insert, update, delete on public.reading_progress to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('lectures','lectures',false,104857600,array['application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.presentationml.presentation','text/plain']) on conflict(id) do nothing;
create policy "users manage own lecture files" on storage.objects for all using(bucket_id='lectures' and (storage.foldername(name))[1]=auth.uid()::text) with check(bucket_id='lectures' and (storage.foldername(name))[1]=auth.uid()::text);

create index if not exists flashcard_progress_user_status_idx on public.flashcard_progress(user_id,status);
