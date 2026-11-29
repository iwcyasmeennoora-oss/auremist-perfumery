import {
  AdminDeliveryZoneSetting,
  AdminStoreSettings,
} from '../types/admin';
import { DeliveryZoneOption } from '../types/perfume';

export const PAKISTAN_PROVINCES = [
  'Punjab',
  'Sindh',
  'Islamabad Capital Territory',
  'Khyber Pakhtunkhwa',
  'Balochistan',
  'Azad Jammu & Kashmir',
  'Gilgit-Baltistan',
] as const;

export interface PublicStoreConfig {
  storeName: string;
  tagline: string;
  supportEmail: string;
  supportPhone: string;
  atelierAddress: string;
  currencyLabel: string;
  walletRecipientNumber: string;
  walletInstructions: string;
  codEnabled: boolean;
  easypaisaEnabled: boolean;
  jazzcashEnabled: boolean;
}

export const DEFAULT_PUBLIC_STORE_CONFIG: PublicStoreConfig = {
  storeName: 'AUREMIST PERFUMERY',
  tagline: 'Find the notes that feel like you.',
  supportEmail: 'concierge@auremist.com',
  supportPhone: '+92 300 000 0000',
  atelierAddress: '24 Clifton Atelier, Karachi',
  currencyLabel: 'PKR (Rs.)',
  walletRecipientNumber: '+92 321 577 2078',
  walletInstructions:
    'Transfer exact PKR total to the official wallet account above and upload your payment confirmation screenshot before submitting your order.',
  codEnabled: true,
  easypaisaEnabled: true,
  jazzcashEnabled: true,
};

export const DEFAULT_DELIVERY_ZONES: AdminDeliveryZoneSetting[] = [
  {
    id: 'zone-lahore-urban',
    name: 'Lahore Urban Courier',
    region: 'Lahore, Punjab',
    feePkr: 200,
    estimatedWindow: '1–2 business days',
    active: true,
  },
  {
    id: 'zone-karachi-metro',
    name: 'Karachi Metro Express',
    region: 'Karachi, Sindh',
    feePkr: 250,
    estimatedWindow: '1–2 business days',
    active: true,
  },
  {
    id: 'zone-islamabad-rawalpindi',
    name: 'Islamabad / Rawalpindi Courier',
    region: 'Islamabad & Rawalpindi',
    feePkr: 250,
    estimatedWindow: '1–2 business days',
    active: true,
  },
  {
    id: 'zone-nationwide-standard',
    name: 'Nationwide Standard Courier',
    region: 'All Other Cities Across Pakistan',
    feePkr: 350,
    estimatedWindow: '3–5 business days',
    active: true,
  },
];

function inferZoneMetadata(
  zone: AdminDeliveryZoneSetting,
): Pick<
  DeliveryZoneOption,
  'supportedProvinces' | 'priorityCities' | 'isNationwideFallback'
> {
  const id = zone.id.toLowerCase();
  const haystack = `${zone.name} ${zone.region}`.toLowerCase();

  if (id === 'zone-lahore-urban' || haystack.includes('lahore')) {
    return {
      supportedProvinces: ['Punjab'],
      priorityCities: ['lahore'],
      isNationwideFallback: false,
    };
  }
  if (id === 'zone-karachi-metro' || haystack.includes('karachi')) {
    return {
      supportedProvinces: ['Sindh'],
      priorityCities: ['karachi'],
      isNationwideFallback: false,
    };
  }
  if (
    id === 'zone-islamabad-rawalpindi' ||
    haystack.includes('islamabad') ||
    haystack.includes('rawalpindi')
  ) {
    return {
      supportedProvinces: ['Islamabad Capital Territory', 'Punjab'],
      priorityCities: ['islamabad', 'rawalpindi'],
      isNationwideFallback: false,
    };
  }
  if (
    id === 'zone-nationwide-standard' ||
    haystack.includes('nationwide') ||
    haystack.includes('pakistan') ||
    haystack.includes('all cities')
  ) {
    return {
      supportedProvinces: [...PAKISTAN_PROVINCES],
      priorityCities: [],
      isNationwideFallback: true,
    };
  }

  return {
    supportedProvinces: [...PAKISTAN_PROVINCES],
    priorityCities: [],
    isNationwideFallback: false,
  };
}

export function mapAdminZonesToOptions(
  zones: AdminDeliveryZoneSetting[],
): DeliveryZoneOption[] {
  return zones
    .filter(
      (z) =>
        z.active &&
        Number.isFinite(z.feePkr) &&
        z.feePkr >= 0 &&
        z.name.trim().length > 0,
    )
    .map((z) => ({
      id: z.id,
      name: z.name.trim(),
      region: z.region.trim(),
      fee: Math.round(z.feePkr),
      estimatedWindow: z.estimatedWindow.trim() || undefined,
      ...inferZoneMetadata(z),
    }));
}

let liveServerDeliveryZones: DeliveryZoneOption[] | null = null;
let livePublicStoreConfig: PublicStoreConfig = { ...DEFAULT_PUBLIC_STORE_CONFIG };

export function setServerDeliveryZones(zones: DeliveryZoneOption[] | null): void {
  liveServerDeliveryZones = zones && zones.length > 0 ? zones : null;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('auremist:delivery-zones-updated'));
  }
}

export function setServerStoreConfig(
  config: Partial<PublicStoreConfig> | AdminStoreSettings | null,
): void {
  if (!config) return;
  livePublicStoreConfig = {
    storeName:
      config.storeName && config.storeName.trim()
        ? config.storeName.trim()
        : DEFAULT_PUBLIC_STORE_CONFIG.storeName,
    tagline:
      config.tagline && config.tagline.trim()
        ? config.tagline.trim()
        : DEFAULT_PUBLIC_STORE_CONFIG.tagline,
    supportEmail:
      config.supportEmail && config.supportEmail.trim()
        ? config.supportEmail.trim()
        : DEFAULT_PUBLIC_STORE_CONFIG.supportEmail,
    supportPhone:
      config.supportPhone && config.supportPhone.trim()
        ? config.supportPhone.trim()
        : DEFAULT_PUBLIC_STORE_CONFIG.supportPhone,
    atelierAddress:
      config.atelierAddress && config.atelierAddress.trim()
        ? config.atelierAddress.trim()
        : DEFAULT_PUBLIC_STORE_CONFIG.atelierAddress,
    currencyLabel:
      config.currencyLabel && config.currencyLabel.trim()
        ? config.currencyLabel.trim()
        : DEFAULT_PUBLIC_STORE_CONFIG.currencyLabel,
    walletRecipientNumber:
      config.walletRecipientNumber && config.walletRecipientNumber.trim()
        ? config.walletRecipientNumber.trim()
        : DEFAULT_PUBLIC_STORE_CONFIG.walletRecipientNumber,
    walletInstructions:
      config.walletInstructions && config.walletInstructions.trim()
        ? config.walletInstructions.trim()
        : DEFAULT_PUBLIC_STORE_CONFIG.walletInstructions,
    codEnabled: config.codEnabled !== false,
    easypaisaEnabled: config.easypaisaEnabled !== false,
    jazzcashEnabled: config.jazzcashEnabled !== false,
  };
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('auremist:store-config-updated'));
  }
}

export function getPublicStoreConfig(): PublicStoreConfig {
  return livePublicStoreConfig;
}

export function getActiveDeliveryZones(): DeliveryZoneOption[] {
  return liveServerDeliveryZones && liveServerDeliveryZones.length > 0
    ? liveServerDeliveryZones
    : mapAdminZonesToOptions(DEFAULT_DELIVERY_ZONES);
}

export function isCountrySupportedForDelivery(country: string): boolean {
  const normalized = country.trim().toLowerCase();
  return normalized === 'pakistan' || normalized === 'pk';
}

export function isProvinceSupportedForDelivery(province: string): boolean {
  const normalized = province.trim().toLowerCase();
  return PAKISTAN_PROVINCES.some((p) => p.toLowerCase() === normalized);
}

export function isZoneCompatibleWithAddress(
  address: { country: string; province: string; city: string },
  zone: DeliveryZoneOption,
): { compatible: boolean; reason?: string } {
  const country = address.country.trim();
  const province = address.province.trim();
  const city = address.city.trim().toLowerCase();

  if (!country || !province || !city) {
    return {
      compatible: false,
      reason:
        'Please select your province and enter your delivery city to calculate shipping charges.',
    };
  }

  if (!isCountrySupportedForDelivery(country)) {
    return {
      compatible: false,
      reason:
        'We currently deliver within Pakistan only. Please enter a supported delivery country.',
    };
  }

  if (!isProvinceSupportedForDelivery(province)) {
    return {
      compatible: false,
      reason: 'Please select a valid supported province or territory.',
    };
  }

  if (zone.priorityCities && zone.priorityCities.length > 0) {
    const cityMatches = zone.priorityCities.some(
      (targetCity) =>
        city === targetCity ||
        city.startsWith(`${targetCity} `) ||
        city.includes(targetCity),
    );
    if (!cityMatches) {
      return {
        compatible: false,
        reason: `${zone.name} applies to ${zone.region}. Select a delivery zone covering ${address.city.trim()}.`,
      };
    }
  }

  if (zone.supportedProvinces && zone.supportedProvinces.length > 0) {
    const provMatches = zone.supportedProvinces.some(
      (p) => p.toLowerCase() === province.toLowerCase(),
    );
    if (!provMatches) {
      return {
        compatible: false,
        reason: `${zone.name} does not cover ${province}. Please choose an eligible delivery zone.`,
      };
    }
  }

  return { compatible: true };
}

export interface DeliveryLocationResolution {
  status:
    | 'missing_location'
    | 'unsupported_location'
    | 'no_zones_configured'
    | 'matched';
  recommendedZone: DeliveryZoneOption | null;
  eligibleZones: DeliveryZoneOption[];
  message?: string;
}

export function resolveDeliveryForAddress(
  address: { country: string; province: string; city: string },
  zones: DeliveryZoneOption[],
): DeliveryLocationResolution {
  const country = address.country.trim();
  const province = address.province.trim();
  const city = address.city.trim();

  if (!country || !province || !city) {
    return {
      status: 'missing_location',
      recommendedZone: null,
      eligibleZones: [],
      message:
        'Enter your country, province, and city to calculate exact courier charges.',
    };
  }

  if (!isCountrySupportedForDelivery(country)) {
    return {
      status: 'unsupported_location',
      recommendedZone: null,
      eligibleZones: [],
      message:
        'Delivery is currently supported within Pakistan only. Please enter a valid Pakistan delivery address.',
    };
  }

  if (!isProvinceSupportedForDelivery(province)) {
    return {
      status: 'unsupported_location',
      recommendedZone: null,
      eligibleZones: [],
      message: 'Please select a valid province or state for delivery.',
    };
  }

  if (zones.length === 0) {
    return {
      status: 'no_zones_configured',
      recommendedZone: null,
      eligibleZones: [],
      message:
        'No active delivery zones are currently enabled in store settings. Shipping charges cannot be assumed free.',
    };
  }

  const eligibleZones = zones.filter(
    (z) => isZoneCompatibleWithAddress(address, z).compatible,
  );

  if (eligibleZones.length === 0) {
    return {
      status: 'unsupported_location',
      recommendedZone: null,
      eligibleZones: [],
      message: `No configured delivery zone covers ${city}, ${province}. Please choose another supported city or update store delivery zones.`,
    };
  }

  const cityNormalized = city.toLowerCase();
  const citySpecificMatch = eligibleZones.find(
    (z) =>
      z.priorityCities &&
      z.priorityCities.some(
        (c) =>
          cityNormalized === c ||
          cityNormalized.startsWith(`${c} `) ||
          cityNormalized.includes(c),
      ),
  );

  const customMatch = eligibleZones.find(
    (z) =>
      !z.isNationwideFallback &&
      (z.region.toLowerCase().includes(cityNormalized) ||
        z.name.toLowerCase().includes(cityNormalized)),
  );

  const recommendedZone =
    citySpecificMatch ?? customMatch ?? eligibleZones[0] ?? null;

  return {
    status: 'matched',
    recommendedZone,
    eligibleZones,
  };
}
