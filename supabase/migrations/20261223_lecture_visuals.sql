-- Add storage for AI-generated educational illustration prompts per processed chunk.
alter table public.processing_chunks
  add column if not exists visual_prompt text not null default '';
