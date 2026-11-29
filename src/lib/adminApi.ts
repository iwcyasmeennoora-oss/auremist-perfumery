import {
  AdminActivityEntry,
  AdminCategoryRecord,
  AdminCouponRecord,
  AdminNotificationEntry,
  AdminOrderRecord,
  AdminOrderStatus,
  AdminPaymentStatus,
  AdminProductRecord,
  AdminSession,
  AdminStoreSettings,
} from '../types/admin';

async function adminRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<{ ok: boolean; status: number; data: T }> {
  const headers = new Headers(options.headers);
  headers.set('Accept', 'application/json');
  headers.set('X-Requested-With', 'fetch');
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(`/api/admin${path}`, {
    ...options,
    headers,
    credentials: 'same-origin',
  });

  const data = (await response.json().catch(() => ({}))) as T;
  return { ok: response.ok, status: response.status, data };
}

export interface AdminSessionCheckResult {
  ok: boolean;
  configured: boolean;
  authenticated: boolean;
  admin?: AdminSession;
  missingEnv?: string[];
  message?: string;
}

export async function fetchAdminSession(): Promise<AdminSessionCheckResult> {
  try {
    const res = await adminRequest<AdminSessionCheckResult>('/session', {
      method: 'GET',
    });
    return {
      ok: Boolean(res.data.ok),
      configured: res.data.configured !== false,
      authenticated: Boolean(res.data.authenticated),
      admin: res.data.admin,
      missingEnv: res.data.missingEnv,
      message: res.data.message,
    };
  } catch {
    return {
      ok: false,
      configured: true,
      authenticated: false,
      message: 'Unable to reach admin authentication service.',
    };
  }
}

export async function loginAdmin(
  email: string,
  password: string,
): Promise<{
  ok: boolean;
  configured?: boolean;
  missingEnv?: string[];
  admin?: AdminSession;
  message?: string;
}> {
  const res = await adminRequest<{
    ok?: boolean;
    configured?: boolean;
    missingEnv?: string[];
    admin?: AdminSession;
    message?: string;
  }>('/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });

  return {
    ok: Boolean(res.ok && res.data.ok),
    configured: res.data.configured,
    missingEnv: res.data.missingEnv,
    admin: res.data.admin,
    message:
      res.data.message ||
      (!res.ok ? 'Unable to sign in. Please check your credentials.' : undefined),
  };
}

export async function logoutAdmin(): Promise<void> {
  await adminRequest('/logout', { method: 'POST', body: '{}' });
}

export interface AdminBootstrapPayload {
  ok: boolean;
  orders: AdminOrderRecord[];
  products: AdminProductRecord[];
  categories: AdminCategoryRecord[];
  coupons: AdminCouponRecord[];
  settings: AdminStoreSettings;
  notifications: AdminNotificationEntry[];
  activity: AdminActivityEntry[];
  message?: string;
}

export async function fetchAdminBootstrap(): Promise<AdminBootstrapPayload> {
  const res = await adminRequest<AdminBootstrapPayload>('/bootstrap', {
    method: 'GET',
  });
  if (!res.ok || !res.data.ok) {
    throw new Error(res.data.message || 'Failed to load admin workspace data.');
  }
  return res.data;
}

export async function updateAdminOrder(
  orderId: string,
  patch: Partial<Pick<AdminOrderRecord, 'orderStatus' | 'paymentStatus'>>,
): Promise<{
  ok: boolean;
  orderStatus?: AdminOrderStatus;
  paymentStatus?: AdminPaymentStatus;
  message?: string;
}> {
  const res = await adminRequest<{
    ok: boolean;
    orderStatus?: AdminOrderStatus;
    paymentStatus?: AdminPaymentStatus;
    message?: string;
  }>(`/orders/${encodeURIComponent(orderId)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  if (!res.ok || !res.data.ok) {
    throw new Error(res.data.message || 'Failed to update order.');
  }
  return res.data;
}

export async function reviewAdminOrderPayment(params: {
  orderId: string;
  decision: 'verified' | 'rejected' | 'reupload_requested';
  note?: string;
}): Promise<{
  ok: boolean;
  paymentStatus: AdminPaymentStatus;
  orderStatus: AdminOrderStatus;
  paymentReviewNote?: string;
}> {
  const res = await adminRequest<{
    ok: boolean;
    paymentStatus: AdminPaymentStatus;
    orderStatus: AdminOrderStatus;
    paymentReviewNote?: string;
    message?: string;
  }>(`/orders/${encodeURIComponent(params.orderId)}/payment-review`, {
    method: 'POST',
    body: JSON.stringify({ decision: params.decision, note: params.note }),
  });
  if (!res.ok || !res.data.ok) {
    throw new Error(res.data.message || 'Failed to update payment status.');
  }
  return res.data;
}

export async function saveAdminOrderInternalNote(
  orderId: string,
  note: string,
): Promise<{ ok: boolean; internalPaymentNote?: string }> {
  const res = await adminRequest<{
    ok: boolean;
    internalPaymentNote?: string;
    message?: string;
  }>(`/orders/${encodeURIComponent(orderId)}/internal-note`, {
    method: 'POST',
    body: JSON.stringify({ note }),
  });
  if (!res.ok || !res.data.ok) {
    throw new Error(res.data.message || 'Failed to save internal note.');
  }
  return res.data;
}

export async function updateAdminOrderShipment(params: {
  orderId: string;
  courierName: string;
  trackingCode: string;
  orderStatus: AdminOrderStatus;
}): Promise<{
  ok: boolean;
  courierName: string;
  trackingCode: string;
  orderStatus: AdminOrderStatus;
  dispatchedAt?: string;
}> {
  const res = await adminRequest<{
    ok: boolean;
    courierName: string;
    trackingCode: string;
    orderStatus: AdminOrderStatus;
    dispatchedAt?: string;
    message?: string;
  }>(`/orders/${encodeURIComponent(params.orderId)}/shipment`, {
    method: 'POST',
    body: JSON.stringify(params),
  });
  if (!res.ok || !res.data.ok) {
    throw new Error(res.data.message || 'Failed to update shipment.');
  }
  return res.data;
}

export async function fetchOrderPaymentProofUrl(orderId: string): Promise<{
  ok: boolean;
  url?: string;
  fileName?: string;
  mimeType?: string;
  message?: string;
}> {
  const res = await adminRequest<{
    ok: boolean;
    url?: string;
    fileName?: string;
    mimeType?: string;
    message?: string;
  }>(`/orders/${encodeURIComponent(orderId)}/proof-url`, {
    method: 'GET',
  });
  if (!res.ok || !res.data.ok) {
    return {
      ok: false,
      message: res.data.message || 'Unable to load payment proof image.',
    };
  }
  return res.data;
}

export async function saveAdminProduct(
  product: AdminProductRecord,
  isNew: boolean,
): Promise<AdminProductRecord> {
  const res = await adminRequest<{
    ok: boolean;
    product: AdminProductRecord;
    message?: string;
  }>(
    isNew ? '/products' : `/products/${encodeURIComponent(product.id)}`,
    {
      method: isNew ? 'POST' : 'PUT',
      body: JSON.stringify(product),
    },
  );
  if (!res.ok || !res.data.ok) {
    throw new Error(res.data.message || 'Failed to save product.');
  }
  return res.data.product;
}

export async function deleteAdminProduct(productId: string): Promise<void> {
  const res = await adminRequest<{ ok: boolean; message?: string }>(
    `/products/${encodeURIComponent(productId)}`,
    { method: 'DELETE' },
  );
  if (!res.ok || !res.data.ok) {
    throw new Error(res.data.message || 'Failed to delete product.');
  }
}

export async function toggleAdminProductStatus(
  productId: string,
  nextStatus: 'active' | 'draft',
): Promise<void> {
  const res = await adminRequest<{ ok: boolean; message?: string }>(
    `/products/${encodeURIComponent(productId)}/status`,
    {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus }),
    },
  );
  if (!res.ok || !res.data.ok) {
    throw new Error(res.data.message || 'Failed to update product status.');
  }
}

export async function adjustAdminInventory(
  updates: Array<{ productId: string; size: string; stockCount: number }>,
): Promise<Record<string, boolean>> {
  const res = await adminRequest<{
    ok: boolean;
    productInStockMap: Record<string, boolean>;
    message?: string;
  }>('/inventory', {
    method: 'PATCH',
    body: JSON.stringify({ updates }),
  });
  if (!res.ok || !res.data.ok) {
    throw new Error(res.data.message || 'Failed to update stock count.');
  }
  return res.data.productInStockMap ?? {};
}

export async function createAdminCategory(
  category: Omit<AdminCategoryRecord, 'id'> & { id?: string },
): Promise<AdminCategoryRecord> {
  const res = await adminRequest<{
    ok: boolean;
    category: AdminCategoryRecord;
    message?: string;
  }>('/categories', {
    method: 'POST',
    body: JSON.stringify(category),
  });
  if (!res.ok || !res.data.ok) {
    throw new Error(res.data.message || 'Failed to create category.');
  }
  return res.data.category;
}

export async function updateAdminCategory(
  category: AdminCategoryRecord,
): Promise<AdminCategoryRecord> {
  const res = await adminRequest<{
    ok: boolean;
    category: AdminCategoryRecord;
    message?: string;
  }>(`/categories/${encodeURIComponent(category.id)}`, {
    method: 'PUT',
    body: JSON.stringify(category),
  });
  if (!res.ok || !res.data.ok) {
    throw new Error(res.data.message || 'Failed to update category.');
  }
  return res.data.category;
}

export async function toggleAdminCategory(
  categoryId: string,
  isActive: boolean,
): Promise<AdminCategoryRecord> {
  const res = await adminRequest<{
    ok: boolean;
    category: AdminCategoryRecord;
    message?: string;
  }>(`/categories/${encodeURIComponent(categoryId)}/toggle`, {
    method: 'PATCH',
    body: JSON.stringify({ isActive }),
  });
  if (!res.ok || !res.data.ok) {
    throw new Error(res.data.message || 'Failed to toggle category.');
  }
  return res.data.category;
}

export async function deleteAdminCategory(categoryId: string): Promise<void> {
  const res = await adminRequest<{ ok: boolean; message?: string }>(
    `/categories/${encodeURIComponent(categoryId)}`,
    { method: 'DELETE' },
  );
  if (!res.ok || !res.data.ok) {
    throw new Error(res.data.message || 'Failed to delete category.');
  }
}

export async function createAdminCoupon(
  coupon: Omit<AdminCouponRecord, 'id' | 'usageCount'>,
): Promise<AdminCouponRecord> {
  const res = await adminRequest<{
    ok: boolean;
    coupon: AdminCouponRecord;
    message?: string;
  }>('/coupons', {
    method: 'POST',
    body: JSON.stringify(coupon),
  });
  if (!res.ok || !res.data.ok) {
    throw new Error(res.data.message || 'Failed to create coupon.');
  }
  return res.data.coupon;
}

export async function updateAdminCoupon(
  coupon: AdminCouponRecord,
): Promise<AdminCouponRecord> {
  const res = await adminRequest<{
    ok: boolean;
    coupon: AdminCouponRecord;
    message?: string;
  }>(`/coupons/${encodeURIComponent(coupon.id)}`, {
    method: 'PUT',
    body: JSON.stringify(coupon),
  });
  if (!res.ok || !res.data.ok) {
    throw new Error(res.data.message || 'Failed to update coupon.');
  }
  return res.data.coupon;
}

export async function toggleAdminCoupon(
  couponId: string,
  isActive: boolean,
): Promise<AdminCouponRecord> {
  const res = await adminRequest<{
    ok: boolean;
    coupon: AdminCouponRecord;
    message?: string;
  }>(`/coupons/${encodeURIComponent(couponId)}/toggle`, {
    method: 'PATCH',
    body: JSON.stringify({ isActive }),
  });
  if (!res.ok || !res.data.ok) {
    throw new Error(res.data.message || 'Failed to toggle coupon.');
  }
  return res.data.coupon;
}

export async function deleteAdminCoupon(couponId: string): Promise<void> {
  const res = await adminRequest<{ ok: boolean; message?: string }>(
    `/coupons/${encodeURIComponent(couponId)}`,
    { method: 'DELETE' },
  );
  if (!res.ok || !res.data.ok) {
    throw new Error(res.data.message || 'Failed to delete coupon.');
  }
}

export async function saveAdminStoreSettings(
  settings: AdminStoreSettings,
): Promise<AdminStoreSettings> {
  const res = await adminRequest<{
    ok: boolean;
    settings: AdminStoreSettings;
    message?: string;
  }>('/settings', {
    method: 'PUT',
    body: JSON.stringify(settings),
  });
  if (!res.ok || !res.data.ok) {
    throw new Error(res.data.message || 'Failed to save store settings.');
  }
  return res.data.settings;
}

export async function updateAdminNotification(params: {
  action: 'mark_read' | 'toggle_unread' | 'mark_all_read';
  id?: string;
  unread?: boolean;
}): Promise<void> {
  const res = await adminRequest<{ ok: boolean; message?: string }>(
    '/notifications',
    {
      method: 'PATCH',
      body: JSON.stringify(params),
    },
  );
  if (!res.ok || !res.data.ok) {
    throw new Error(res.data.message || 'Failed to update notifications.');
  }
}
