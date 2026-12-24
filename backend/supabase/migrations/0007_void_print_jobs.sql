-- Group 3 (Items 4-5): Support VOID print jobs on post-print item removal/reduction

alter table public.print_jobs
  add column if not exists job_type text not null default 'kot'
  check (job_type in ('kot', 'void'));
