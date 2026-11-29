import {
  AdminCategoryRecord,
  AdminCouponRecord,
  AdminOrderRecord,
  AdminOrderStatus,
  AdminPaymentStatus,
  AdminProductRecord,
  AdminStoreSettings,
  SalesRangeKey,
} from '../types/admin';
import { DEFAULT_DELIVERY_ZONES } from '../lib/shipping';
import { BottleSize, PaymentMethodType } from '../types/perfume';
import { ALL_PERFUMES } from './fragrances';

export const LOW_STOCK_THRESHOLD = 5;

export const ORDER_STATUS_META: Record<
  AdminOrderStatus,
  { label: string; toneClass: string }
> = {
  pending: {
    label: 'Pending',
    toneClass: 'text-[#8C6526] border-[#D6AD72] bg-[#F8F0E7]',
  },
  confirmed: {
    label: 'Confirmed',
    toneClass: 'text-[#351522] border-[#351522]/45 bg-[#FFF5E9]',
  },
  order_received: {
    label: 'Order Received',
    toneClass: 'text-[#351522] border-[#D6AD72]/70 bg-[#FFF5E9]',
  },
  pending_verification: {
    label: 'Pending Verification',
    toneClass: 'text-[#8C6526] border-[#D6AD72] bg-[#F8F0E7]',
  },
  processing: {
    label: 'Processing',
    toneClass: 'text-[#351522] border-[#351522]/40 bg-[#F8F0E7]',
  },
  packed: {
    label: 'Packed / Ready',
    toneClass: 'text-[#351522] border-[#D6AD72] bg-[#FFF5E9]',
  },
  shipped: {
    label: 'Shipped',
    toneClass: 'text-[#26151D] border-[#D6AD72]/60 bg-[#F8F0E7]',
  },
  out_for_delivery: {
    label: 'Out for Delivery',
    toneClass: 'text-[#351522] border-[#351522]/50 bg-[#FFF5E9]',
  },
  delivered: {
    label: 'Delivered',
    toneClass: 'text-[#1F4E37] border-[#1F4E37]/35 bg-[#F2F7F4]',
  },
  cancelled: {
    label: 'Cancelled',
    toneClass: 'text-[#7A1D38] border-[#7A1D38]/35 bg-[#FDF3F5]',
  },
};

export const PAYMENT_STATUS_META: Record<
  AdminPaymentStatus,
  { label: string; toneClass: string }
> = {
  pay_on_delivery: {
    label: 'Pay on Delivery',
    toneClass: 'text-[#351522] border-[#D6AD72]/60 bg-[#FFF5E9]',
  },
  awaiting_verification: {
    label: 'Awaiting Verification',
    toneClass: 'text-[#8C6526] border-[#D6AD72] bg-[#F8F0E7]',
  },
  verified: {
    label: 'Verified',
    toneClass: 'text-[#1F4E37] border-[#1F4E37]/35 bg-[#F2F7F4]',
  },
  rejected: {
    label: 'Rejected',
    toneClass: 'text-[#7A1D38] border-[#7A1D38]/35 bg-[#FDF3F5]',
  },
  reupload_requested: {
    label: 'Re-upload Requested',
    toneClass: 'text-[#8C6526] border-[#8C6526]/45 bg-[#FFF5E9]',
  },
};

export function formatPaymentMethodShort(method: PaymentMethodType): string {
  if (method === 'cod') return 'Cash on Delivery';
  if (method === 'easypaisa') return 'Easypaisa';
  return 'JazzCash';
}

export function formatAdminDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat('en-PK', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(date);
  } catch {
    return iso.slice(0, 10);
  }
}

export function formatAdminDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat('en-PK', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(date);
  } catch {
    return iso;
  }
}

export const INITIAL_ADMIN_PRODUCTS: AdminProductRecord[] = ALL_PERFUMES.map(
  (p) => ({
    id: p.id,
    name: p.name,
    subtitle: p.subtitle,
    category: p.category,
    audienceCategory: p.audienceCategory,
    fragranceFamily: p.fragranceFamily,
    concentration: p.concentration,
    image: p.image,
    inStock: p.inStock,
    status: 'active',
    topNotes: p.pyramid.top,
    heartNotes: p.pyramid.heart,
    baseNotes: p.pyramid.base,
    variants: p.variants.map((v) => ({
      size: v.size,
      price: v.price,
      originalPrice: v.originalPrice,
      sku: v.sku,
      stockCount: v.stockCount,
    })),
  }),
);

export const INITIAL_ADMIN_CATEGORIES: AdminCategoryRecord[] = [
  {
    id: 'cat-men',
    name: 'Men',
    slug: 'men',
    description:
      'Structured cedar, smoked agarwood, leather, and dry vetiver signatures crafted for men.',
    isActive: true,
    displayOrder: 1,
  },
  {
    id: 'cat-women',
    name: 'Women',
    slug: 'women',
    description:
      'Centifolia rose, Florentine iris, sunlit neroli, and golden amber compositions for women.',
    isActive: true,
    displayOrder: 2,
  },
  {
    id: 'cat-unisex',
    name: 'Unisex',
    slug: 'unisex',
    description:
      'Shared extrait creations balancing saffron threads, coastal citrus, and smoked oud.',
    isActive: true,
    displayOrder: 3,
  },
  {
    id: 'cat-woody-oud',
    name: 'Woody & Oud',
    slug: 'woody-oud',
    description:
      'Resinous agarwood, dry Atlas cedar, and smoky vetiver compositions.',
    isActive: true,
    displayOrder: 4,
  },
  {
    id: 'cat-floral',
    name: 'Floral',
    slug: 'floral',
    description:
      'Centifolia rose, violet leaf, Florentine iris, and translucent peony blends.',
    isActive: true,
    displayOrder: 5,
  },
  {
    id: 'cat-amber-spice',
    name: 'Amber & Spice',
    slug: 'amber-spice',
    description:
      'Crimson saffron threads, Siam benzoin tears, and Madagascar vanilla warmth.',
    isActive: true,
    displayOrder: 6,
  },
  {
    id: 'cat-fresh-botanicals',
    name: 'Fresh Botanicals',
    slug: 'fresh-botanicals',
    description:
      'Cold-pressed Amalfi citrus, white tea leaves, and sun-lit neroli blossoms.',
    isActive: true,
    displayOrder: 7,
  },
];

export const INITIAL_ADMIN_COUPONS: AdminCouponRecord[] = [
  {
    id: 'coup-welcome10',
    code: 'WELCOME10',
    description: '10% welcome privilege on eligible signature fragrances.',
    type: 'percentage',
    value: 10,
    minOrderPkr: 3000,
    usageCount: 3,
    usageLimit: 100,
    expiresAt: '2026-12-31',
    isActive: true,
  },
  {
    id: 'coup-auremist200',
    code: 'AUREMIST200',
    description: 'Flat Rs. 200 boutique privilege across all bottle sizes.',
    type: 'fixed',
    value: 200,
    minOrderPkr: 2500,
    usageCount: 3,
    usageLimit: 50,
    expiresAt: '2026-12-31',
    isActive: true,
  },
];

export const INITIAL_STORE_SETTINGS: AdminStoreSettings = {
  storeName: 'AUREMIST PERFUMERY',
  tagline: 'Find the notes that feel like you.',
  supportEmail: '',
  supportPhone: '',
  atelierAddress: '',
  currencyLabel: 'PKR (Rs.)',
  walletRecipientNumber: '',
  walletInstructions: '',
  codEnabled: true,
  easypaisaEnabled: true,
  jazzcashEnabled: true,
  lowStockThreshold: LOW_STOCK_THRESHOLD,
  deliveryZones: DEFAULT_DELIVERY_ZONES,
};

export interface LowStockVariantEntry {
  productId: string;
  productName: string;
  size: BottleSize;
  sku: string;
  price: number;
  stockCount: number;
}

export function getLowStockVariantsFromProducts(
  products: AdminProductRecord[],
  threshold = LOW_STOCK_THRESHOLD,
): LowStockVariantEntry[] {
  const rows: LowStockVariantEntry[] = [];
  for (const product of products) {
    for (const variant of product.variants) {
      if (variant.stockCount <= threshold) {
        rows.push({
          productId: product.id,
          productName: product.name,
          size: variant.size,
          sku: variant.sku,
          price: variant.price,
          stockCount: variant.stockCount,
        });
      }
    }
  }
  return rows.sort((a, b) => a.stockCount - b.stockCount);
}

export interface AdminOverviewMetrics {
  totalOrders: number;
  totalSalesRevenue: number;
  averageOrderValue: number;
  awaitingVerificationCount: number;
  processingCount: number;
  lowStockCount: number;
}

export function computeAdminOverviewMetrics(
  orders: AdminOrderRecord[],
  products: AdminProductRecord[],
  lowStockThreshold = LOW_STOCK_THRESHOLD,
): AdminOverviewMetrics {
  const activeOrders = orders.filter((o) => o.orderStatus !== 'cancelled');
  const totalSalesRevenue = activeOrders.reduce(
    (sum, o) => sum + o.grandTotal,
    0,
  );
  const averageOrderValue =
    activeOrders.length > 0
      ? Math.round(totalSalesRevenue / activeOrders.length)
      : 0;
  const awaitingVerificationCount = orders.filter(
    (o) => o.paymentStatus === 'awaiting_verification',
  ).length;
  const processingCount = orders.filter(
    (o) => o.orderStatus === 'processing' || o.orderStatus === 'packed',
  ).length;
  const lowStockCount = getLowStockVariantsFromProducts(
    products,
    lowStockThreshold,
  ).length;

  return {
    totalOrders: orders.length,
    totalSalesRevenue,
    averageOrderValue,
    awaitingVerificationCount,
    processingCount,
    lowStockCount,
  };
}

export interface SalesChartBucket {
  key: string;
  label: string;
  revenue: number;
  orderCount: number;
}

export function buildSalesChartSeries(
  orders: AdminOrderRecord[],
  range: SalesRangeKey,
): SalesChartBucket[] {
  const nowMs = Date.now();
  const days = range === '7d' ? 7 : range === '14d' ? 14 : 30;
  const cutoffMs = nowMs - days * 24 * 60 * 60 * 1000;

  const filtered = orders.filter((o) => {
    if (o.orderStatus === 'cancelled') return false;
    const t = new Date(o.createdAt).getTime();
    return t >= cutoffMs && t <= nowMs;
  });

  const bucketCount = range === '7d' ? 7 : range === '14d' ? 7 : 6;
  const stepDays = days / bucketCount;
  const buckets: SalesChartBucket[] = [];

  for (let i = 0; i < bucketCount; i++) {
    const startMs = cutoffMs + i * stepDays * 24 * 60 * 60 * 1000;
    const endMs = cutoffMs + (i + 1) * stepDays * 24 * 60 * 60 * 1000;
    const bucketEndDate = new Date(endMs);
    const label = new Intl.DateTimeFormat('en-PK', {
      day: '2-digit',
      month: 'short',
    }).format(bucketEndDate);

    const matching = filtered.filter((o) => {
      const t = new Date(o.createdAt).getTime();
      return t > startMs && t <= endMs;
    });

    buckets.push({
      key: `${range}-${i}`,
      label,
      revenue: matching.reduce((sum, o) => sum + o.grandTotal, 0),
      orderCount: matching.length,
    });
  }

  return buckets;
}

export function buildOrderStatusDistribution(orders: AdminOrderRecord[]): Array<{
  status: AdminOrderStatus;
  label: string;
  count: number;
  percent: number;
}> {
  const statuses: AdminOrderStatus[] = [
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
  ];

  const total = Math.max(orders.length, 1);

  return statuses
    .map((status) => {
      const count = orders.filter((o) => o.orderStatus === status).length;
      return {
        status,
        label: ORDER_STATUS_META[status].label,
        count,
        percent: Math.round((count / total) * 100),
      };
    })
    .filter((entry) => entry.count > 0);
}
