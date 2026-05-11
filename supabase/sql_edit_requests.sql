-- Выполнить в Supabase SQL Editor один раз

create table if not exists public.edit_requests (
  id bigint generated always as identity primary key,
  request_type text not null check (request_type in ('inspection_update', 'profile_update')),
  target_table text not null,
  target_id text not null,
  old_data jsonb not null default '{}'::jsonb,
  new_data jsonb not null default '{}'::jsonb,
  comment text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_by uuid references public.users(id) on delete set null,
  created_by_email text,
  created_at timestamp with time zone default now(),
  reviewed_by uuid references public.users(id) on delete set null,
  reviewed_at timestamp with time zone,
  admin_comment text
);

-- Для разработки можно отключить RLS. Для production лучше настроить политики отдельно.
alter table public.edit_requests disable row level security;

-- Если у вас включен RLS на inspections/users и операции не проходят, на время разработки:
-- alter table public.inspections disable row level security;
-- alter table public.users disable row level security;
