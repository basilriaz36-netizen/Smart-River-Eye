-- Smart River Eye schema for Supabase Postgres.
-- The API uses the service connection. These policies cover direct Supabase access.
-- flood_extent_percentage is a percent of valid pixels, not a water level in meters.
-- users.is_admin is a single boolean, not a role hierarchy.

create table if not exists users (
    id bigint generated always as identity primary key,
    name text not null,
    phone text default '',
    email text default '',
    is_admin boolean not null default false,
    subscribed boolean not null default true
);

create table if not exists readings (
    id bigint generated always as identity primary key,
    timestamp timestamptz not null,
    flood_extent_percentage double precision not null,
    source_type text not null,
    source_id text not null,
    event_id text,
    created_at timestamptz not null default now(),
    preview_path text
);

create table if not exists forecasts (
    id bigint generated always as identity primary key,
    created_at timestamptz not null default now(),
    horizon_step integer not null default 1,
    flood_extent_percentage double precision not null,
    lower_bound double precision not null,
    upper_bound double precision not null,
    method text not null
);

create table if not exists alerts (
    id bigint generated always as identity primary key,
    created_at timestamptz not null default now(),
    severity text not null,
    message text not null,
    status text not null default 'open',
    channel text not null,
    delivery_status text not null,
    recipient text not null default '',
    resolved_at timestamptz
);

create table if not exists push_subscriptions (
    id bigint generated always as identity primary key,
    endpoint text not null,
    p256dh text default '',
    auth text default '',
    created_at timestamptz not null default now()
);

alter table readings enable row level security;
alter table forecasts enable row level security;
alter table alerts enable row level security;
alter table users enable row level security;
alter table push_subscriptions enable row level security;

create policy "public read readings" on readings for select using (true);
create policy "public read forecasts" on forecasts for select using (true);
create policy "public read alerts" on alerts for select using (true);

create policy "admin write alerts" on alerts for all
    using (exists (select 1 from users where is_admin and id = auth.uid()::bigint))
    with check (exists (select 1 from users where is_admin and id = auth.uid()::bigint));

create policy "admin read users" on users for select
    using (exists (select 1 from users u where u.is_admin and u.id = auth.uid()::bigint));
