create table if not exists content_items (
  id text primary key,
  content_type text not null,
  scene text not null check (scene in ('living', 'kitchen', 'wardrobe', 'balcony', 'bedroom')),
  title text not null check (char_length(title) between 1 and 120),
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),
  tags text[] not null default '{}'::text[],
  weight integer not null default 100 check (weight between 1 and 10000),
  cooldown_days smallint not null default 1 check (cooldown_days between 0 and 30),
  relationship_min smallint not null default 0 check (relationship_min between 0 and 100),
  start_at timestamptz,
  end_at timestamptz,
  enabled boolean not null default true,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_at is null or start_at is null or end_at > start_at)
);

create index if not exists content_items_active_scene_idx
  on content_items(scene, relationship_min, start_at, end_at)
  where enabled = true;

create table if not exists content_exposures (
  id text primary key,
  user_id text not null references users(id) on delete cascade,
  content_id text not null references content_items(id) on delete cascade,
  scene text not null check (scene in ('living', 'kitchen', 'wardrobe', 'balcony', 'bedroom')),
  idempotency_key text not null,
  outcome jsonb not null default '{}'::jsonb
    check (jsonb_typeof(outcome) = 'object' and octet_length(outcome::text) <= 8192),
  shown_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (idempotency_key)
);

create index if not exists content_exposures_user_shown_idx
  on content_exposures(user_id, shown_at desc);

create index if not exists content_exposures_user_content_idx
  on content_exposures(user_id, content_id, shown_at desc);

alter table content_items enable row level security;
alter table content_exposures enable row level security;
revoke all on table content_items, content_exposures from anon, authenticated;
grant select, insert, update, delete on table content_items, content_exposures to service_role;

insert into content_items (id, content_type, scene, title, tags)
values
  ('midnight-pasta', '料理', 'kitchen', '深夜奶油意面', array['sequence']),
  ('sea-salt-stew', '料理', 'kitchen', '海盐炖汤', array['pair']),
  ('strawberry-tart', '料理', 'kitchen', '草莓挞的最后一笔', array['choice']),
  ('rainy-tea', '料理', 'kitchen', '雨声里的热茶', array['pair']),
  ('silk-swatch', '设计', 'wardrobe', '礼服的布料', array['choice']),
  ('poster-layout', '设计', 'wardrobe', '演出的海报', array['sequence']),
  ('window-vase', '设计', 'balcony', '窗边花器', array['pair']),
  ('lamp-shade', '设计', 'bedroom', '一盏新的灯', array['choice']),
  ('demo-take', '音乐', 'living', '未公开的小样', array['sequence']),
  ('piano-night', '音乐', 'living', '夜里的钢琴', array['choice']),
  ('concert-corsage', '音乐', 'wardrobe', '登台前的胸针', array['pair']),
  ('vinyl-shelf', '音乐', 'living', '唱片架的一格', array['choice']),
  ('bookshelf-order', '居家', 'living', '书架整理日', array['sequence']),
  ('blanket-fort', '居家', 'bedroom', '沙发角落', array['pair']),
  ('laundry-note', '居家', 'bedroom', '口袋里的纸条', array['choice']),
  ('balcony-herbs', '居家', 'balcony', '阳台香草', array['pair']),
  ('night-market', '出行', 'balcony', '夜市绕路', array['choice']),
  ('station-flowers', '出行', 'balcony', '车站的花束', array['pair']),
  ('museum-route', '出行', 'wardrobe', '展馆的下午', array['sequence']),
  ('morning-train', '出行', 'balcony', '清晨的列车', array['choice']),
  ('tide-lantern', '异境', 'balcony', '潮汐灯的修理', array['sequence']),
  ('royal-letter', '异境', 'bedroom', '未寄出的信', array['choice']),
  ('star-map', '异境', 'balcony', '星图旁的约定', array['pair']),
  ('winter-garden', '异境', 'balcony', '冬庭的温室', array['choice'])
on conflict (id) do nothing;
