-- Выполнить в Supabase SQL Editor один раз
-- Скрипт создаёт таблицу запросов изменений и добавляет индексы/функцию
-- для быстрой работы с реестром inspections на больших объёмах данных.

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

create index if not exists edit_requests_status_created_at_idx
  on public.edit_requests (status, created_at desc);

create index if not exists edit_requests_created_by_created_at_idx
  on public.edit_requests (created_by, created_at desc);

create index if not exists edit_requests_target_idx
  on public.edit_requests (target_table, target_id);

-- Индексы для серверной пагинации, фильтров и сортировки в таблице inspections.
-- Эти generated columns нужны, чтобы текстовые номера сортировались как числа:
-- 1, 2, 3, ..., 10, 11, а не 1, 10, 100.
alter table public.inspections
  add column if not exists excel_global_number_sort bigint
  generated always as (nullif(regexp_replace(coalesce(excel_global_number::text, ''), '[^0-9]', '', 'g'), '')::bigint) stored;

alter table public.inspections
  add column if not exists excel_category_number_sort bigint
  generated always as (nullif(regexp_replace(coalesce(excel_category_number::text, ''), '[^0-9]', '', 'g'), '')::bigint) stored;

create index if not exists inspections_excel_global_number_sort_idx
  on public.inspections (excel_global_number_sort asc);

create index if not exists inspections_excel_category_number_sort_idx
  on public.inspections (excel_category_number_sort asc);

create index if not exists inspections_district_global_number_sort_idx
  on public.inspections (district, excel_global_number_sort asc);

create index if not exists inspections_created_by_global_number_sort_idx
  on public.inspections (created_by, excel_global_number_sort asc);

create index if not exists inspections_created_at_idx
  on public.inspections (created_at desc);

create index if not exists inspections_district_created_at_idx
  on public.inspections (district, created_at desc);

create index if not exists inspections_created_by_created_at_idx
  on public.inspections (created_by, created_at desc);

create index if not exists inspections_risk_level_idx
  on public.inspections (risk_level);

create index if not exists inspections_category_key_idx
  on public.inspections (category_key);

create index if not exists inspections_category_no_idx
  on public.inspections (category_no);

-- Быстрый поиск по текстовым полям через ilike.
create extension if not exists pg_trgm;

create index if not exists inspections_subject_name_trgm_idx
  on public.inspections using gin (subject_name gin_trgm_ops);

create index if not exists inspections_bin_trgm_idx
  on public.inspections using gin (bin gin_trgm_ops);

create index if not exists inspections_object_name_trgm_idx
  on public.inspections using gin (object_name gin_trgm_ops);

create index if not exists inspections_address_trgm_idx
  on public.inspections using gin (address gin_trgm_ops);

create index if not exists inspections_inspector_trgm_idx
  on public.inspections using gin (inspector gin_trgm_ops);

create index if not exists inspections_category_name_trgm_idx
  on public.inspections using gin (category_name gin_trgm_ops);

-- Функция быстро считает следующие номера без загрузки 27 000 строк на клиент.
create or replace function public.get_next_inspection_numbers(
  p_risk_level text,
  p_category_no integer
)
returns table (
  next_global_number bigint,
  next_category_number bigint
)
language sql
stable
security definer
set search_path = public
as $$
  select
    coalesce(
      max(nullif(regexp_replace(coalesce(excel_global_number::text, ''), '\\D', '', 'g'), '')::bigint),
      0
    ) + 1 as next_global_number,
    coalesce(
      max(
        case
          when risk_level = p_risk_level and category_no = p_category_no then
            nullif(regexp_replace(coalesce(excel_category_number::text, ''), '\\D', '', 'g'), '')::bigint
          else null
        end
      ),
      0
    ) + 1 as next_category_number
  from public.inspections;
$$;

grant execute on function public.get_next_inspection_numbers(text, integer) to authenticated;

-- Если у вас включен RLS на inspections/users и операции не проходят, на время разработки:
-- alter table public.inspections disable row level security;
-- alter table public.users disable row level security;
