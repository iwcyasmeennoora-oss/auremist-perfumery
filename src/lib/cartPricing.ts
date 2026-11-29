import { ALL_PERFUMES, formatPrice } from '../data/fragrances';
import {
  AppliedCoupon,
  BottleSize,
  CartItem,
  PerfumeProduct,
} from '../types/perfume';

const GUEST_CART_STORAGE_KEY = 'auremist_guest_cart_v1';

export interface CouponValidationResult {
  ok: boolean;
  verified: boolean;
  coupon?: AppliedCoupon;
  message: string;
}

export async function validateCouponOnServer(
  rawCode: string,
  itemSubtotal: number,
  currentCoupon: AppliedCoupon | null,
): Promise<CouponValidationResult> {
  const normalized = rawCode.trim().toUpperCase();

  if (!normalized) {
    return {
      ok: false,
      verified: false,
      message: 'Please enter a coupon code before applying.',
    };
  }

  if (!/^[A-Z0-9_-]{3,24}$/.test(normalized)) {
    return {
      ok: false,
      verified: false,
      message:
        'Coupon codes may only contain 3–24 letters, numbers, hyphens, or underscores.',
    };
  }

  if (currentCoupon && currentCoupon.code === normalized) {
    return {
      ok: false,
      verified: false,
      message: `Code ${normalized} is already applied to your shopping bag.`,
    };
  }

  if (currentCoupon && currentCoupon.code !== normalized) {
    return {
      ok: false,
      verified: false,
      message: `Only one coupon may be applied at a time. Remove ${currentCoupon.code} first.`,
    };
  }

  try {
    const response = await fetch('/api/coupons/validate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ code: normalized, itemSubtotal }),
    });

    const data = (await response.json()) as {
      ok?: boolean;
      coupon?: AppliedCoupon | null;
      message?: string;
    };

    if (!response.ok || !data.ok || !data.coupon) {
      return {
        ok: false,
        verified: false,
        message:
          data.message || `Coupon code "${normalized}" could not be applied.`,
      };
    }

    const coupon = data.coupon;
    return {
      ok: true,
      verified: true,
      coupon,
      message:
        coupon.type === 'percentage'
          ? `Promotional privilege ${coupon.code} applied (${coupon.value}% off your subtotal).`
          : `Promotional privilege ${coupon.code} applied (${formatPrice(coupon.value)} off your subtotal).`,
    };
  } catch {
    return {
      ok: false,
      verified: false,
      message:
        'Unable to reach the server to verify this coupon code right now.',
    };
  }
}

export function getVariantStockCount(
  product: PerfumeProduct,
  size: BottleSize,
): number {
  if (!product.inStock) return 0;
  const variant = product.variants.find((v) => v.size === size);
  return variant ? variant.stockCount : 0;
}

export interface CartTotals {
  itemSubtotal: number;
  discountAmount: number;
  grandTotal: number;
}

export function calculateCartTotals(
  items: CartItem[],
  appliedCoupon: AppliedCoupon | null,
): CartTotals {
  const itemSubtotal = items.reduce((sum, item) => {
    const unit =
      Number.isFinite(item.unitPrice) && item.unitPrice >= 0
        ? item.unitPrice
        : 0;
    const qty =
      Number.isFinite(item.quantity) && item.quantity > 0
        ? Math.floor(item.quantity)
        : 0;
    return sum + unit * qty;
  }, 0);

  if (itemSubtotal <= 0 || !appliedCoupon) {
    return {
      itemSubtotal,
      discountAmount: 0,
      grandTotal: itemSubtotal,
    };
  }

  const couponVal =
    Number.isFinite(appliedCoupon.value) && appliedCoupon.value > 0
      ? appliedCoupon.value
      : 0;

  const rawDiscount =
    appliedCoupon.type === 'percentage'
      ? Math.round((itemSubtotal * couponVal) / 100)
      : Math.round(couponVal);

  const discountAmount = Math.min(itemSubtotal, Math.max(0, rawDiscount));
  const grandTotal = Math.max(0, itemSubtotal - discountAmount);

  return {
    itemSubtotal,
    discountAmount,
    grandTotal,
  };
}

interface StoredCartEntry {
  productId: string;
  size: BottleSize;
  quantity: number;
}

interface StoredGuestCart {
  items: StoredCartEntry[];
  giftWrap: boolean;
  couponCode: string | null;
}

export interface HydratedGuestCart {
  items: CartItem[];
  giftWrap: boolean;
  appliedCoupon: AppliedCoupon | null;
  storedCouponCode: string | null;
}

export function hydrateStoredCartEntries(
  products: PerfumeProduct[],
  entries: StoredCartEntry[],
): CartItem[] {
  const hydratedItems: CartItem[] = [];
  for (const entry of entries) {
    const product = products.find((p) => p.id === entry.productId);
    if (!product || !product.inStock) continue;

    const variant = product.variants.find((v) => v.size === entry.size);
    if (!variant || variant.stockCount <= 0) continue;

    const safeQty = Math.min(
      variant.stockCount,
      Math.max(1, Math.floor(Number(entry.quantity) || 1)),
    );

    hydratedItems.push({
      product,
      size: variant.size,
      unitPrice: variant.price,
      sku: variant.sku,
      quantity: safeQty,
    });
  }
  return hydratedItems;
}

export function getRawStoredCartEntries(): {
  entries: StoredCartEntry[];
  giftWrap: boolean;
  couponCode: string | null;
} {
  try {
    const raw = window.localStorage.getItem(GUEST_CART_STORAGE_KEY);
    if (!raw) return { entries: [], giftWrap: true, couponCode: null };
    const parsed = JSON.parse(raw) as Partial<StoredGuestCart>;
    return {
      entries: Array.isArray(parsed.items) ? parsed.items : [],
      giftWrap: typeof parsed.giftWrap === 'boolean' ? parsed.giftWrap : true,
      couponCode:
        typeof parsed.couponCode === 'string' && parsed.couponCode.trim()
          ? parsed.couponCode.trim().toUpperCase()
          : null,
    };
  } catch {
    return { entries: [], giftWrap: true, couponCode: null };
  }
}

export function loadGuestCart(): HydratedGuestCart {
  const { entries, giftWrap, couponCode } = getRawStoredCartEntries();
  return {
    items: hydrateStoredCartEntries(ALL_PERFUMES, entries),
    giftWrap,
    appliedCoupon: null,
    storedCouponCode: couponCode,
  };
}

export function saveGuestCart(
  items: CartItem[],
  giftWrap: boolean,
  appliedCoupon: AppliedCoupon | null,
): void {
  try {
    const payload: StoredGuestCart = {
      items: items.map((item) => ({
        productId: item.product.id,
        size: item.size,
        quantity: item.quantity,
      })),
      giftWrap,
      couponCode: appliedCoupon ? appliedCoupon.code : null,
    };
    window.localStorage.setItem(
      GUEST_CART_STORAGE_KEY,
      JSON.stringify(payload),
    );
  } catch {
    // Ignore storage quota or private browsing errors gracefully
  }
}
