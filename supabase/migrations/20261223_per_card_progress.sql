-- Per-card progress: each card in each lecture has its own learning state.
alter table public.flashcard_progress
  add column if not exists card_index integer not null default 0;

alter table public.flashcard_progress
  add column if not exists status text not null default 'need_review';

alter table public.flashcard_progress
  drop constraint if exists flashcard_progress_pkey;

alter table public.flashcard_progress
  add constraint flashcard_progress_pkey primary key (user_id, card_id, card_index);

alter table public.flashcard_progress
  drop constraint if exists flashcard_progress_status_check;

alter table public.flashcard_progress
  add constraint flashcard_progress_status_check
  check (status in ('learned', 'need_review', 'not_learned'));

create index if not exists flashcard_progress_user_status_idx
  on public.flashcard_progress(user_id, status);

grant select, insert, update, delete on public.flashcard_progress to authenticated;
