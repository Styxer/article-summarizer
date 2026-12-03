create table public.summaries (
  id bigint generated always as identity primary key,
  url text not null check (url ~* '^https?://' and length(url) <= 2048),
  title text check (length(title) <= 500),
  summary text not null check (length(summary) between 1 and 8000),
  model text,
  created_at timestamptz not null default now()
);

create index summaries_created_at_idx on public.summaries (created_at desc);

alter table public.summaries enable row level security;

-- The app only talks to Supabase from server code (Next.js route handler / server component)
-- using the publishable key. RLS limits that key to reading and appending rows.
create policy "anyone can read summaries" on public.summaries
  for select to anon, authenticated using (true);

create policy "anyone can add summaries" on public.summaries
  for insert to anon, authenticated with check (true);

revoke update, delete, truncate on public.summaries from anon, authenticated;
