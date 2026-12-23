-- Per-card progress: each card in each lecture has its own learning state.
alter table public.flashcard_progress
  add column if not exists card_index integer not null default 0;

alter table public.flashcard_progress
  add column if not exists status text not null default 'need_review';

alter table public.flashcard_progress
  drop constraint if exists flashcard_progress_pkey;

-- Preserve the approximate legacy review count by marking the same number
-- of leading cards as needing review, where the old row tracked a deck count.
insert into public.flashcard_progress
  (user_id, card_id, card_index, status, level, due_at, last_reviewed_at, review_count)
select
  p.user_id, p.card_id, generated.card_index, 'need_review',
  p.level, p.due_at, p.last_reviewed_at, p.review_count
from public.flashcard_progress p
join public.study_materials m on m.id = p.card_id and m.kind = 'flashcards'
cross join lateral generate_series(
  1,
  least(
    p.review_count - 1,
    jsonb_array_length(case when jsonb_typeof(m.content->'cards') = 'array' then m.content->'cards' else '[]'::jsonb end) - 1
  )
) as generated(card_index)
where p.card_index = 0 and p.review_count > 1;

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
