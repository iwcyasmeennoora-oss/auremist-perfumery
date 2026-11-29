import { ALL_PERFUMES } from '../data/fragrances';
import {
  AudienceCategory,
  BottleSize,
  BottleVariant,
  ConcentrationType,
  DeliveryZoneOption,
  FragranceCategory,
  FragranceFamily,
  PerfumeProduct,
  ProductLabel,
} from '../types/perfume';
import {
  PublicStoreConfig,
  setServerDeliveryZones,
  setServerStoreConfig,
} from './shipping';

interface ApiCatalogProduct {
  id: string;
  slug: string;
  name: string;
  subtitle: string;
  description: string;
  full_description: string | null;
  category: string;
  audience_category: string;
  fragrance_family: string;
  concentration: string;
  concentration_percent: string;
  label: string;
  default_size: string;
  price_pkr: number;
  original_price_pkr: number | null;
  in_stock: boolean;
  featured_rank: number;
  newest_rank: number;
  image_url?: string | null;
  top_notes?: string | null;
  heart_notes?: string | null;
  base_notes?: string | null;
}

interface ApiCatalogVariant {
  product_id: string;
  bottle_size: BottleSize;
  sku: string;
  price_pkr: number;
  original_price_pkr: number | null;
  stock_count: number;
}

interface ApiDeliveryZone {
  id: string;
  name: string;
  region: string;
  fee_pkr: number;
  estimated_window: string | null;
  supported_provinces: string[] | null;
  priority_cities: string[] | null;
  is_nationwide_fallback: boolean;
}

interface ApiCategory {
  id: string;
  name: string;
  slug: string;
  description: string;
  is_active: boolean;
  display_order: number;
}

interface ApiCatalogResponse {
  ok: boolean;
  configured: boolean;
  products: ApiCatalogProduct[];
  variants: ApiCatalogVariant[];
  deliveryZones: ApiDeliveryZone[];
  categories?: ApiCategory[];
  storeConfig?: Partial<PublicStoreConfig> | null;
}

const DEFAULT_PRODUCT_IMAGE =
  'https://images.unsplash.com/photo-1594035910387-fea47794261f?auto=format&fit=crop&w=900&q=85';

function coerceAudience(raw: string): AudienceCategory {
  if (raw === 'Men' || raw === 'Women' || raw === 'Unisex') return raw;
  return 'Unisex';
}

function coerceFamily(raw: string): FragranceFamily {
  if (
    raw === 'Woody' ||
    raw === 'Floral' ||
    raw === 'Fresh' ||
    raw === 'Oud' ||
    raw === 'Amber' ||
    raw === 'Citrus'
  ) {
    return raw;
  }
  return 'Woody';
}

function coerceCategory(raw: string): Exclude<FragranceCategory, 'All'> {
  if (
    raw === 'Woody & Oud' ||
    raw === 'Floral' ||
    raw === 'Amber & Spice' ||
    raw === 'Fresh Botanicals'
  ) {
    return raw;
  }
  return 'Woody & Oud';
}

function coerceConcentration(raw: string): ConcentrationType {
  if (
    raw === 'Eau de Parfum' ||
    raw === 'Extrait de Parfum' ||
    raw === 'Eau de Toilette'
  ) {
    return raw;
  }
  return 'Extrait de Parfum';
}

function coerceLabel(raw: string): ProductLabel {
  if (raw === 'Best Seller' || raw === 'New' || raw === 'Signature') {
    return raw;
  }
  return 'Signature';
}

function buildNewPerfumeFromDb(
  dbProd: ApiCatalogProduct,
  variants: BottleVariant[],
): PerfumeProduct {
  const image =
    (typeof dbProd.image_url === 'string' && dbProd.image_url.trim()) ||
    DEFAULT_PRODUCT_IMAGE;
  const topNotes =
    (typeof dbProd.top_notes === 'string' && dbProd.top_notes.trim()) ||
    'Bergamot, Saffron';
  const heartNotes =
    (typeof dbProd.heart_notes === 'string' && dbProd.heart_notes.trim()) ||
    'Damask Rose, Cedarwood';
  const baseNotes =
    (typeof dbProd.base_notes === 'string' && dbProd.base_notes.trim()) ||
    'Aged Oud, Sandalwood, Amber';

  const noteTags = [topNotes, heartNotes, baseNotes]
    .join(',')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 6);

  const defaultSize: BottleSize =
    dbProd.default_size === '30ml' ||
    dbProd.default_size === '50ml' ||
    dbProd.default_size === '100ml'
      ? dbProd.default_size
      : variants[variants.length - 1]?.size ?? '100ml';

  const hasAnyStock = variants.some((v) => v.stockCount > 0);
  const audienceCategory = coerceAudience(dbProd.audience_category);

  return {
    id: dbProd.id,
    slug: dbProd.slug || dbProd.id,
    name: dbProd.name,
    subtitle: dbProd.subtitle || 'Luxury Extrait Creation',
    category: coerceCategory(dbProd.category),
    audienceCategory,
    fragranceFamily: coerceFamily(dbProd.fragrance_family),
    concentration: coerceConcentration(dbProd.concentration),
    concentrationPercent: dbProd.concentration_percent || '26% Extrait',
    label: coerceLabel(dbProd.label),
    notes: noteTags.length > 0 ? noteTags : [topNotes, heartNotes, baseNotes],
    pyramid: {
      top: topNotes,
      heart: heartNotes,
      base: baseNotes,
    },
    fragranceProfile: {
      longevity: '10–14 Hours',
      projection: 'Moderate to Strong',
      season: 'All Seasons',
      occasion: 'Day & Evening Atelier',
      intendedAudience: audienceCategory,
    },
    price: Number.isFinite(dbProd.price_pkr)
      ? dbProd.price_pkr
      : variants[variants.length - 1]?.price ?? 4500,
    originalPrice:
      dbProd.original_price_pkr !== null
        ? dbProd.original_price_pkr
        : undefined,
    defaultSize,
    variants:
      variants.length > 0
        ? variants
        : [
            {
              size: defaultSize,
              price: Number.isFinite(dbProd.price_pkr) ? dbProd.price_pkr : 4500,
              sku: `AUR-${dbProd.id.slice(0, 4).toUpperCase()}-100`,
              stockCount: dbProd.in_stock ? 10 : 0,
            },
          ],
    inStock: Boolean(dbProd.in_stock && hasAnyStock),
    featuredRank: dbProd.featured_rank ?? 50,
    newestRank: dbProd.newest_rank ?? 1,
    image,
    gallery: [
      {
        src: image,
        alt: `${dbProd.name} luxury perfume flacon`,
        caption: `${dbProd.name} — Signature Bottle`,
      },
    ],
    description: dbProd.description || dbProd.subtitle,
    fullDescription: dbProd.full_description ?? undefined,
  };
}

export async function fetchLiveCatalogAndZones(): Promise<{
  products: PerfumeProduct[];
  deliveryZones: DeliveryZoneOption[] | null;
  categories: string[];
  storeConfig: Partial<PublicStoreConfig> | null;
}> {
  try {
    const response = await fetch('/api/catalog', {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      return {
        products: ALL_PERFUMES,
        deliveryZones: null,
        categories: [],
        storeConfig: null,
      };
    }

    const data = (await response.json()) as ApiCatalogResponse;

    if (data.storeConfig) {
      setServerStoreConfig(data.storeConfig);
    }

    let mappedZones: DeliveryZoneOption[] | null = null;
    if (Array.isArray(data.deliveryZones) && data.deliveryZones.length > 0) {
      mappedZones = data.deliveryZones.map((z) => ({
        id: z.id,
        name: z.name,
        region: z.region,
        fee: Math.round(z.fee_pkr),
        estimatedWindow: z.estimated_window ?? undefined,
        supportedProvinces: z.supported_provinces ?? undefined,
        priorityCities: z.priority_cities ?? undefined,
        isNationwideFallback: Boolean(z.is_nationwide_fallback),
      }));
      setServerDeliveryZones(mappedZones);
    }

    const activeCategories = Array.isArray(data.categories)
      ? data.categories
          .filter((c) => c.is_active !== false && c.name)
          .map((c) => c.name.trim())
      : [];

    if (!data.ok || !Array.isArray(data.products) || data.products.length === 0) {
      return {
        products: ALL_PERFUMES,
        deliveryZones: mappedZones,
        categories: activeCategories,
        storeConfig: data.storeConfig ?? null,
      };
    }

    const baseMap = new Map(ALL_PERFUMES.map((p) => [p.id, p]));
    const dbVariantsByProduct = new Map<string, BottleVariant[]>();

    for (const v of data.variants ?? []) {
      const list = dbVariantsByProduct.get(v.product_id) ?? [];
      list.push({
        size: v.bottle_size,
        price: v.price_pkr,
        originalPrice:
          v.original_price_pkr !== null ? v.original_price_pkr : undefined,
        sku: v.sku,
        stockCount: v.stock_count,
      });
      dbVariantsByProduct.set(v.product_id, list);
    }

    const sizeOrder: Record<BottleSize, number> = {
      '30ml': 1,
      '50ml': 2,
      '100ml': 3,
    };

    const mergedProducts: PerfumeProduct[] = data.products.map((dbProd) => {
      const dbVariants = dbVariantsByProduct.get(dbProd.id);
      const base = baseMap.get(dbProd.id);

      const variants =
        dbVariants && dbVariants.length > 0
          ? [...dbVariants].sort(
              (a, b) => (sizeOrder[a.size] ?? 9) - (sizeOrder[b.size] ?? 9),
            )
          : base?.variants ?? [];

      if (!base) {
        return buildNewPerfumeFromDb(dbProd, variants);
      }

      const hasAnyStock = variants.some((v) => v.stockCount > 0);
      const customImage =
        typeof dbProd.image_url === 'string' && dbProd.image_url.trim()
          ? dbProd.image_url.trim()
          : base.image;

      return {
        ...base,
        name: dbProd.name || base.name,
        subtitle: dbProd.subtitle || base.subtitle,
        description: dbProd.description || base.description,
        fullDescription: dbProd.full_description ?? base.fullDescription,
        category: coerceCategory(dbProd.category || base.category),
        audienceCategory: coerceAudience(
          dbProd.audience_category || base.audienceCategory,
        ),
        fragranceFamily: coerceFamily(
          dbProd.fragrance_family || base.fragranceFamily,
        ),
        concentration: coerceConcentration(
          dbProd.concentration || base.concentration,
        ),
        price: Number.isFinite(dbProd.price_pkr) ? dbProd.price_pkr : base.price,
        originalPrice:
          dbProd.original_price_pkr !== null
            ? dbProd.original_price_pkr
            : base.originalPrice,
        image: customImage,
        pyramid: {
          top:
            typeof dbProd.top_notes === 'string' && dbProd.top_notes.trim()
              ? dbProd.top_notes.trim()
              : base.pyramid.top,
          heart:
            typeof dbProd.heart_notes === 'string' && dbProd.heart_notes.trim()
              ? dbProd.heart_notes.trim()
              : base.pyramid.heart,
          base:
            typeof dbProd.base_notes === 'string' && dbProd.base_notes.trim()
              ? dbProd.base_notes.trim()
              : base.pyramid.base,
        },
        inStock: Boolean(dbProd.in_stock && hasAnyStock),
        featuredRank: dbProd.featured_rank ?? base.featuredRank,
        newestRank: dbProd.newest_rank ?? base.newestRank,
        variants,
      };
    });

    return {
      products: mergedProducts,
      deliveryZones: mappedZones,
      categories: activeCategories,
      storeConfig: data.storeConfig ?? null,
    };
  } catch {
    return {
      products: ALL_PERFUMES,
      deliveryZones: null,
      categories: [],
      storeConfig: null,
    };
  }
}
