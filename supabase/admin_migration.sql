-- AUREMIST PERFUMERY - Production Admin & Store Synchronization Migration
-- Safe, idempotent migration: preserves all existing products, variants, delivery zones, coupons, and orders.
-- Run this once in Supabase Dashboard -> SQL Editor (do not drop or truncate existing tables).

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. Helper for updated_at timestamps
-- ---------------------------------------------------------------------------
create or replace function public.auremist_set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Extend existing public.orders table for admin review & shipment tracking
--    (orders.id is uuid per supabase/schema.sql)
-- ---------------------------------------------------------------------------
alter table public.orders
  add column if not exists payment_review_note text,
  add column if not exists internal_payment_note text,
  add column if not exists courier_name text,
  add column if not exists tracking_code text,
  add column if not exists dispatched_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();

drop trigger if exists trg_orders_updated_at on public.orders;
create trigger trg_orders_updated_at
  before update on public.orders
  for each row
  execute function public.auremist_set_updated_at();

create index if not exists idx_orders_order_status on public.orders (order_status);
create index if not exists idx_orders_payment_status on public.orders (payment_status);

-- ---------------------------------------------------------------------------
-- 3. Extend existing public.products & ensure safe variant uniqueness
--    (supports text or uuid products.id; backfills only null fields)
-- ---------------------------------------------------------------------------
alter table public.products
  add column if not exists image_url text,
  add column if not exists top_notes text,
  add column if not exists heart_notes text,
  add column if not exists base_notes text,
  add column if not exists updated_at timestamptz not null default now();

drop trigger if exists trg_products_updated_at on public.products;
create trigger trg_products_updated_at
  before update on public.products
  for each row
  execute function public.auremist_set_updated_at();

-- Backfill Vercel-bundled image URLs and pyramid notes on existing seeded rows only when NULL.
-- Uses coalesce(nullif(slug, ''), id::text) so matching works safely for both text and uuid IDs.
update public.products
set
  image_url = coalesce(image_url, case coalesce(nullif(slug, ''), id::text)
    when 'velvet-oud' then '/src/assets/images/auremist_velvet_oud_1795529090791.jpg'
    when 'ivory-neroli' then '/src/assets/images/perfume_ivory_neroli_clean_1795445716407.jpg'
    when 'nocturne-fig' then '/src/assets/images/auremist_nocturne_fig_1795529092019.jpg'
    when 'saffron-dor' then '/src/assets/images/auremist_saffron_dor_1795529092088.jpg'
    when 'cedar-noir' then '/src/assets/images/auremist_cedar_noir_1795529971722.jpg'
    when 'rose-velours' then '/src/assets/images/auremist_rose_velours_1795529973024.jpg'
    when 'amalfi-citrus' then '/src/assets/images/auremist_amalfi_citrus_1795529973186.jpg'
    when 'royal-agar' then '/src/assets/images/auremist_royal_agar_1795529973932.jpg'
    when 'amber-silk' then '/src/assets/images/auremist_amber_silk_1795529974407.jpg'
    else image_url
  end),
  top_notes = coalesce(top_notes, case coalesce(nullif(slug, ''), id::text)
    when 'velvet-oud' then 'Pink Peppercorn, Black Currant'
    when 'ivory-neroli' then 'Calabrian Bergamot, Bitter Orange'
    when 'nocturne-fig' then 'Crushed Fig Leaf, Black Plum'
    when 'saffron-dor' then 'Red Saffron, Golden Bergamot'
    when 'cedar-noir' then 'Crushed Black Pepper, Juniper Berry'
    when 'rose-velours' then 'Lychee Mist, Dewy Pear'
    when 'amalfi-citrus' then 'Amalfi Lemon Zest, Blood Mandarin'
    when 'royal-agar' then 'Nutmeg, Elemi Resin'
    when 'amber-silk' then 'Spiced Mandarin, Pink Pepper'
    else top_notes
  end),
  heart_notes = coalesce(heart_notes, case coalesce(nullif(slug, ''), id::text)
    when 'velvet-oud' then 'Damask Rose, Smoked Incense'
    when 'ivory-neroli' then 'White Tea, Moroccan Neroli'
    when 'nocturne-fig' then 'Florentine Iris, Violet Petal'
    when 'saffron-dor' then 'Honeyed Jasmine, Cardamom'
    when 'cedar-noir' then 'Atlas Cedarwood, Clary Sage'
    when 'rose-velours' then 'Centifolia Rose, White Peony'
    when 'amalfi-citrus' then 'Petitgrain, Coastal Rosemary'
    when 'royal-agar' then 'Somali Frankincense, Dark Leather'
    when 'amber-silk' then 'Spanish Labdanum, Heliotrope'
    else heart_notes
  end),
  base_notes = coalesce(base_notes, case coalesce(nullif(slug, ''), id::text)
    when 'velvet-oud' then 'Aged Agarwood, Warm Amber'
    when 'ivory-neroli' then 'Atlas Cedarwood, Ambrette Seed'
    when 'nocturne-fig' then 'Mysore Sandalwood, Tonka Bean'
    when 'saffron-dor' then 'Cashmere Musk, Smoked Vanilla'
    when 'cedar-noir' then 'Roasted Vetiver, Dry Oakmoss'
    when 'rose-velours' then 'Satin Musk, Blond Woods'
    when 'amalfi-citrus' then 'Salted Driftwood, White Musk'
    when 'royal-agar' then 'Reserve Agarwood, Patchouli Leaf'
    when 'amber-silk' then 'Siam Benzoin, Madagascar Vanilla'
    else base_notes
  end)
where
  (image_url is null or top_notes is null or heart_notes is null or base_notes is null)
  and coalesce(nullif(slug, ''), id::text) in (
    'velvet-oud',
    'ivory-neroli',
    'nocturne-fig',
    'saffron-dor',
    'cedar-noir',
    'rose-velours',
    'amalfi-citrus',
    'royal-agar',
    'amber-silk'
  );

-- Ensure (product_id, bottle_size) unique index exists for safe variant upserts when no duplicates exist
do $$
begin
  if not exists (
    select 1
    from pg_indexes
    where schemaname = 'public'
      and tablename = 'product_variants'
      and indexdef ilike 'create unique index%'
      and indexdef ilike '%(product_id, bottle_size)%'
  ) and not exists (
    select 1
    from public.product_variants
    group by product_id, bottle_size
    having count(*) > 1
  ) then
    execute 'create unique index idx_product_variants_product_size on public.product_variants (product_id, bottle_size)';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 4. Admin Users Table (linked to Supabase Auth users)
-- ---------------------------------------------------------------------------
create table if not exists public.admin_users (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users(id) on delete cascade,
  email text not null unique,
  display_name text not null default 'Boutique Administrator',
  role text not null default 'admin' check (role in ('super_admin', 'admin', 'manager')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_admin_users_updated_at on public.admin_users;
create trigger trg_admin_users_updated_at
  before update on public.admin_users
  for each row
  execute function public.auremist_set_updated_at();

create or replace function public.is_active_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.admin_users au
    where au.is_active = true
      and (
        au.user_id = auth.uid()
        or (
          au.user_id is null
          and lower(au.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
        )
      )
  );
$$;

-- ---------------------------------------------------------------------------
-- 5. Categories Table & Seed
-- ---------------------------------------------------------------------------
create table if not exists public.categories (
  id text primary key,
  name text not null unique,
  slug text not null unique,
  description text not null default '',
  is_active boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_categories_updated_at on public.categories;
create trigger trg_categories_updated_at
  before update on public.categories
  for each row
  execute function public.auremist_set_updated_at();

insert into public.categories (id, name, slug, description, is_active, display_order)
values
  ('cat-men', 'Men', 'men', 'Structured cedar, smoked agarwood, leather, and dry vetiver signatures crafted for men.', true, 1),
  ('cat-women', 'Women', 'women', 'Centifolia rose, Florentine iris, sunlit neroli, and golden amber compositions for women.', true, 2),
  ('cat-unisex', 'Unisex', 'unisex', 'Shared extrait creations balancing saffron threads, coastal citrus, and smoked oud.', true, 3),
  ('cat-woody-oud', 'Woody & Oud', 'woody-oud', 'Resinous agarwood, dry Atlas cedar, and smoky vetiver compositions.', true, 4),
  ('cat-floral', 'Floral', 'floral', 'Centifolia rose, violet leaf, Florentine iris, and translucent peony blends.', true, 5),
  ('cat-amber-spice', 'Amber & Spice', 'amber-spice', 'Crimson saffron threads, Siam benzoin tears, and Madagascar vanilla warmth.', true, 6),
  ('cat-fresh-botanicals', 'Fresh Botanicals', 'fresh-botanicals', 'Cold-pressed Amalfi citrus, white tea leaves, and sun-lit neroli blossoms.', true, 7)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- 6. Coupons Table (compatible with pre-existing uuid/text IDs & type/discount_type)
-- ---------------------------------------------------------------------------
create table if not exists public.coupons (
  id text primary key,
  code text not null unique,
  description text not null default '',
  type text not null default 'percentage' check (type in ('percentage', 'fixed')),
  value integer not null check (value > 0),
  min_order_pkr integer not null default 0 check (min_order_pkr >= 0),
  usage_count integer not null default 0 check (usage_count >= 0),
  usage_limit integer check (usage_limit is null or usage_limit >= 1),
  expires_at date,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.coupons
  add column if not exists description text not null default '',
  add column if not exists min_order_pkr integer not null default 0,
  add column if not exists usage_count integer not null default 0,
  add column if not exists usage_limit integer,
  add column if not exists expires_at date,
  add column if not exists is_active boolean not null default true,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

create index if not exists idx_coupons_code on public.coupons (code);

drop trigger if exists trg_coupons_updated_at on public.coupons;
create trigger trg_coupons_updated_at
  before update on public.coupons
  for each row
  execute function public.auremist_set_updated_at();

do $$
declare
  v_id_type text;
  v_has_type boolean;
  v_has_discount_type boolean;
  v_has_value boolean;
  v_has_discount_value boolean;
  v_has_label boolean;
  v_cols text[];
  v_vals_welcome text[];
  v_vals_auremist text[];
begin
  select data_type into v_id_type
  from information_schema.columns
  where table_schema = 'public' and table_name = 'coupons' and column_name = 'id';

  select exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'coupons' and column_name = 'type'
  ) into v_has_type;

  select exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'coupons' and column_name = 'discount_type'
  ) into v_has_discount_type;

  -- Only add `type` if the table has neither `type` nor `discount_type`
  if not v_has_type and not v_has_discount_type then
    alter table public.coupons add column type text not null default 'percentage';
    v_has_type := true;
  end if;

  select exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'coupons' and column_name = 'value'
  ) into v_has_value;

  select exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'coupons' and column_name = 'discount_value'
  ) into v_has_discount_value;

  if not v_has_value and not v_has_discount_value then
    alter table public.coupons add column value integer not null default 10;
    v_has_value := true;
  end if;

  select exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'coupons' and column_name = 'label'
  ) into v_has_label;

  v_cols := array['code', 'description', 'min_order_pkr', 'usage_count', 'usage_limit', 'expires_at', 'is_active'];
  v_vals_welcome := array[
    quote_literal('WELCOME10'),
    quote_literal('10% welcome privilege on eligible signature fragrances.'),
    '3000',
    '0',
    '100',
    quote_literal('2026-12-31'),
    'true'
  ];
  v_vals_auremist := array[
    quote_literal('AUREMIST200'),
    quote_literal('Flat Rs. 200 boutique privilege across all bottle sizes.'),
    '2500',
    '0',
    '50',
    quote_literal('2026-12-31'),
    'true'
  ];

  if v_id_type = 'uuid' then
    v_cols := array_prepend('id', v_cols);
    v_vals_welcome := array_prepend('gen_random_uuid()', v_vals_welcome);
    v_vals_auremist := array_prepend('gen_random_uuid()', v_vals_auremist);
  else
    v_cols := array_prepend('id', v_cols);
    v_vals_welcome := array_prepend(quote_literal('coup-welcome10'), v_vals_welcome);
    v_vals_auremist := array_prepend(quote_literal('coup-auremist200'), v_vals_auremist);
  end if;

  if v_has_type then
    v_cols := array_append(v_cols, 'type');
    v_vals_welcome := array_append(v_vals_welcome, quote_literal('percentage'));
    v_vals_auremist := array_append(v_vals_auremist, quote_literal('fixed'));
  end if;

  if v_has_discount_type then
    v_cols := array_append(v_cols, 'discount_type');
    v_vals_welcome := array_append(v_vals_welcome, quote_literal('percentage'));
    v_vals_auremist := array_append(v_vals_auremist, quote_literal('fixed'));
  end if;

  if v_has_value then
    v_cols := array_append(v_cols, 'value');
    v_vals_welcome := array_append(v_vals_welcome, '10');
    v_vals_auremist := array_append(v_vals_auremist, '200');
  end if;

  if v_has_discount_value then
    v_cols := array_append(v_cols, 'discount_value');
    v_vals_welcome := array_append(v_vals_welcome, '10');
    v_vals_auremist := array_append(v_vals_auremist, '200');
  end if;

  if v_has_label then
    v_cols := array_append(v_cols, 'label');
    v_vals_welcome := array_append(v_vals_welcome, quote_literal('10% Welcome Privilege'));
    v_vals_auremist := array_append(v_vals_auremist, quote_literal('Flat Rs. 200 Boutique Privilege'));
  end if;

  if not exists (select 1 from public.coupons where upper(code) = 'WELCOME10') then
    execute format(
      'insert into public.coupons (%s) values (%s)',
      array_to_string(v_cols, ', '),
      array_to_string(v_vals_welcome, ', ')
    );
  end if;

  if not exists (select 1 from public.coupons where upper(code) = 'AUREMIST200') then
    execute format(
      'insert into public.coupons (%s) values (%s)',
      array_to_string(v_cols, ', '),
      array_to_string(v_vals_auremist, ', ')
    );
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 7. Store Settings Table & Public Storefront View
-- ---------------------------------------------------------------------------
create table if not exists public.store_settings (
  id text primary key default 'default',
  store_name text not null default 'AUREMIST PERFUMERY',
  tagline text not null default 'Find the notes that feel like you.',
  support_email text not null default 'concierge@auremist.pk',
  support_phone text not null default '+92 321 577 2078',
  atelier_address text not null default 'Gulberg III, Lahore, Pakistan',
  currency_label text not null default 'PKR (Rs.)',
  wallet_recipient_number text not null default '+92 321 577 2078',
  wallet_instructions text not null default 'Transfer the exact Grand Total via Easypaisa or JazzCash before placing your order, then upload your payment confirmation screenshot.',
  cod_enabled boolean not null default true,
  easypaisa_enabled boolean not null default true,
  jazzcash_enabled boolean not null default true,
  low_stock_threshold integer not null default 5 check (low_stock_threshold >= 1 and low_stock_threshold <= 100),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_store_settings_updated_at on public.store_settings;
create trigger trg_store_settings_updated_at
  before update on public.store_settings
  for each row
  execute function public.auremist_set_updated_at();

insert into public.store_settings (
  id,
  store_name,
  tagline,
  support_email,
  support_phone,
  atelier_address,
  currency_label,
  wallet_recipient_number,
  wallet_instructions,
  cod_enabled,
  easypaisa_enabled,
  jazzcash_enabled,
  low_stock_threshold
)
values (
  'default',
  'AUREMIST PERFUMERY',
  'Find the notes that feel like you.',
  'concierge@auremist.pk',
  '+92 321 577 2078',
  'Gulberg III, Lahore, Pakistan',
  'PKR (Rs.)',
  '+92 321 577 2078',
  'Transfer the exact Grand Total via Easypaisa or JazzCash before placing your order, then upload your payment confirmation screenshot.',
  true,
  true,
  true,
  5
)
on conflict (id) do nothing;

create or replace view public.public_store_config as
select
  id,
  store_name,
  tagline,
  support_email,
  support_phone,
  atelier_address,
  currency_label,
  wallet_recipient_number,
  wallet_instructions,
  cod_enabled,
  easypaisa_enabled,
  jazzcash_enabled
from public.store_settings
where id = 'default';

-- ---------------------------------------------------------------------------
-- 8. Admin Notifications & Activity Logs
-- ---------------------------------------------------------------------------
create table if not exists public.admin_notifications (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  message text not null,
  category text not null check (category in ('payment', 'order', 'inventory', 'shipment', 'cancelled')),
  unread boolean not null default true,
  target_section text not null default 'orders',
  related_order_id uuid references public.orders(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_admin_notifications_created_at
  on public.admin_notifications (created_at desc);

create table if not exists public.admin_activity_logs (
  id uuid primary key default gen_random_uuid(),
  admin_email text,
  title text not null,
  detail text not null,
  order_number text,
  kind text not null default 'system' check (kind in ('order', 'payment', 'fulfillment', 'inventory', 'system')),
  created_at timestamptz not null default now()
);

create index if not exists idx_admin_activity_logs_created_at
  on public.admin_activity_logs (created_at desc);

-- ---------------------------------------------------------------------------
-- 9. Strict Row Level Security & Least-Privilege Grants
--    Preserves existing guest checkout INSERT policies on orders, order_items,
--    and storage.objects (`payment-proofs`).
-- ---------------------------------------------------------------------------
alter table public.admin_users enable row level security;
alter table public.categories enable row level security;
alter table public.coupons enable row level security;
alter table public.store_settings enable row level security;
alter table public.admin_notifications enable row level security;
alter table public.admin_activity_logs enable row level security;
alter table public.products enable row level security;
alter table public.product_variants enable row level security;
alter table public.delivery_zones enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;

-- Revoke broad table permissions on admin & internal tables
revoke all on public.admin_users from anon, authenticated;
revoke all on public.coupons from anon, authenticated;
revoke all on public.store_settings from anon, authenticated;
revoke all on public.admin_notifications from anon, authenticated;
revoke all on public.admin_activity_logs from anon, authenticated;

-- Admin-only authenticated grants (gated further by RLS below)
grant select on public.admin_users to authenticated;
grant select, insert, update, delete on public.coupons to authenticated;
grant select, update on public.store_settings to authenticated;
grant select, insert, update, delete on public.admin_notifications to authenticated;
grant select, insert on public.admin_activity_logs to authenticated;

-- Orders & order_items: preserve guest checkout INSERT while keeping reads/updates admin-only
revoke all on public.orders from anon, authenticated;
revoke all on public.order_items from anon, authenticated;
grant insert on public.orders to anon, authenticated;
grant insert on public.order_items to anon, authenticated;
grant select, update on public.orders to authenticated;
grant select on public.order_items to authenticated;

-- Catalog, delivery zones, categories, and public store config view
revoke all on public.products from anon, authenticated;
revoke all on public.product_variants from anon, authenticated;
revoke all on public.delivery_zones from anon, authenticated;
revoke all on public.categories from anon, authenticated;
revoke all on public.public_store_config from anon, authenticated;

grant select on public.products to anon, authenticated;
grant select on public.product_variants to anon, authenticated;
grant select on public.delivery_zones to anon, authenticated;
grant select on public.categories to anon, authenticated;
grant select on public.public_store_config to anon, authenticated;

grant insert, update, delete on public.products to authenticated;
grant insert, update, delete on public.product_variants to authenticated;
grant insert, update, delete on public.delivery_zones to authenticated;
grant insert, update, delete on public.categories to authenticated;

-- Ensure customer guest checkout INSERT policies exist if not already created
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'orders'
      and policyname = 'Allow guest checkout order insert'
  ) then
    create policy "Allow guest checkout order insert"
      on public.orders
      for insert
      to anon, authenticated
      with check (
        payment_method in ('cod', 'easypaisa', 'jazzcash')
        and (
          (
            payment_method = 'cod'
            and payment_status = 'due_on_delivery'
            and order_status = 'order_received'
          )
          or (
            payment_method in ('easypaisa', 'jazzcash')
            and payment_status = 'awaiting_verification'
            and order_status = 'pending_verification'
          )
        )
        and item_subtotal_pkr > 0
        and delivery_fee_pkr >= 0
        and total_amount = item_subtotal_pkr - discount_amount_pkr + delivery_fee_pkr
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'order_items'
      and policyname = 'Allow guest checkout order items insert'
  ) then
    create policy "Allow guest checkout order items insert"
      on public.order_items
      for insert
      to anon, authenticated
      with check (
        quantity > 0
        and unit_price_pkr >= 0
        and line_total_pkr = unit_price_pkr * quantity
      );
  end if;
end $$;

drop policy if exists "Public read active products" on public.products;
create policy "Public read active products"
  on public.products
  for select
  to anon, authenticated
  using (is_active = true or public.is_active_admin());

drop policy if exists "Admin manage products" on public.products;
create policy "Admin manage products"
  on public.products
  for all
  to authenticated
  using (public.is_active_admin())
  with check (public.is_active_admin());

drop policy if exists "Public read active variants" on public.product_variants;
create policy "Public read active variants"
  on public.product_variants
  for select
  to anon, authenticated
  using (is_active = true or public.is_active_admin());

drop policy if exists "Admin manage variants" on public.product_variants;
create policy "Admin manage variants"
  on public.product_variants
  for all
  to authenticated
  using (public.is_active_admin())
  with check (public.is_active_admin());

drop policy if exists "Public read active delivery zones" on public.delivery_zones;
create policy "Public read active delivery zones"
  on public.delivery_zones
  for select
  to anon, authenticated
  using (is_active = true or public.is_active_admin());

drop policy if exists "Admin manage delivery zones" on public.delivery_zones;
create policy "Admin manage delivery zones"
  on public.delivery_zones
  for all
  to authenticated
  using (public.is_active_admin())
  with check (public.is_active_admin());

drop policy if exists "Public read active categories" on public.categories;
create policy "Public read active categories"
  on public.categories
  for select
  to anon, authenticated
  using (is_active = true or public.is_active_admin());

drop policy if exists "Admin manage categories" on public.categories;
create policy "Admin manage categories"
  on public.categories
  for all
  to authenticated
  using (public.is_active_admin())
  with check (public.is_active_admin());

drop policy if exists "Admin manage own profile" on public.admin_users;
create policy "Admin manage own profile"
  on public.admin_users
  for select
  to authenticated
  using (
    user_id = auth.uid()
    or lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );

drop policy if exists "Admin manage coupons" on public.coupons;
create policy "Admin manage coupons"
  on public.coupons
  for all
  to authenticated
  using (public.is_active_admin())
  with check (public.is_active_admin());

drop policy if exists "Admin manage store settings" on public.store_settings;
create policy "Admin manage store settings"
  on public.store_settings
  for all
  to authenticated
  using (public.is_active_admin())
  with check (public.is_active_admin());

drop policy if exists "Admin manage notifications" on public.admin_notifications;
create policy "Admin manage notifications"
  on public.admin_notifications
  for all
  to authenticated
  using (public.is_active_admin())
  with check (public.is_active_admin());

drop policy if exists "Admin read insert activity" on public.admin_activity_logs;
create policy "Admin read insert activity"
  on public.admin_activity_logs
  for all
  to authenticated
  using (public.is_active_admin())
  with check (public.is_active_admin());

drop policy if exists "Admin read update orders" on public.orders;
drop policy if exists "Admin read orders" on public.orders;
create policy "Admin read orders"
  on public.orders
  for select
  to authenticated
  using (public.is_active_admin());

drop policy if exists "Admin update orders" on public.orders;
create policy "Admin update orders"
  on public.orders
  for update
  to authenticated
  using (public.is_active_admin())
  with check (public.is_active_admin());

drop policy if exists "Admin read order items" on public.order_items;
create policy "Admin read order items"
  on public.order_items
  for select
  to authenticated
  using (public.is_active_admin());

-- Ensure service_role and authenticated admins can read private payment proof objects
-- without touching existing guest upload policy ("Allow guest payment proof upload").
drop policy if exists "Admin read payment proofs" on storage.objects;
create policy "Admin read payment proofs"
  on storage.objects
  for select
  to authenticated
  using (bucket_id = 'payment-proofs' and public.is_active_admin());
