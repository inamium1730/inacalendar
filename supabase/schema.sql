-- Discordユーザープロフィール管理テーブル（仕様書 2.1）
create table if not exists public.users (
    discord_id varchar(24) primary key,
    display_name varchar(64) not null,
    avatar_url text,
    updated_at timestamptz not null default timezone('utc', now())
);

alter table public.users enable row level security;

-- 誰でもカレンダー共有メンバーの表示名・アバターを参照可能
create policy "Allow public read access on users"
    on public.users
    for select
    using (true);

-- ログインユーザー本人のdiscord_idレコードのみ作成を許可
create policy "Allow own user insert"
    on public.users
    for insert
    with check (
        auth.uid() is not null
        and discord_id = coalesce(
            auth.jwt() -> 'user_metadata' ->> 'provider_id',
            auth.jwt() -> 'user_metadata' ->> 'sub'
        )
    );

-- ログインユーザー本人のdiscord_idレコードのみ更新を許可
create policy "Allow own user update"
    on public.users
    for update
    using (
        auth.uid() is not null
        and discord_id = coalesce(
            auth.jwt() -> 'user_metadata' ->> 'provider_id',
            auth.jwt() -> 'user_metadata' ->> 'sub'
        )
    )
    with check (
        auth.uid() is not null
        and discord_id = coalesce(
            auth.jwt() -> 'user_metadata' ->> 'provider_id',
            auth.jwt() -> 'user_metadata' ->> 'sub'
        )
    );
