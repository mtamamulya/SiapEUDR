-- Akun pengurus, sesi masuk, dan progres simulasi tiap akun untuk versi daring.
-- Server menjalankan berkas ini sendiri saat pertama tersambung. Aman dijalankan berulang.
--
-- Skema "siapeudr" sengaja terpisah dari "public", jadi tidak ikut terbuka di Data API Supabase.
-- RLS aktif tanpa kebijakan: peran anon dan authenticated tidak dapat membaca apa pun.
create schema if not exists siapeudr;

create table if not exists siapeudr.accounts (
  username text primary key check (username ~ '^[a-z0-9_.-]{3,32}$'),
  id text not null unique,
  name text not null check (char_length(name) between 2 and 60),
  cooperative text not null check (char_length(cooperative) between 2 and 60),
  password_hash text not null,
  created_at timestamptz not null default now()
);

-- Yang disimpan hanya sidik SHA-256 dari token, bukan tokennya.
create table if not exists siapeudr.sessions (
  digest text primary key,
  username text not null references siapeudr.accounts on delete cascade,
  until timestamptz not null
);
create index if not exists sessions_username on siapeudr.sessions (username);
create index if not exists sessions_until on siapeudr.sessions (until);

-- Satu simulasi pesanan per akun: salinan SQLite lab yang dimampatkan.
create table if not exists siapeudr.work (
  account_id text primary key references siapeudr.accounts (id) on delete cascade,
  order_id text not null,
  body bytea not null check (octet_length(body) < 1000000),
  updated_at timestamptz not null default now()
);

alter table siapeudr.accounts enable row level security;
alter table siapeudr.sessions enable row level security;
alter table siapeudr.work enable row level security;

revoke all on schema siapeudr from public;
do $$
declare peran text;
begin
  -- Peran bawaan Supabase. Di PostgreSQL biasa peran ini tidak ada.
  foreach peran in array array['anon', 'authenticated', 'service_role'] loop
    if exists (select from pg_roles where rolname = peran) then
      execute format('revoke all on all tables in schema siapeudr from %I', peran);
      execute format('revoke all on schema siapeudr from %I', peran);
    end if;
  end loop;
end $$;
