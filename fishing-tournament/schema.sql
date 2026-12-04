-- 釣り大会ポイント集計：共有データ用テーブル（id='main' の1行のみで運用）
-- Supabase の SQL Editor で実行してください。
create table if not exists public.fishing_state (
  id text primary key default 'main',
  data jsonb not null,
  version integer not null default 1,   -- 同時編集の検知用（更新のたびに+1）
  updated_at timestamptz not null default now()
);

-- RLS を有効化（ポリシーは作らない＝anon キーからは一切読み書き不可。サーバー(service_role)経由のみ）
alter table public.fishing_state enable row level security;

-- 2026-10-30 以降に新規作成されるテーブルは自動GRANTされないため明示付与。
grant select, insert, update, delete on public.fishing_state to service_role;
