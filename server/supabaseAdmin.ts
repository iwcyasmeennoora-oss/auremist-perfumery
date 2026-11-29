import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import crypto from 'node:crypto';
import {
  getAdminEnvDiagnostics,
  getServerSupabaseEnv,
  getServiceRoleSupabaseClient,
  type ServerCatalogProductRow,
  type ServerCatalogVariantRow,
  type ServerCategoryRow,
  type ServerDeliveryZoneRow,
} from './supabaseServer.ts';

export const ADMIN_SESSION_COOKIE_NAME = 'auremist_admin_token';
const ADMIN_SESSION_MAX_AGE_SECONDS = 8 * 60 * 60; // 8 hours

export interface AuthenticatedAdminInfo {
  id: string;
  userId: string;
  email: string;
  displayName: string;
  role: string;
  signedInAt: string;
}

export interface AdminDispatchResult {
  statusCode: number;
  payload: Record<string, unknown>;
  cookies?: string[];
}

export interface AdminDispatchParams {
  method: string;
  subPath: string;
  headers: Record<string, string | string[] | undefined>;
  body: unknown;
  isHttps: boolean;
}

interface AdminUserRow {
  id: string;
  user_id: string | null;
  email: string;
  display_name: string | null;
  role: string | null;
  is_active: boolean | null;
}

const PRODUCT_FALLBACK_IMAGES: Record<string, string> = {
  'velvet-oud':
    'https://images.unsplash.com/photo-1615634260167-c8cdede054de?auto=format&fit=crop&w=900&q=85',
  'amber-silk':
    'https://images.unsplash.com/photo-1594035910387-fea47794261f?auto=format&fit=crop&w=900&q=85',
  'rose-velours':
    'https://images.unsplash.com/photo-1592945403244-b3fbafd7f539?auto=format&fit=crop&w=900&q=85',
  'nocturne-fig':
    'https://images.unsplash.com/photo-1587017539504-67cfbddac569?auto=format&fit=crop&w=900&q=85',
  'cedar-noir':
    'https://images.unsplash.com/photo-1541643600914-78b084683601?auto=format&fit=crop&w=900&q=85',
  'ivory-neroli':
    'https://images.unsplash.com/photo-1588405748880-12d1d2a59f75?auto=format&fit=crop&w=900&q=85',
  'saffron-dor':
    'https://images.unsplash.com/photo-1595425970377-c9703cf48b6d?auto=format&fit=crop&w=900&q=85',
  'amalfi-citrus':
    'https://images.unsplash.com/photo-1619994403073-2cec844b8e63?auto=format&fit=crop&w=900&q=85',
  'white-tea-mist':
    'https://images.unsplash.com/photo-1563170351-be82bc888aa4?auto=format&fit=crop&w=900&q=85',
  'royal-agar':
    'https://images.unsplash.com/photo-1547887538-e3a2f32cb1cc?auto=format&fit=crop&w=900&q=85',
};

const DEFAULT_FALLBACK_IMAGE =
  'https://images.unsplash.com/photo-1594035910387-fea47794261f?auto=format&fit=crop&w=900&q=85';

function readHeader(
  headers: Record<string, string | string[] | undefined>,
  name: string,
): string {
  const lower = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === lower) {
      if (Array.isArray(v)) return v[0] ?? '';
      return typeof v === 'string' ? v : '';
    }
  }
  return '';
}

export function parseCookies(cookieHeader: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(rawVal);
    } catch {
      result[key] = rawVal;
    }
  }
  return result;
}

export function buildSessionCookie(token: string, isHttps: boolean): string {
  const parts = [
    `${ADMIN_SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/api',
    'HttpOnly',
    `Max-Age=${ADMIN_SESSION_MAX_AGE_SECONDS}`,
  ];
  if (isHttps) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  return parts.join('; ');
}

export function clearSessionCookie(isHttps: boolean): string {
  const parts = [
    `${ADMIN_SESSION_COOKIE_NAME}=`,
    'Path=/api',
    'HttpOnly',
    'Max-Age=0',
  ];
  if (isHttps) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  return parts.join('; ');
}

export function verifyAdminCsrf(
  headers: Record<string, string | string[] | undefined>,
): boolean {
  const xRequestedWith = readHeader(headers, 'x-requested-with').toLowerCase();
  if (xRequestedWith === 'fetch' || xRequestedWith === 'xmlhttprequest') {
    return true;
  }

  const host = (
    readHeader(headers, 'x-forwarded-host') || readHeader(headers, 'host')
  )
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (!host) return false;

  const origin = readHeader(headers, 'origin');
  const referer = readHeader(headers, 'referer');
  const candidate = origin || referer;
  if (!candidate) return false;

  try {
    const parsed = new URL(candidate);
    return parsed.host.toLowerCase() === host;
  } catch {
    return false;
  }
}

function getBearerOrCookieToken(
  headers: Record<string, string | string[] | undefined>,
): string | null {
  const cookies = parseCookies(readHeader(headers, 'cookie'));
  const cookieToken = cookies[ADMIN_SESSION_COOKIE_NAME];
  if (cookieToken && cookieToken.trim().length > 10) {
    return cookieToken.trim();
  }
  const auth = readHeader(headers, 'authorization');
  if (/^Bearer\s+/i.test(auth)) {
    const bearer = auth.replace(/^Bearer\s+/i, '').trim();
    if (bearer.length > 10) return bearer;
  }
  return null;
}

function slugifyText(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function mapDbPaymentStatusToAdmin(raw: unknown): string {
  const val = String(raw ?? 'awaiting_verification').toLowerCase();
  if (val === 'due_on_delivery' || val === 'pay_on_delivery') {
    return 'pay_on_delivery';
  }
  if (
    val === 'awaiting_verification' ||
    val === 'verified' ||
    val === 'rejected' ||
    val === 'reupload_requested'
  ) {
    return val;
  }
  return 'awaiting_verification';
}

function mapAdminPaymentStatusToDb(raw: string): string {
  if (raw === 'pay_on_delivery' || raw === 'due_on_delivery') {
    return 'due_on_delivery';
  }
  return raw;
}

const VALID_ADMIN_ORDER_STATUSES = new Set([
  'pending',
  'confirmed',
  'order_received',
  'pending_verification',
  'processing',
  'packed',
  'shipped',
  'out_for_delivery',
  'delivered',
  'cancelled',
]);

const VALID_ADMIN_PAYMENT_STATUSES = new Set([
  'pay_on_delivery',
  'due_on_delivery',
  'awaiting_verification',
  'verified',
  'rejected',
  'reupload_requested',
]);

function mapOrderRowToAdmin(
  row: Record<string, unknown>,
  orderItemsByOrderId: Map<string, Array<Record<string, unknown>>>,
) {
  const id = String(row.id ?? '');
  const joinedItems = orderItemsByOrderId.get(id);
  const rawJsonItems = Array.isArray(row.items)
    ? (row.items as Array<Record<string, unknown>>)
    : [];
  const sourceItems =
    joinedItems && joinedItems.length > 0 ? joinedItems : rawJsonItems;

  const items = sourceItems.map((it) => {
    const qty = Math.max(1, Number(it.quantity ?? 1));
    const unitPrice = Math.max(0, Number(it.unit_price_pkr ?? 0));
    const lineTotal = Math.max(0, Number(it.line_total_pkr ?? unitPrice * qty));
    const rawSize = String(it.bottle_size ?? '100ml');
    const size =
      rawSize === '30ml' || rawSize === '50ml' || rawSize === '100ml'
        ? rawSize
        : '100ml';
    return {
      productId: String(it.product_id ?? ''),
      productName: String(it.product_name ?? 'Signature Fragrance'),
      size,
      sku: String(it.sku ?? 'AUR-SKU'),
      quantity: qty,
      unitPrice,
      lineTotal,
    };
  });

  if (items.length === 0 && typeof row.product === 'string' && row.product.trim()) {
    const subtotalFallback = Math.max(
      0,
      Number(row.item_subtotal_pkr ?? row.total_amount ?? 0),
    );
    items.push({
      productId: '',
      productName: row.product.trim(),
      size: '100ml',
      sku: 'AUR-ITEM',
      quantity: 1,
      unitPrice: subtotalFallback,
      lineTotal: subtotalFallback,
    });
  }

  const itemSubtotal = Number(
    row.item_subtotal_pkr ??
      items.reduce((acc, i) => acc + i.lineTotal, 0),
  );
  const discountAmount = Math.max(0, Number(row.discount_amount_pkr ?? 0));
  const deliveryFee = Math.max(0, Number(row.delivery_fee_pkr ?? 0));
  const grandTotal = Math.max(0, Number(row.total_amount ?? 0));
  const methodRaw = String(row.payment_method ?? 'cod').toLowerCase();
  const paymentMethod =
    methodRaw === 'easypaisa' || methodRaw === 'jazzcash' ? methodRaw : 'cod';

  const orderStatusRaw = String(row.order_status ?? 'order_received').toLowerCase();
  const orderStatus = VALID_ADMIN_ORDER_STATUSES.has(orderStatusRaw)
    ? orderStatusRaw
    : 'order_received';

  return {
    id,
    orderNumber: String(row.order_number ?? id.slice(0, 8).toUpperCase()),
    createdAt: String(row.date ?? row.created_at ?? new Date().toISOString()),
    customer: {
      fullName: String(row.name ?? 'Guest Customer'),
      mobile: String(row.mobile ?? ''),
      email: String(row.email ?? ''),
      streetAddress: String(row.street_address ?? row.address ?? ''),
      area: String(row.area ?? ''),
      city: String(row.city ?? ''),
      province: String(row.province ?? ''),
      country: String(row.country ?? 'Pakistan'),
      postalCode: String(row.postal_code ?? ''),
      deliveryInstructions:
        typeof row.delivery_instructions === 'string' &&
        row.delivery_instructions.trim()
          ? row.delivery_instructions.trim()
          : undefined,
    },
    items,
    itemSubtotal,
    couponCode:
      typeof row.coupon_code === 'string' && row.coupon_code.trim()
        ? row.coupon_code.trim()
        : null,
    discountAmount,
    deliveryZone: String(row.delivery_zone_name ?? 'Standard Delivery'),
    deliveryFee,
    grandTotal,
    paymentMethod,
    paymentStatus: mapDbPaymentStatusToAdmin(row.payment_status),
    orderStatus,
    transactionRefId:
      typeof row.transaction_ref_id === 'string' && row.transaction_ref_id.trim()
        ? row.transaction_ref_id.trim()
        : undefined,
    hasPrivateProof: Boolean(row.has_payment_proof && row.payment_proof_path),
    proofFileName:
      typeof row.payment_proof_file_name === 'string' &&
      row.payment_proof_file_name.trim()
        ? row.payment_proof_file_name.trim()
        : undefined,
    paymentProofPath:
      typeof row.payment_proof_path === 'string' &&
      row.payment_proof_path.trim()
        ? row.payment_proof_path.trim()
        : undefined,
    paymentReviewNote:
      typeof row.payment_review_note === 'string' &&
      row.payment_review_note.trim()
        ? row.payment_review_note.trim()
        : undefined,
    internalPaymentNote:
      typeof row.internal_payment_note === 'string' &&
      row.internal_payment_note.trim()
        ? row.internal_payment_note.trim()
        : undefined,
    courierName:
      typeof row.courier_name === 'string' && row.courier_name.trim()
        ? row.courier_name.trim()
        : undefined,
    trackingCode:
      typeof row.tracking_code === 'string' && row.tracking_code.trim()
        ? row.tracking_code.trim()
        : undefined,
    dispatchedAt:
      typeof row.dispatched_at === 'string' && row.dispatched_at.trim()
        ? row.dispatched_at.trim()
        : undefined,
    isDemoRecord: false,
  };
}

function mapProductRowToAdmin(
  row: ServerCatalogProductRow,
  variants: ServerCatalogVariantRow[],
) {
  const sizeOrder: Record<string, number> = { '30ml': 1, '50ml': 2, '100ml': 3 };
  const sortedVariants = variants
    .slice()
    .sort((a, b) => (sizeOrder[a.bottle_size] ?? 9) - (sizeOrder[b.bottle_size] ?? 9))
    .map((v) => ({
      size: v.bottle_size,
      price: Math.round(Number(v.price_pkr)),
      originalPrice:
        v.original_price_pkr !== null && v.original_price_pkr !== undefined
          ? Math.round(Number(v.original_price_pkr))
          : undefined,
      sku: v.sku,
      stockCount: Math.max(0, Number(v.stock_count ?? 0)),
    }));

  const image =
    (typeof row.image_url === 'string' && row.image_url.trim()) ||
    PRODUCT_FALLBACK_IMAGES[row.id] ||
    PRODUCT_FALLBACK_IMAGES[row.slug] ||
    DEFAULT_FALLBACK_IMAGE;

  return {
    id: row.id,
    name: row.name,
    subtitle: row.subtitle,
    category: row.category,
    audienceCategory:
      row.audience_category === 'Men' ||
      row.audience_category === 'Women' ||
      row.audience_category === 'Unisex'
        ? row.audience_category
        : 'Unisex',
    fragranceFamily: row.fragrance_family,
    concentration: row.concentration,
    image,
    inStock: Boolean(row.in_stock),
    status: row.is_active ? 'active' : 'draft',
    topNotes: row.top_notes || 'Bergamot, Saffron, Cardamom',
    heartNotes: row.heart_notes || 'Damask Rose, Cedarwood, Jasmine',
    baseNotes: row.base_notes || 'Aged Oud, Ambergris, Sandalwood',
    variants: sortedVariants,
  };
}

function mapCategoryRowToAdmin(row: ServerCategoryRow) {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description ?? '',
    isActive: row.is_active !== false,
    displayOrder: Number(row.display_order ?? 0),
  };
}

function mapCouponRowToAdmin(row: Record<string, unknown>) {
  const rawType = String(row.type ?? row.discount_type ?? 'percentage').toLowerCase();
  const type = rawType === 'fixed' ? 'fixed' : 'percentage';
  return {
    id: String(row.id ?? ''),
    code: String(row.code ?? '').toUpperCase(),
    description: String(row.description ?? ''),
    type,
    value: Math.max(0, Math.round(Number(row.value ?? 0))),
    minOrderPkr: Math.max(0, Math.round(Number(row.min_order_pkr ?? 0))),
    usageCount: Math.max(0, Math.round(Number(row.usage_count ?? 0))),
    usageLimit:
      row.usage_limit !== null && row.usage_limit !== undefined
        ? Math.max(1, Math.round(Number(row.usage_limit)))
        : null,
    expiresAt:
      typeof row.expires_at === 'string' && row.expires_at
        ? row.expires_at.slice(0, 10)
        : '2026-12-31',
    isActive: row.is_active !== false,
  };
}

function mapZoneRowToAdmin(row: ServerDeliveryZoneRow) {
  return {
    id: row.id,
    name: row.name,
    region: row.region,
    feePkr: Math.round(Number(row.fee_pkr ?? 0)),
    estimatedWindow: row.estimated_window || '2-4 business days',
    active: row.is_active !== false,
  };
}

function mapNotificationRowToAdmin(row: Record<string, unknown>) {
  const rawCat = String(row.category ?? 'order').toLowerCase();
  const category =
    rawCat === 'payment' ||
    rawCat === 'order' ||
    rawCat === 'inventory' ||
    rawCat === 'shipment' ||
    rawCat === 'cancelled'
      ? rawCat
      : 'order';
  return {
    id: String(row.id ?? ''),
    timestamp: String(row.created_at ?? new Date().toISOString()),
    title: String(row.title ?? 'Store Alert'),
    message: String(row.message ?? ''),
    category,
    unread: Boolean(row.unread ?? true),
    targetSection: String(row.target_section ?? 'orders'),
    relatedOrderId:
      typeof row.related_order_id === 'string' && row.related_order_id
        ? row.related_order_id
        : undefined,
  };
}

function mapActivityRowToAdmin(row: Record<string, unknown>) {
  const rawKind = String(row.kind ?? 'system').toLowerCase();
  const kind =
    rawKind === 'order' ||
    rawKind === 'payment' ||
    rawKind === 'fulfillment' ||
    rawKind === 'inventory' ||
    rawKind === 'system'
      ? rawKind
      : 'system';
  return {
    id: String(row.id ?? ''),
    timestamp: String(row.created_at ?? new Date().toISOString()),
    title: String(row.title ?? 'Activity'),
    detail: String(row.detail ?? ''),
    orderNumber:
      typeof row.order_number === 'string' && row.order_number
        ? row.order_number
        : undefined,
    kind,
  };
}

async function logAdminActivity(
  serviceClient: SupabaseClient,
  entry: {
    adminEmail?: string | null;
    title: string;
    detail: string;
    orderNumber?: string | null;
    kind: 'order' | 'payment' | 'fulfillment' | 'inventory' | 'system';
  },
) {
  await serviceClient.from('admin_activity_logs').insert({
    admin_email: entry.adminEmail ?? null,
    title: entry.title,
    detail: entry.detail,
    order_number: entry.orderNumber ?? null,
    kind: entry.kind,
  });
}

async function authenticateAdmin(
  headers: Record<string, string | string[] | undefined>,
): Promise<
  | { ok: true; admin: AuthenticatedAdminInfo; serviceClient: SupabaseClient }
  | {
      ok: false;
      statusCode: number;
      configured: boolean;
      missingEnv: string[];
      message: string;
    }
> {
  const diag = getAdminEnvDiagnostics();
  const serviceClient = getServiceRoleSupabaseClient();

  if (!diag.configured || !serviceClient) {
    return {
      ok: false,
      statusCode: 503,
      configured: false,
      missingEnv: diag.missingEnv,
      message: diag.message,
    };
  }

  const token = getBearerOrCookieToken(headers);
  if (!token) {
    return {
      ok: false,
      statusCode: 401,
      configured: true,
      missingEnv: [],
      message: 'Admin sign-in is required.',
    };
  }

  const { data: userData, error: userErr } = await serviceClient.auth.getUser(token);
  if (userErr || !userData?.user) {
    return {
      ok: false,
      statusCode: 401,
      configured: true,
      missingEnv: [],
      message: 'Your admin session has expired. Please sign in again.',
    };
  }

  const authUser = userData.user;
  const email = (authUser.email ?? '').trim().toLowerCase();

  let adminRow: AdminUserRow | null = null;

  const byUid = await serviceClient
    .from('admin_users')
    .select('id, user_id, email, display_name, role, is_active')
    .eq('user_id', authUser.id)
    .maybeSingle();

  if (byUid.error) {
    const missingTable = /could not find the table|relation .* does not exist/i.test(
      byUid.error.message,
    );
    return {
      ok: false,
      statusCode: 503,
      configured: true,
      missingEnv: [],
      message: missingTable
        ? 'The admin_users table has not been created yet. Run supabase/admin_migration.sql in your Supabase SQL Editor.'
        : byUid.error.message,
    };
  }

  if (byUid.data) {
    adminRow = byUid.data as AdminUserRow;
  } else if (email) {
    const byEmail = await serviceClient
      .from('admin_users')
      .select('id, user_id, email, display_name, role, is_active')
      .ilike('email', email)
      .maybeSingle();
    if (!byEmail.error && byEmail.data) {
      adminRow = byEmail.data as AdminUserRow;
    }
  }

  if (!adminRow || adminRow.is_active === false) {
    return {
      ok: false,
      statusCode: 403,
      configured: true,
      missingEnv: [],
      message:
        'This account is not authorized as an active administrator in public.admin_users.',
    };
  }

  if (!adminRow.user_id) {
    await serviceClient
      .from('admin_users')
      .update({ user_id: authUser.id })
      .eq('id', adminRow.id);
  }

  return {
    ok: true,
    serviceClient,
    admin: {
      id: adminRow.id,
      userId: authUser.id,
      email: adminRow.email || email,
      displayName: adminRow.display_name || 'Atelier Administrator',
      role: adminRow.role || 'admin',
      signedInAt: authUser.last_sign_in_at || new Date().toISOString(),
    },
  };
}

async function handleLogin(
  body: Record<string, unknown>,
  isHttps: boolean,
): Promise<AdminDispatchResult> {
  const diag = getAdminEnvDiagnostics();
  const serviceClient = getServiceRoleSupabaseClient();
  const { url, key, serviceRoleKey } = getServerSupabaseEnv();

  if (!diag.configured || !serviceClient || !url) {
    return {
      statusCode: 503,
      payload: {
        ok: false,
        configured: false,
        missingEnv: diag.missingEnv,
        message: diag.message,
      },
    };
  }

  const email =
    typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || !password) {
    return {
      statusCode: 400,
      payload: {
        ok: false,
        configured: true,
        message: 'Please enter a valid administrator email address and password.',
      },
    };
  }

  const authApiKey = key || serviceRoleKey;
  if (!authApiKey) {
    return {
      statusCode: 503,
      payload: {
        ok: false,
        configured: false,
        missingEnv: ['SUPABASE_SERVICE_ROLE_KEY'],
        message: 'Missing Supabase credentials for authentication.',
      },
    };
  }

  const ephemeralAuthClient = createClient(url, authApiKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  const { data: authData, error: authErr } =
    await ephemeralAuthClient.auth.signInWithPassword({
      email,
      password,
    });

  if (authErr || !authData?.session?.access_token || !authData.user) {
    return {
      statusCode: 401,
      payload: {
        ok: false,
        configured: true,
        message: 'Invalid administrator email or password.',
      },
    };
  }

  const user = authData.user;

  let adminRow: AdminUserRow | null = null;
  const byUid = await serviceClient
    .from('admin_users')
    .select('id, user_id, email, display_name, role, is_active')
    .eq('user_id', user.id)
    .maybeSingle();

  if (byUid.error) {
    const missingTable = /could not find the table|relation .* does not exist/i.test(
      byUid.error.message,
    );
    return {
      statusCode: 503,
      payload: {
        ok: false,
        configured: true,
        message: missingTable
          ? 'The admin_users table has not been created yet. Run supabase/admin_migration.sql in your Supabase SQL Editor.'
          : byUid.error.message,
      },
    };
  }

  if (byUid.data) {
    adminRow = byUid.data as AdminUserRow;
  } else {
    const byEmail = await serviceClient
      .from('admin_users')
      .select('id, user_id, email, display_name, role, is_active')
      .ilike('email', email)
      .maybeSingle();
    if (!byEmail.error && byEmail.data) {
      adminRow = byEmail.data as AdminUserRow;
    }
  }

  if (!adminRow || adminRow.is_active === false) {
    return {
      statusCode: 403,
      payload: {
        ok: false,
        configured: true,
        message:
          'This Supabase Auth user does not have active admin privileges in public.admin_users.',
      },
    };
  }

  if (!adminRow.user_id) {
    await serviceClient
      .from('admin_users')
      .update({ user_id: user.id })
      .eq('id', adminRow.id);
  }

  const admin: AuthenticatedAdminInfo = {
    id: adminRow.id,
    userId: user.id,
    email: adminRow.email || email,
    displayName: adminRow.display_name || 'Atelier Administrator',
    role: adminRow.role || 'admin',
    signedInAt: new Date().toISOString(),
  };

  await logAdminActivity(serviceClient, {
    adminEmail: admin.email,
    title: 'Administrator signed in',
    detail: `${admin.displayName} (${admin.email}) started a secure dashboard session.`,
    kind: 'system',
  });

  return {
    statusCode: 200,
    cookies: [buildSessionCookie(authData.session.access_token, isHttps)],
    payload: {
      ok: true,
      configured: true,
      admin,
    },
  };
}

async function handleBootstrap(
  serviceClient: SupabaseClient,
): Promise<AdminDispatchResult> {
  const [
    ordersRes,
    productsRes,
    variantsRes,
    categoriesRes,
    couponsRes,
    zonesRes,
    settingsRes,
    notificationsRes,
    activityRes,
  ] = await Promise.all([
    serviceClient
      .from('orders')
      .select('*')
      .order('date', { ascending: false })
      .limit(500),
    serviceClient
      .from('products')
      .select('*')
      .order('featured_rank', { ascending: true }),
    serviceClient.from('product_variants').select('*'),
    serviceClient
      .from('categories')
      .select('*')
      .order('display_order', { ascending: true }),
    serviceClient
      .from('coupons')
      .select('*')
      .order('created_at', { ascending: false }),
    serviceClient
      .from('delivery_zones')
      .select('*')
      .order('sort_order', { ascending: true }),
    serviceClient
      .from('store_settings')
      .select('*')
      .eq('id', 'default')
      .maybeSingle(),
    serviceClient
      .from('admin_notifications')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100),
    serviceClient
      .from('admin_activity_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(60),
  ]);

  if (ordersRes.error) {
    return {
      statusCode: 502,
      payload: { ok: false, message: ordersRes.error.message },
    };
  }
  if (productsRes.error) {
    return {
      statusCode: 502,
      payload: { ok: false, message: productsRes.error.message },
    };
  }
  if (variantsRes.error) {
    return {
      statusCode: 502,
      payload: { ok: false, message: variantsRes.error.message },
    };
  }

  const orderRows = (ordersRes.data ?? []) as Array<Record<string, unknown>>;
  const orderIds = orderRows
    .map((o) => String(o.id ?? ''))
    .filter(Boolean);

  const orderItemsByOrderId = new Map<string, Array<Record<string, unknown>>>();
  if (orderIds.length > 0) {
    const itemsRes = await serviceClient
      .from('order_items')
      .select('*')
      .in('order_id', orderIds);
    if (!itemsRes.error && Array.isArray(itemsRes.data)) {
      for (const row of itemsRes.data as Array<Record<string, unknown>>) {
        const oid = String(row.order_id ?? '');
        if (!oid) continue;
        const list = orderItemsByOrderId.get(oid) ?? [];
        list.push(row);
        orderItemsByOrderId.set(oid, list);
      }
    }
  }

  const orders = orderRows.map((row) =>
    mapOrderRowToAdmin(row, orderItemsByOrderId),
  );

  const variantsByProduct = new Map<string, ServerCatalogVariantRow[]>();
  for (const v of (variantsRes.data ?? []) as ServerCatalogVariantRow[]) {
    const list = variantsByProduct.get(v.product_id) ?? [];
    list.push(v);
    variantsByProduct.set(v.product_id, list);
  }

  const products = ((productsRes.data ?? []) as ServerCatalogProductRow[]).map(
    (p) => mapProductRowToAdmin(p, variantsByProduct.get(p.id) ?? []),
  );

  const categories =
    !categoriesRes.error && Array.isArray(categoriesRes.data)
      ? (categoriesRes.data as ServerCategoryRow[]).map(mapCategoryRowToAdmin)
      : [];

  const coupons =
    !couponsRes.error && Array.isArray(couponsRes.data)
      ? (couponsRes.data as Array<Record<string, unknown>>).map(
          mapCouponRowToAdmin,
        )
      : [];

  const deliveryZones =
    !zonesRes.error && Array.isArray(zonesRes.data)
      ? (zonesRes.data as ServerDeliveryZoneRow[]).map(mapZoneRowToAdmin)
      : [];

  const rawSettings = (!settingsRes.error && settingsRes.data
    ? (settingsRes.data as Record<string, unknown>)
    : {}) as Record<string, unknown>;

  const settings = {
    storeName: String(rawSettings.store_name ?? 'AUREMIST PERFUMERY'),
    tagline: String(rawSettings.tagline ?? 'Find the notes that feel like you.'),
    supportEmail: String(rawSettings.support_email ?? ''),
    supportPhone: String(rawSettings.support_phone ?? ''),
    atelierAddress: String(rawSettings.atelier_address ?? ''),
    currencyLabel: String(rawSettings.currency_label ?? 'PKR (Rs.)'),
    walletRecipientNumber: String(
      rawSettings.wallet_recipient_number ?? '+92 321 577 2078',
    ),
    walletInstructions: String(rawSettings.wallet_instructions ?? ''),
    codEnabled: rawSettings.cod_enabled !== false,
    easypaisaEnabled: rawSettings.easypaisa_enabled !== false,
    jazzcashEnabled: rawSettings.jazzcash_enabled !== false,
    lowStockThreshold: Math.max(
      1,
      Math.round(Number(rawSettings.low_stock_threshold ?? 5)),
    ),
    deliveryZones,
  };

  const notifications =
    !notificationsRes.error && Array.isArray(notificationsRes.data)
      ? (notificationsRes.data as Array<Record<string, unknown>>).map(
          mapNotificationRowToAdmin,
        )
      : [];

  const activity =
    !activityRes.error && Array.isArray(activityRes.data)
      ? (activityRes.data as Array<Record<string, unknown>>).map(
          mapActivityRowToAdmin,
        )
      : [];

  return {
    statusCode: 200,
    payload: {
      ok: true,
      orders,
      products,
      categories,
      coupons,
      settings,
      notifications,
      activity,
    },
  };
}

export async function dispatchAdminApiRequest(
  params: AdminDispatchParams,
): Promise<AdminDispatchResult> {
  const method = params.method.toUpperCase();
  const normalizedPath = `/${params.subPath.replace(/^\/+|\/+$/g, '')}`;
  const body =
    params.body && typeof params.body === 'object'
      ? (params.body as Record<string, unknown>)
      : {};

  // Public auth endpoints
  if (method === 'GET' && normalizedPath === '/session') {
    const auth = await authenticateAdmin(params.headers);
    if (!auth.ok) {
      return {
        statusCode: auth.configured ? 200 : 503,
        payload: {
          ok: false,
          configured: auth.configured,
          authenticated: false,
          missingEnv: auth.missingEnv,
          message: auth.message,
        },
      };
    }
    return {
      statusCode: 200,
      payload: {
        ok: true,
        configured: true,
        authenticated: true,
        admin: auth.admin,
      },
    };
  }

  if (method === 'POST' && normalizedPath === '/login') {
    if (!verifyAdminCsrf(params.headers)) {
      return {
        statusCode: 403,
        payload: { ok: false, message: 'Invalid request origin.' },
      };
    }
    return handleLogin(body, params.isHttps);
  }

  if (method === 'POST' && normalizedPath === '/logout') {
    if (!verifyAdminCsrf(params.headers)) {
      return {
        statusCode: 403,
        payload: { ok: false, message: 'Invalid request origin.' },
      };
    }
    return {
      statusCode: 200,
      cookies: [clearSessionCookie(params.isHttps)],
      payload: { ok: true },
    };
  }

  // CSRF check for all mutating admin endpoints
  if (method !== 'GET' && method !== 'HEAD') {
    if (!verifyAdminCsrf(params.headers)) {
      return {
        statusCode: 403,
        payload: { ok: false, message: 'Cross-site request blocked.' },
      };
    }
  }

  // Require verified active admin for every endpoint below
  const auth = await authenticateAdmin(params.headers);
  if (!auth.ok) {
    return {
      statusCode: auth.statusCode,
      payload: {
        ok: false,
        configured: auth.configured,
        missingEnv: auth.missingEnv,
        message: auth.message,
      },
    };
  }

  const { serviceClient, admin } = auth;

  // GET /bootstrap
  if (method === 'GET' && normalizedPath === '/bootstrap') {
    return handleBootstrap(serviceClient);
  }

  // GET /orders/:id/proof-url
  const proofMatch = normalizedPath.match(/^\/orders\/([^/]+)\/proof-url$/);
  if (method === 'GET' && proofMatch) {
    const orderId = decodeURIComponent(proofMatch[1]);
    const { data: order, error } = await serviceClient
      .from('orders')
      .select(
        'id, order_number, payment_proof_path, payment_proof_file_name, payment_proof_mime_type',
      )
      .eq('id', orderId)
      .maybeSingle();

    if (error || !order) {
      return {
        statusCode: 404,
        payload: { ok: false, message: 'Order not found.' },
      };
    }

    const proofPath =
      typeof order.payment_proof_path === 'string'
        ? order.payment_proof_path.trim()
        : '';
    if (!proofPath) {
      return {
        statusCode: 404,
        payload: {
          ok: false,
          message: 'No uploaded payment proof receipt exists for this order.',
        },
      };
    }

    const { data: signed, error: signErr } = await serviceClient.storage
      .from('payment-proofs')
      .createSignedUrl(proofPath, 120);

    if (signErr || !signed?.signedUrl) {
      return {
        statusCode: 500,
        payload: {
          ok: false,
          message:
            signErr?.message || 'Unable to generate temporary signed proof URL.',
        },
      };
    }

    return {
      statusCode: 200,
      payload: {
        ok: true,
        url: signed.signedUrl,
        fileName: order.payment_proof_file_name || 'payment-proof',
        mimeType: order.payment_proof_mime_type || 'image/png',
      },
    };
  }

  // POST /orders/:id/payment-review
  const paymentReviewMatch = normalizedPath.match(
    /^\/orders\/([^/]+)\/payment-review$/,
  );
  if (method === 'POST' && paymentReviewMatch) {
    const orderId = decodeURIComponent(paymentReviewMatch[1]);
    const decision = String(body.decision ?? '').toLowerCase();
    const note =
      typeof body.note === 'string' ? body.note.trim().slice(0, 600) : '';

    if (
      decision !== 'verified' &&
      decision !== 'rejected' &&
      decision !== 'reupload_requested'
    ) {
      return {
        statusCode: 400,
        payload: { ok: false, message: 'Invalid payment review action.' },
      };
    }

    const { data: existing, error: fetchErr } = await serviceClient
      .from('orders')
      .select('id, order_number, order_status')
      .eq('id', orderId)
      .maybeSingle();

    if (fetchErr || !existing) {
      return {
        statusCode: 404,
        payload: { ok: false, message: 'Order not found.' },
      };
    }

    const currentStatus = String(existing.order_status ?? 'pending_verification');
    let nextOrderStatus = currentStatus;
    if (decision === 'verified') {
      nextOrderStatus =
        currentStatus === 'pending_verification' ||
        currentStatus === 'order_received' ||
        currentStatus === 'pending'
          ? 'processing'
          : currentStatus;
    } else if (decision === 'rejected') {
      nextOrderStatus = 'cancelled';
    } else if (decision === 'reupload_requested') {
      nextOrderStatus = 'pending_verification';
    }

    const { error: updErr } = await serviceClient
      .from('orders')
      .update({
        payment_status: decision,
        order_status: nextOrderStatus,
        payment_review_note: note || null,
      })
      .eq('id', orderId);

    if (updErr) {
      return {
        statusCode: 500,
        payload: { ok: false, message: updErr.message },
      };
    }

    const orderNum = String(existing.order_number ?? orderId);
    const labelMap: Record<string, string> = {
      verified: 'Payment Verified & Moved to Processing',
      rejected: 'Payment Rejected & Order Cancelled',
      reupload_requested: 'Payment Proof Re-upload Requested',
    };

    await Promise.all([
      logAdminActivity(serviceClient, {
        adminEmail: admin.email,
        title: `${labelMap[decision]} (${orderNum})`,
        detail:
          note ||
          `Admin ${admin.email} updated payment verification status to ${decision}.`,
        orderNumber: orderNum,
        kind: 'payment',
      }),
      serviceClient.from('admin_notifications').insert({
        title: labelMap[decision],
        message: `Order ${orderNum}: ${note || `Updated to ${decision.replace(/_/g, ' ')}.`}`,
        category: decision === 'rejected' ? 'cancelled' : 'payment',
        unread: false,
        target_section: 'payment-verification',
        related_order_id: orderId,
      }),
    ]);

    return {
      statusCode: 200,
      payload: {
        ok: true,
        orderId,
        paymentStatus: decision,
        orderStatus: nextOrderStatus,
        paymentReviewNote: note || undefined,
      },
    };
  }

  // POST /orders/:id/internal-note
  const noteMatch = normalizedPath.match(/^\/orders\/([^/]+)\/internal-note$/);
  if (method === 'POST' && noteMatch) {
    const orderId = decodeURIComponent(noteMatch[1]);
    const note =
      typeof body.note === 'string' ? body.note.trim().slice(0, 1000) : '';

    const { data: existing, error: fetchErr } = await serviceClient
      .from('orders')
      .select('id, order_number')
      .eq('id', orderId)
      .maybeSingle();

    if (fetchErr || !existing) {
      return {
        statusCode: 404,
        payload: { ok: false, message: 'Order not found.' },
      };
    }

    const { error: updErr } = await serviceClient
      .from('orders')
      .update({ internal_payment_note: note || null })
      .eq('id', orderId);

    if (updErr) {
      return {
        statusCode: 500,
        payload: { ok: false, message: updErr.message },
      };
    }

    await logAdminActivity(serviceClient, {
      adminEmail: admin.email,
      title: `Internal note updated (${existing.order_number})`,
      detail: note || 'Cleared internal payment note.',
      orderNumber: String(existing.order_number ?? ''),
      kind: 'payment',
    });

    return {
      statusCode: 200,
      payload: {
        ok: true,
        orderId,
        internalPaymentNote: note || undefined,
      },
    };
  }

  // POST /orders/:id/shipment
  const shipmentMatch = normalizedPath.match(/^\/orders\/([^/]+)\/shipment$/);
  if (method === 'POST' && shipmentMatch) {
    const orderId = decodeURIComponent(shipmentMatch[1]);
    const courierName =
      typeof body.courierName === 'string'
        ? body.courierName.trim().slice(0, 120)
        : '';
    const trackingCode =
      typeof body.trackingCode === 'string'
        ? body.trackingCode.trim().slice(0, 120)
        : '';
    const rawStatus = String(body.orderStatus ?? 'shipped').toLowerCase();
    const orderStatus = VALID_ADMIN_ORDER_STATUSES.has(rawStatus)
      ? rawStatus
      : 'shipped';

    if (!courierName || !trackingCode) {
      return {
        statusCode: 400,
        payload: {
          ok: false,
          message: 'Courier partner and tracking code are required.',
        },
      };
    }

    const { data: existing, error: fetchErr } = await serviceClient
      .from('orders')
      .select('id, order_number, dispatched_at')
      .eq('id', orderId)
      .maybeSingle();

    if (fetchErr || !existing) {
      return {
        statusCode: 404,
        payload: { ok: false, message: 'Order not found.' },
      };
    }

    const dispatchedAt =
      (orderStatus === 'shipped' ||
        orderStatus === 'out_for_delivery' ||
        orderStatus === 'delivered') &&
      !existing.dispatched_at
        ? new Date().toISOString()
        : (existing.dispatched_at as string | null) ?? new Date().toISOString();

    const { error: updErr } = await serviceClient
      .from('orders')
      .update({
        courier_name: courierName,
        tracking_code: trackingCode,
        order_status: orderStatus,
        dispatched_at: dispatchedAt,
      })
      .eq('id', orderId);

    if (updErr) {
      return {
        statusCode: 500,
        payload: { ok: false, message: updErr.message },
      };
    }

    const orderNum = String(existing.order_number ?? orderId);
    await Promise.all([
      logAdminActivity(serviceClient, {
        adminEmail: admin.email,
        title: `Shipment updated (${orderNum})`,
        detail: `${courierName} · Tracking ${trackingCode} · Status: ${orderStatus.replace(/_/g, ' ')}.`,
        orderNumber: orderNum,
        kind: 'fulfillment',
      }),
      serviceClient.from('admin_notifications').insert({
        title: 'Shipment Dispatched',
        message: `Order ${orderNum} assigned to ${courierName} (${trackingCode}).`,
        category: 'shipment',
        unread: false,
        target_section: 'shipments',
        related_order_id: orderId,
      }),
    ]);

    return {
      statusCode: 200,
      payload: {
        ok: true,
        orderId,
        courierName,
        trackingCode,
        orderStatus,
        dispatchedAt,
      },
    };
  }

  // PATCH /orders/:id
  const orderPatchMatch = normalizedPath.match(/^\/orders\/([^/]+)$/);
  if (method === 'PATCH' && orderPatchMatch) {
    const orderId = decodeURIComponent(orderPatchMatch[1]);
    const patch: Record<string, unknown> = {};

    if (body.orderStatus !== undefined) {
      const nextStatus = String(body.orderStatus).toLowerCase();
      if (!VALID_ADMIN_ORDER_STATUSES.has(nextStatus)) {
        return {
          statusCode: 400,
          payload: { ok: false, message: 'Invalid order status value.' },
        };
      }
      patch.order_status = nextStatus;
      if (nextStatus === 'shipped' || nextStatus === 'out_for_delivery') {
        patch.dispatched_at = new Date().toISOString();
      }
    }

    if (body.paymentStatus !== undefined) {
      const nextPay = String(body.paymentStatus).toLowerCase();
      if (!VALID_ADMIN_PAYMENT_STATUSES.has(nextPay)) {
        return {
          statusCode: 400,
          payload: { ok: false, message: 'Invalid payment status value.' },
        };
      }
      patch.payment_status = mapAdminPaymentStatusToDb(nextPay);
    }

    if (Object.keys(patch).length === 0) {
      return {
        statusCode: 400,
        payload: { ok: false, message: 'No order updates provided.' },
      };
    }

    const { data: existing, error: fetchErr } = await serviceClient
      .from('orders')
      .select('id, order_number')
      .eq('id', orderId)
      .maybeSingle();

    if (fetchErr || !existing) {
      return {
        statusCode: 404,
        payload: { ok: false, message: 'Order not found.' },
      };
    }

    const { error: updErr } = await serviceClient
      .from('orders')
      .update(patch)
      .eq('id', orderId);

    if (updErr) {
      return {
        statusCode: 500,
        payload: { ok: false, message: updErr.message },
      };
    }

    const orderNum = String(existing.order_number ?? orderId);
    await logAdminActivity(serviceClient, {
      adminEmail: admin.email,
      title: `Order updated (${orderNum})`,
      detail: Object.entries(patch)
        .map(([k, v]) => `${k}: ${String(v).replace(/_/g, ' ')}`)
        .join(' · '),
      orderNumber: orderNum,
      kind: 'fulfillment',
    });

    if (patch.order_status === 'cancelled') {
      await serviceClient.from('admin_notifications').insert({
        title: 'Order Cancelled',
        message: `Order ${orderNum} was marked cancelled by ${admin.displayName}.`,
        category: 'cancelled',
        unread: false,
        target_section: 'orders',
        related_order_id: orderId,
      });
    }

    return {
      statusCode: 200,
      payload: {
        ok: true,
        orderId,
        orderStatus: patch.order_status,
        paymentStatus: patch.payment_status
          ? mapDbPaymentStatusToAdmin(patch.payment_status)
          : undefined,
      },
    };
  }

  // PRODUCTS CRUD
  if (method === 'POST' && normalizedPath === '/products') {
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const subtitle = typeof body.subtitle === 'string' ? body.subtitle.trim() : '';
    if (name.length < 2) {
      return {
        statusCode: 400,
        payload: { ok: false, message: 'Fragrance name is required.' },
      };
    }

    const rawId =
      typeof body.id === 'string' && body.id.trim()
        ? slugifyText(body.id)
        : slugifyText(name);
    const id = rawId || `fragrance-${crypto.randomInt(1000, 9999)}`;

    const rawVariants = Array.isArray(body.variants)
      ? (body.variants as Array<Record<string, unknown>>)
      : [];
    if (rawVariants.length === 0) {
      return {
        statusCode: 400,
        payload: {
          ok: false,
          message: 'At least one bottle size variant is required.',
        },
      };
    }

    const baseVariant =
      rawVariants.find((v) => v.size === '100ml') ||
      rawVariants[rawVariants.length - 1];
    const defaultSize = String(baseVariant.size ?? '100ml');
    const defaultPrice = Math.max(1, Math.round(Number(baseVariant.price ?? 4500)));
    const defaultOriginal =
      baseVariant.originalPrice !== undefined && baseVariant.originalPrice !== null
        ? Math.round(Number(baseVariant.originalPrice))
        : null;

    const anyStock = rawVariants.some((v) => Number(v.stockCount ?? 0) > 0);
    const isActive = body.status !== 'draft';
    const concentration =
      typeof body.concentration === 'string' && body.concentration.trim()
        ? body.concentration.trim()
        : 'Extrait de Parfum';

    const productInsert = {
      id,
      slug: id,
      name,
      subtitle: subtitle || 'Luxury Eau de Parfum',
      description:
        subtitle ||
        'Crafted extrait composition blended with fine botanical aromatics.',
      full_description:
        `${name} pairs ${String(body.topNotes || 'bright citrus')} over ${String(body.heartNotes || 'velvet florals')} and ${String(body.baseNotes || 'warm amberwood')}.`,
      category: String(body.category || 'Woody & Oud'),
      audience_category: String(body.audienceCategory || 'Unisex'),
      fragrance_family: String(body.fragranceFamily || 'Woody & Oud'),
      concentration,
      concentration_percent:
        concentration === 'Extrait de Parfum' ? '26% Extrait' : '22% EDP',
      label: String(body.label || 'Atelier Release'),
      default_size: defaultSize,
      price_pkr: defaultPrice,
      original_price_pkr: defaultOriginal,
      in_stock: body.inStock !== false && anyStock,
      is_active: isActive,
      featured_rank: 99,
      newest_rank: 1,
      image_url:
        typeof body.image === 'string' && body.image.trim()
          ? body.image.trim()
          : DEFAULT_FALLBACK_IMAGE,
      top_notes: String(body.topNotes || ''),
      heart_notes: String(body.heartNotes || ''),
      base_notes: String(body.baseNotes || ''),
    };

    const { error: prodErr } = await serviceClient
      .from('products')
      .insert(productInsert);

    if (prodErr) {
      return {
        statusCode: 400,
        payload: { ok: false, message: prodErr.message },
      };
    }

    const variantRows = rawVariants.map((v, idx) => {
      const size =
        v.size === '30ml' || v.size === '50ml' || v.size === '100ml'
          ? v.size
          : '100ml';
      const sku =
        typeof v.sku === 'string' && v.sku.trim()
          ? v.sku.trim().toUpperCase()
          : `AUR-${id.slice(0, 4).toUpperCase()}-${size.replace('ml', '')}-${idx + 1}`;
      return {
        product_id: id,
        bottle_size: size,
        sku,
        price_pkr: Math.max(1, Math.round(Number(v.price ?? 3500))),
        original_price_pkr:
          v.originalPrice !== undefined && v.originalPrice !== null
            ? Math.round(Number(v.originalPrice))
            : null,
        stock_count: Math.max(0, Math.round(Number(v.stockCount ?? 0))),
        is_active: true,
      };
    });

    const { error: varErr } = await serviceClient
      .from('product_variants')
      .insert(variantRows);

    if (varErr) {
      await serviceClient.from('products').delete().eq('id', id);
      return {
        statusCode: 400,
        payload: { ok: false, message: varErr.message },
      };
    }

    await logAdminActivity(serviceClient, {
      adminEmail: admin.email,
      title: `New fragrance created (${name})`,
      detail: `Added ${name} with ${variantRows.length} bottle variants to Supabase catalog.`,
      kind: 'inventory',
    });

    return {
      statusCode: 201,
      payload: {
        ok: true,
        product: mapProductRowToAdmin(
          productInsert as unknown as ServerCatalogProductRow,
          variantRows as unknown as ServerCatalogVariantRow[],
        ),
      },
    };
  }

  const productStatusMatch = normalizedPath.match(
    /^\/products\/([^/]+)\/status$/,
  );
  if (method === 'PATCH' && productStatusMatch) {
    const productId = decodeURIComponent(productStatusMatch[1]);
    const isActive = body.status === 'active';
    const { data, error } = await serviceClient
      .from('products')
      .update({ is_active: isActive })
      .eq('id', productId)
      .select('id, name')
      .maybeSingle();

    if (error || !data) {
      return {
        statusCode: error ? 500 : 404,
        payload: { ok: false, message: error?.message || 'Product not found.' },
      };
    }

    await logAdminActivity(serviceClient, {
      adminEmail: admin.email,
      title: `Product ${isActive ? 'published' : 'moved to draft'} (${data.name})`,
      detail: `${data.name} storefront visibility set to ${isActive ? 'Active' : 'Draft'}.`,
      kind: 'inventory',
    });

    return {
      statusCode: 200,
      payload: {
        ok: true,
        productId,
        status: isActive ? 'active' : 'draft',
      },
    };
  }

  const productMatch = normalizedPath.match(/^\/products\/([^/]+)$/);
  if (method === 'PUT' && productMatch) {
    const productId = decodeURIComponent(productMatch[1]);
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const subtitle = typeof body.subtitle === 'string' ? body.subtitle.trim() : '';
    if (name.length < 2) {
      return {
        statusCode: 400,
        payload: { ok: false, message: 'Fragrance name is required.' },
      };
    }

    const rawVariants = Array.isArray(body.variants)
      ? (body.variants as Array<Record<string, unknown>>)
      : [];
    if (rawVariants.length === 0) {
      return {
        statusCode: 400,
        payload: {
          ok: false,
          message: 'At least one bottle size variant is required.',
        },
      };
    }

    const baseVariant =
      rawVariants.find((v) => v.size === '100ml') ||
      rawVariants[rawVariants.length - 1];
    const defaultSize = String(baseVariant.size ?? '100ml');
    const defaultPrice = Math.max(1, Math.round(Number(baseVariant.price ?? 4500)));
    const defaultOriginal =
      baseVariant.originalPrice !== undefined && baseVariant.originalPrice !== null
        ? Math.round(Number(baseVariant.originalPrice))
        : null;
    const anyStock = rawVariants.some((v) => Number(v.stockCount ?? 0) > 0);
    const isActive = body.status !== 'draft';
    const concentration =
      typeof body.concentration === 'string' && body.concentration.trim()
        ? body.concentration.trim()
        : 'Extrait de Parfum';

    const { data: updatedProd, error: prodErr } = await serviceClient
      .from('products')
      .update({
        name,
        subtitle: subtitle || 'Luxury Eau de Parfum',
        category: String(body.category || 'Woody & Oud'),
        audience_category: String(body.audienceCategory || 'Unisex'),
        fragrance_family: String(body.fragranceFamily || 'Woody & Oud'),
        concentration,
        default_size: defaultSize,
        price_pkr: defaultPrice,
        original_price_pkr: defaultOriginal,
        in_stock: body.inStock !== false && anyStock,
        is_active: isActive,
        image_url:
          typeof body.image === 'string' && body.image.trim()
            ? body.image.trim()
            : DEFAULT_FALLBACK_IMAGE,
        top_notes: String(body.topNotes || ''),
        heart_notes: String(body.heartNotes || ''),
        base_notes: String(body.baseNotes || ''),
      })
      .eq('id', productId)
      .select('*')
      .maybeSingle();

    if (prodErr || !updatedProd) {
      return {
        statusCode: prodErr ? 400 : 404,
        payload: {
          ok: false,
          message: prodErr?.message || 'Product not found.',
        },
      };
    }

    for (const v of rawVariants) {
      const size =
        v.size === '30ml' || v.size === '50ml' || v.size === '100ml'
          ? v.size
          : '100ml';
      const sku =
        typeof v.sku === 'string' && v.sku.trim()
          ? v.sku.trim().toUpperCase()
          : `AUR-${productId.slice(0, 4).toUpperCase()}-${size.replace('ml', '')}`;
      const rowPayload = {
        product_id: productId,
        bottle_size: size,
        sku,
        price_pkr: Math.max(1, Math.round(Number(v.price ?? 3500))),
        original_price_pkr:
          v.originalPrice !== undefined && v.originalPrice !== null
            ? Math.round(Number(v.originalPrice))
            : null,
        stock_count: Math.max(0, Math.round(Number(v.stockCount ?? 0))),
        is_active: true,
      };
      const { error: upsertErr } = await serviceClient
        .from('product_variants')
        .upsert(rowPayload, { onConflict: 'product_id,bottle_size' });
      if (upsertErr) {
        return {
          statusCode: 400,
          payload: { ok: false, message: upsertErr.message },
        };
      }
    }

    const { data: latestVariants } = await serviceClient
      .from('product_variants')
      .select('*')
      .eq('product_id', productId);

    await logAdminActivity(serviceClient, {
      adminEmail: admin.email,
      title: `Product updated (${name})`,
      detail: `Updated pricing, notes, and variants for ${name}.`,
      kind: 'inventory',
    });

    return {
      statusCode: 200,
      payload: {
        ok: true,
        product: mapProductRowToAdmin(
          updatedProd as ServerCatalogProductRow,
          (latestVariants ?? []) as ServerCatalogVariantRow[],
        ),
      },
    };
  }

  if (method === 'DELETE' && productMatch) {
    const productId = decodeURIComponent(productMatch[1]);
    const { data: existing } = await serviceClient
      .from('products')
      .select('id, name')
      .eq('id', productId)
      .maybeSingle();

    if (!existing) {
      return {
        statusCode: 404,
        payload: { ok: false, message: 'Product not found.' },
      };
    }

    const { count: orderItemCount } = await serviceClient
      .from('order_items')
      .select('id', { count: 'exact', head: true })
      .eq('product_id', productId);

    if ((orderItemCount ?? 0) > 0) {
      return {
        statusCode: 409,
        payload: {
          ok: false,
          message:
            'This fragrance is referenced by existing customer orders and cannot be permanently deleted. Toggle its status to Draft to hide it from the storefront.',
        },
      };
    }

    const { error: delErr } = await serviceClient
      .from('products')
      .delete()
      .eq('id', productId);

    if (delErr) {
      return {
        statusCode: 400,
        payload: { ok: false, message: delErr.message },
      };
    }

    await logAdminActivity(serviceClient, {
      adminEmail: admin.email,
      title: `Product deleted (${existing.name})`,
      detail: `Removed ${existing.name} from catalog.`,
      kind: 'inventory',
    });

    return {
      statusCode: 200,
      payload: { ok: true, productId },
    };
  }

  // PATCH /inventory
  if (method === 'PATCH' && normalizedPath === '/inventory') {
    const updates = Array.isArray(body.updates)
      ? (body.updates as Array<Record<string, unknown>>)
      : [];
    if (updates.length === 0) {
      return {
        statusCode: 400,
        payload: { ok: false, message: 'No inventory updates provided.' },
      };
    }

    const affectedProducts = new Set<string>();
    for (const u of updates) {
      const productId = String(u.productId ?? '').trim();
      const size = String(u.size ?? '').trim();
      const stockCount = Math.max(0, Math.round(Number(u.stockCount ?? 0)));
      if (!productId || (size !== '30ml' && size !== '50ml' && size !== '100ml')) {
        continue;
      }

      const { error } = await serviceClient
        .from('product_variants')
        .update({ stock_count: stockCount })
        .eq('product_id', productId)
        .eq('bottle_size', size);

      if (error) {
        return {
          statusCode: 400,
          payload: { ok: false, message: error.message },
        };
      }
      affectedProducts.add(productId);
    }

    const productInStockMap: Record<string, boolean> = {};
    for (const pid of affectedProducts) {
      const { data: prodVars } = await serviceClient
        .from('product_variants')
        .select('stock_count, is_active')
        .eq('product_id', pid);
      const anyInStock = (prodVars ?? []).some(
        (v) => v.is_active !== false && Number(v.stock_count) > 0,
      );
      await serviceClient
        .from('products')
        .update({ in_stock: anyInStock })
        .eq('id', pid);
      productInStockMap[pid] = anyInStock;
    }

    await logAdminActivity(serviceClient, {
      adminEmail: admin.email,
      title: 'Inventory stock adjusted',
      detail: `Updated stock levels across ${updates.length} bottle variant(s).`,
      kind: 'inventory',
    });

    return {
      statusCode: 200,
      payload: {
        ok: true,
        productInStockMap,
      },
    };
  }

  // CATEGORIES CRUD
  if (method === 'POST' && normalizedPath === '/categories') {
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (name.length < 2) {
      return {
        statusCode: 400,
        payload: { ok: false, message: 'Category name is required.' },
      };
    }
    const slug = slugifyText(
      typeof body.slug === 'string' && body.slug.trim() ? body.slug : name,
    );
    const id = `cat-${slug || crypto.randomInt(1000, 9999)}`;
    const insertRow = {
      id,
      name,
      slug: slug || id,
      description: String(body.description ?? '').trim(),
      is_active: body.isActive !== false,
      display_order: Math.max(1, Math.round(Number(body.displayOrder ?? 1))),
    };

    const { data, error } = await serviceClient
      .from('categories')
      .insert(insertRow)
      .select('*')
      .single();

    if (error) {
      return {
        statusCode: 400,
        payload: { ok: false, message: error.message },
      };
    }

    await logAdminActivity(serviceClient, {
      adminEmail: admin.email,
      title: `Category created (${name})`,
      detail: `Added collection category "${name}".`,
      kind: 'system',
    });

    return {
      statusCode: 201,
      payload: {
        ok: true,
        category: mapCategoryRowToAdmin(data as ServerCategoryRow),
      },
    };
  }

  const catToggleMatch = normalizedPath.match(/^\/categories\/([^/]+)\/toggle$/);
  if (method === 'PATCH' && catToggleMatch) {
    const categoryId = decodeURIComponent(catToggleMatch[1]);
    const isActive = body.isActive !== false;
    const { data, error } = await serviceClient
      .from('categories')
      .update({ is_active: isActive })
      .eq('id', categoryId)
      .select('*')
      .maybeSingle();

    if (error || !data) {
      return {
        statusCode: error ? 400 : 404,
        payload: { ok: false, message: error?.message || 'Category not found.' },
      };
    }

    return {
      statusCode: 200,
      payload: {
        ok: true,
        category: mapCategoryRowToAdmin(data as ServerCategoryRow),
      },
    };
  }

  const catMatch = normalizedPath.match(/^\/categories\/([^/]+)$/);
  if (method === 'PUT' && catMatch) {
    const categoryId = decodeURIComponent(catMatch[1]);
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const slug = slugifyText(
      typeof body.slug === 'string' && body.slug.trim() ? body.slug : name,
    );

    const { data, error } = await serviceClient
      .from('categories')
      .update({
        name,
        slug: slug || categoryId,
        description: String(body.description ?? '').trim(),
        is_active: body.isActive !== false,
        display_order: Math.max(1, Math.round(Number(body.displayOrder ?? 1))),
      })
      .eq('id', categoryId)
      .select('*')
      .maybeSingle();

    if (error || !data) {
      return {
        statusCode: error ? 400 : 404,
        payload: { ok: false, message: error?.message || 'Category not found.' },
      };
    }

    return {
      statusCode: 200,
      payload: {
        ok: true,
        category: mapCategoryRowToAdmin(data as ServerCategoryRow),
      },
    };
  }

  if (method === 'DELETE' && catMatch) {
    const categoryId = decodeURIComponent(catMatch[1]);
    const { error } = await serviceClient
      .from('categories')
      .delete()
      .eq('id', categoryId);

    if (error) {
      return {
        statusCode: 400,
        payload: { ok: false, message: error.message },
      };
    }

    return {
      statusCode: 200,
      payload: { ok: true, categoryId },
    };
  }

  // COUPONS CRUD (compatible with `type` or `discount_type`)
  if (method === 'POST' && normalizedPath === '/coupons') {
    const code =
      typeof body.code === 'string' ? body.code.trim().toUpperCase() : '';
    if (!/^[A-Z0-9_-]{3,24}$/.test(code)) {
      return {
        statusCode: 400,
        payload: {
          ok: false,
          message:
            'Coupon code must be 3–24 uppercase letters, numbers, hyphens, or underscores.',
        },
      };
    }

    const discountType = body.type === 'fixed' ? 'fixed' : 'percentage';
    const value = Math.max(1, Math.round(Number(body.value ?? 10)));
    const minOrderPkr = Math.max(0, Math.round(Number(body.minOrderPkr ?? 0)));
    const usageLimit =
      body.usageLimit !== null && body.usageLimit !== undefined && body.usageLimit !== ''
        ? Math.max(1, Math.round(Number(body.usageLimit)))
        : null;
    const expiresAt =
      typeof body.expiresAt === 'string' && body.expiresAt.trim()
        ? body.expiresAt.slice(0, 10)
        : '2026-12-31';

    const id = `coup-${code.toLowerCase()}`;
    const baseFields = {
      id,
      code,
      description: String(body.description ?? '').trim(),
      value,
      min_order_pkr: minOrderPkr,
      usage_count: 0,
      usage_limit: usageLimit,
      expires_at: expiresAt,
      is_active: body.isActive !== false,
    };

    let insertRes = await serviceClient
      .from('coupons')
      .insert({ ...baseFields, type: discountType })
      .select('*')
      .single();

    if (
      insertRes.error &&
      /column .*type|discount_type/i.test(insertRes.error.message ?? '')
    ) {
      insertRes = await serviceClient
        .from('coupons')
        .insert({ ...baseFields, discount_type: discountType })
        .select('*')
        .single();
    }

    if (insertRes.error || !insertRes.data) {
      return {
        statusCode: 400,
        payload: {
          ok: false,
          message: insertRes.error?.message || 'Unable to create coupon.',
        },
      };
    }

    await logAdminActivity(serviceClient, {
      adminEmail: admin.email,
      title: `Coupon created (${code})`,
      detail: `Added promo code ${code} (${discountType === 'percentage' ? `${value}%` : `Rs. ${value}`}).`,
      kind: 'system',
    });

    return {
      statusCode: 201,
      payload: {
        ok: true,
        coupon: mapCouponRowToAdmin(insertRes.data as Record<string, unknown>),
      },
    };
  }

  const couponToggleMatch = normalizedPath.match(/^\/coupons\/([^/]+)\/toggle$/);
  if (method === 'PATCH' && couponToggleMatch) {
    const couponId = decodeURIComponent(couponToggleMatch[1]);
    const isActive = body.isActive !== false;
    const { data, error } = await serviceClient
      .from('coupons')
      .update({ is_active: isActive })
      .eq('id', couponId)
      .select('*')
      .maybeSingle();

    if (error || !data) {
      return {
        statusCode: error ? 400 : 404,
        payload: { ok: false, message: error?.message || 'Coupon not found.' },
      };
    }

    return {
      statusCode: 200,
      payload: {
        ok: true,
        coupon: mapCouponRowToAdmin(data as Record<string, unknown>),
      },
    };
  }

  const couponMatch = normalizedPath.match(/^\/coupons\/([^/]+)$/);
  if (method === 'PUT' && couponMatch) {
    const couponId = decodeURIComponent(couponMatch[1]);
    const code =
      typeof body.code === 'string' ? body.code.trim().toUpperCase() : '';
    const discountType = body.type === 'fixed' ? 'fixed' : 'percentage';
    const value = Math.max(1, Math.round(Number(body.value ?? 10)));
    const minOrderPkr = Math.max(0, Math.round(Number(body.minOrderPkr ?? 0)));
    const usageLimit =
      body.usageLimit !== null && body.usageLimit !== undefined && body.usageLimit !== ''
        ? Math.max(1, Math.round(Number(body.usageLimit)))
        : null;
    const expiresAt =
      typeof body.expiresAt === 'string' && body.expiresAt.trim()
        ? body.expiresAt.slice(0, 10)
        : '2026-12-31';

    const updateBase = {
      code,
      description: String(body.description ?? '').trim(),
      value,
      min_order_pkr: minOrderPkr,
      usage_limit: usageLimit,
      expires_at: expiresAt,
      is_active: body.isActive !== false,
    };

    let updRes = await serviceClient
      .from('coupons')
      .update({ ...updateBase, type: discountType })
      .eq('id', couponId)
      .select('*')
      .maybeSingle();

    if (
      updRes.error &&
      /column .*type|discount_type/i.test(updRes.error.message ?? '')
    ) {
      updRes = await serviceClient
        .from('coupons')
        .update({ ...updateBase, discount_type: discountType })
        .eq('id', couponId)
        .select('*')
        .maybeSingle();
    }

    if (updRes.error || !updRes.data) {
      return {
        statusCode: updRes.error ? 400 : 404,
        payload: {
          ok: false,
          message: updRes.error?.message || 'Coupon not found.',
        },
      };
    }

    return {
      statusCode: 200,
      payload: {
        ok: true,
        coupon: mapCouponRowToAdmin(updRes.data as Record<string, unknown>),
      },
    };
  }

  if (method === 'DELETE' && couponMatch) {
    const couponId = decodeURIComponent(couponMatch[1]);
    const { error } = await serviceClient
      .from('coupons')
      .delete()
      .eq('id', couponId);

    if (error) {
      return {
        statusCode: 400,
        payload: { ok: false, message: error.message },
      };
    }

    return {
      statusCode: 200,
      payload: { ok: true, couponId },
    };
  }

  // PUT /settings (Store Settings + Delivery Zones sync)
  if (method === 'PUT' && normalizedPath === '/settings') {
    const codEnabled = body.codEnabled !== false;
    const easypaisaEnabled = body.easypaisaEnabled !== false;
    const jazzcashEnabled = body.jazzcashEnabled !== false;

    if (!codEnabled && !easypaisaEnabled && !jazzcashEnabled) {
      return {
        statusCode: 400,
        payload: {
          ok: false,
          message: 'At least one checkout payment method must remain enabled.',
        },
      };
    }

    const settingsPayload = {
      id: 'default',
      store_name: String(body.storeName ?? 'AUREMIST PERFUMERY').trim(),
      tagline: String(body.tagline ?? '').trim(),
      support_email: String(body.supportEmail ?? '').trim(),
      support_phone: String(body.supportPhone ?? '').trim(),
      atelier_address: String(body.atelierAddress ?? '').trim(),
      currency_label: String(body.currencyLabel ?? 'PKR (Rs.)').trim(),
      wallet_recipient_number: String(
        body.walletRecipientNumber ?? '+92 321 577 2078',
      ).trim(),
      wallet_instructions: String(body.walletInstructions ?? '').trim(),
      cod_enabled: codEnabled,
      easypaisa_enabled: easypaisaEnabled,
      jazzcash_enabled: jazzcashEnabled,
      low_stock_threshold: Math.max(
        1,
        Math.round(Number(body.lowStockThreshold ?? 5)),
      ),
    };

    const { error: setErr } = await serviceClient
      .from('store_settings')
      .upsert(settingsPayload, { onConflict: 'id' });

    if (setErr) {
      return {
        statusCode: 400,
        payload: { ok: false, message: setErr.message },
      };
    }

    const incomingZones = Array.isArray(body.deliveryZones)
      ? (body.deliveryZones as Array<Record<string, unknown>>)
      : [];

    const { data: existingZones } = await serviceClient
      .from('delivery_zones')
      .select('id, supported_provinces, priority_cities, is_nationwide_fallback');

    const existingZoneMap = new Map(
      ((existingZones ?? []) as Array<Record<string, unknown>>).map((z) => [
        String(z.id),
        z,
      ]),
    );
    const keepIds = new Set<string>();

    for (let idx = 0; idx < incomingZones.length; idx++) {
      const z = incomingZones[idx];
      const name = String(z.name ?? '').trim();
      const region = String(z.region ?? '').trim();
      if (!name) continue;
      const id =
        typeof z.id === 'string' && z.id.trim()
          ? z.id.trim()
          : `zone-${slugifyText(name) || idx + 1}`;
      keepIds.add(id);

      const prevMeta = existingZoneMap.get(id);
      const zoneRow = {
        id,
        name,
        region: region || 'Pakistan',
        fee_pkr: Math.max(0, Math.round(Number(z.feePkr ?? 250))),
        estimated_window:
          String(z.estimatedWindow ?? '2-4 business days').trim(),
        supported_provinces: prevMeta?.supported_provinces ?? null,
        priority_cities: prevMeta?.priority_cities ?? null,
        is_nationwide_fallback: Boolean(
          prevMeta?.is_nationwide_fallback ?? false,
        ),
        is_active: z.active !== false,
        sort_order: idx + 1,
      };

      await serviceClient
        .from('delivery_zones')
        .upsert(zoneRow, { onConflict: 'id' });
    }

    // Deactivate or remove zones removed in Admin UI
    for (const oldId of existingZoneMap.keys()) {
      if (!keepIds.has(oldId)) {
        const { error: delErr } = await serviceClient
          .from('delivery_zones')
          .delete()
          .eq('id', oldId);
        if (delErr) {
          await serviceClient
            .from('delivery_zones')
            .update({ is_active: false })
            .eq('id', oldId);
        }
      }
    }

    const { data: syncedZones } = await serviceClient
      .from('delivery_zones')
      .select('*')
      .order('sort_order', { ascending: true });

    await logAdminActivity(serviceClient, {
      adminEmail: admin.email,
      title: 'Store configuration updated',
      detail: `Saved storefront details, payment toggles, and ${(syncedZones ?? []).length} delivery zone(s).`,
      kind: 'system',
    });

    return {
      statusCode: 200,
      payload: {
        ok: true,
        settings: {
          storeName: settingsPayload.store_name,
          tagline: settingsPayload.tagline,
          supportEmail: settingsPayload.support_email,
          supportPhone: settingsPayload.support_phone,
          atelierAddress: settingsPayload.atelier_address,
          currencyLabel: settingsPayload.currency_label,
          walletRecipientNumber: settingsPayload.wallet_recipient_number,
          walletInstructions: settingsPayload.wallet_instructions,
          codEnabled: settingsPayload.cod_enabled,
          easypaisaEnabled: settingsPayload.easypaisa_enabled,
          jazzcashEnabled: settingsPayload.jazzcash_enabled,
          lowStockThreshold: settingsPayload.low_stock_threshold,
          deliveryZones: ((syncedZones ?? []) as ServerDeliveryZoneRow[]).map(
            mapZoneRowToAdmin,
          ),
        },
      },
    };
  }

  // PATCH /notifications
  if (method === 'PATCH' && normalizedPath === '/notifications') {
    const action = String(body.action ?? '').toLowerCase();
    if (action === 'mark_all_read') {
      const { error } = await serviceClient
        .from('admin_notifications')
        .update({ unread: false })
        .eq('unread', true);
      if (error) {
        return {
          statusCode: 500,
          payload: { ok: false, message: error.message },
        };
      }
      return { statusCode: 200, payload: { ok: true } };
    }

    const id = typeof body.id === 'string' ? body.id.trim() : '';
    if (!id) {
      return {
        statusCode: 400,
        payload: { ok: false, message: 'Notification ID is required.' },
      };
    }

    if (action === 'mark_read') {
      const { error } = await serviceClient
        .from('admin_notifications')
        .update({ unread: false })
        .eq('id', id);
      if (error) {
        return {
          statusCode: 500,
          payload: { ok: false, message: error.message },
        };
      }
      return { statusCode: 200, payload: { ok: true, id, unread: false } };
    }

    if (action === 'toggle_unread') {
      const nextUnread = Boolean(body.unread);
      const { error } = await serviceClient
        .from('admin_notifications')
        .update({ unread: nextUnread })
        .eq('id', id);
      if (error) {
        return {
          statusCode: 500,
          payload: { ok: false, message: error.message },
        };
      }
      return { statusCode: 200, payload: { ok: true, id, unread: nextUnread } };
    }

    return {
      statusCode: 400,
      payload: { ok: false, message: 'Unsupported notification action.' },
    };
  }

  return {
    statusCode: 404,
    payload: { ok: false, message: 'Admin API endpoint not found.' },
  };
}
