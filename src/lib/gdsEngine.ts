import type { GdsFlightOffer, GdsProvider } from '../types/crm.ts';

export interface AirportInfo {
  code: string;
  city: string;
  country: string;
}

export const AIRPORT_DIRECTORY: Record<string, AirportInfo> = {
  TAS: { code: 'TAS', city: 'Toshkent', country: 'O‘zbekiston' },
  SKD: { code: 'SKD', city: 'Samarqand', country: 'O‘zbekiston' },
  BHK: { code: 'BHK', city: 'Buxoro', country: 'O‘zbekiston' },
  FEG: { code: 'FEG', city: 'Farg‘ona', country: 'O‘zbekiston' },
  UGC: { code: 'UGC', city: 'Urganch', country: 'O‘zbekiston' },
  NMA: { code: 'NMA', city: 'Namangan', country: 'O‘zbekiston' },
  NCU: { code: 'NCU', city: 'Nukus', country: 'O‘zbekiston' },
  IST: { code: 'IST', city: 'Istanbul', country: 'Turkiya' },
  SAW: { code: 'SAW', city: 'Istanbul (Sabiha)', country: 'Turkiya' },
  AYT: { code: 'AYT', city: 'Antaliya', country: 'Turkiya' },
  DXB: { code: 'DXB', city: 'Dubay', country: 'BAA' },
  SHJ: { code: 'SHJ', city: 'Sharja', country: 'BAA' },
  AUH: { code: 'AUH', city: 'Abu-Dabi', country: 'BAA' },
  DOH: { code: 'DOH', city: 'Doha', country: 'Qatar' },
  JED: { code: 'JED', city: 'Jidda', country: 'Saudiya Arabistoni' },
  MED: { code: 'MED', city: 'Madina', country: 'Saudiya Arabistoni' },
  RUH: { code: 'RUH', city: 'Ar-Riyod', country: 'Saudiya Arabistoni' },
  MOW: { code: 'MOW', city: 'Moskva', country: 'Rossiya' },
  SVO: { code: 'SVO', city: 'Moskva (Sheremetyevo)', country: 'Rossiya' },
  VKO: { code: 'VKO', city: 'Moskva (Vnukovo)', country: 'Rossiya' },
  LED: { code: 'LED', city: 'Sankt-Peterburg', country: 'Rossiya' },
  ALA: { code: 'ALA', city: 'Almati', country: 'Qozog‘iston' },
  NQZ: { code: 'NQZ', city: 'Ostona', country: 'Qozog‘iston' },
  FRU: { code: 'FRU', city: 'Bishkek', country: 'Qirg‘iziston' },
  GYD: { code: 'GYD', city: 'Boku', country: 'Ozarbayjon' },
  TBS: { code: 'TBS', city: 'Tbilisi', country: 'Gruziya' },
  LHR: { code: 'LHR', city: 'London', country: 'Buyuk Britaniya' },
  FRA: { code: 'FRA', city: 'Frankfurt', country: 'Germaniya' },
  CDG: { code: 'CDG', city: 'Parij', country: 'Fransiya' },
  ICN: { code: 'ICN', city: 'Seul', country: 'Janubiy Koreya' },
  PEK: { code: 'PEK', city: 'Pekin', country: 'Xitoy' },
  KUL: { code: 'KUL', city: 'Kuala-Lumpur', country: 'Malayziya' },
  BKK: { code: 'BKK', city: 'Bangkok', country: 'Tailand' },
  SSH: { code: 'SSH', city: 'Sharm-el-Shayx', country: 'Misr' },
};

export const GDS_PROVIDER_LABELS: Record<GdsProvider, string> = {
  smart_catalog: 'Smart Avia GDS (Ichki tarif katalogi)',
  amadeus: 'Amadeus Self-Service / Enterprise',
  sabre: 'Sabre Red 360 / REST API',
  travelport: 'Travelport Galileo / Apollo',
  nemo: 'Nemo.travel / AviaGateway',
  custom: 'Maxsus REST GDS Shlyuzi',
};

interface RouteScheduleTemplate {
  airline: string;
  flightNumber: string;
  depTime: string;
  arrTime: string;
  duration: string;
  stops: number;
  baseSupplierUzs: number;
  cabinClass: string;
  baggage: string;
}

const CORRIDOR_SCHEDULES: Record<string, RouteScheduleTemplate[]> = {
  'TAS-IST': [
    {
      airline: 'Uzbekistan Airways',
      flightNumber: 'HY-271',
      depTime: '08:40',
      arrTime: '11:55',
      duration: '5s 15d',
      stops: 0,
      baseSupplierUzs: 4850000,
      cabinClass: 'Ekonom (Flex)',
      baggage: '23 kg + 8 kg qo‘l yuki',
    },
    {
      airline: 'Turkish Airlines',
      flightNumber: 'TK-369',
      depTime: '09:15',
      arrTime: '12:40',
      duration: '5s 25d',
      stops: 0,
      baseSupplierUzs: 5600000,
      cabinClass: 'Ekonom',
      baggage: '30 kg + 8 kg qo‘l yuki',
    },
    {
      airline: 'Qanot Sharq',
      flightNumber: 'HH-551',
      depTime: '14:20',
      arrTime: '17:35',
      duration: '5s 15d',
      stops: 0,
      baseSupplierUzs: 4120000,
      cabinClass: 'Ekonom',
      baggage: '20 kg + 5 kg qo‘l yuki',
    },
    {
      airline: 'Centrum Air',
      flightNumber: 'C6-305',
      depTime: '21:10',
      arrTime: '00:25',
      duration: '5s 15d',
      stops: 0,
      baseSupplierUzs: 3790000,
      cabinClass: 'Ekonom (Light+)',
      baggage: '20 kg + 7 kg qo‘l yuki',
    },
  ],
  'TAS-DXB': [
    {
      airline: 'Uzbekistan Airways',
      flightNumber: 'HY-333',
      depTime: '08:25',
      arrTime: '11:05',
      duration: '3s 40d',
      stops: 0,
      baseSupplierUzs: 3950000,
      cabinClass: 'Ekonom',
      baggage: '23 kg + 8 kg qo‘l yuki',
    },
    {
      airline: 'Flydubai',
      flightNumber: 'FZ-1942',
      depTime: '04:50',
      arrTime: '07:40',
      duration: '3s 50d',
      stops: 0,
      baseSupplierUzs: 3680000,
      cabinClass: 'Value',
      baggage: '20 kg + 7 kg qo‘l yuki',
    },
    {
      airline: 'Centrum Air',
      flightNumber: 'C6-351',
      depTime: '16:15',
      arrTime: '18:55',
      duration: '3s 40d',
      stops: 0,
      baseSupplierUzs: 3340000,
      cabinClass: 'Ekonom',
      baggage: '20 kg + 7 kg qo‘l yuki',
    },
  ],
  'TAS-JED': [
    {
      airline: 'Uzbekistan Airways',
      flightNumber: 'HY-335',
      depTime: '07:50',
      arrTime: '11:10',
      duration: '5s 20d',
      stops: 0,
      baseSupplierUzs: 5450000,
      cabinClass: 'Ekonom (Umra/Ziyorat)',
      baggage: '32 kg + 8 kg qo‘l yuki',
    },
    {
      airline: 'Flynas',
      flightNumber: 'XY-622',
      depTime: '15:30',
      arrTime: '18:55',
      duration: '5s 25d',
      stops: 0,
      baseSupplierUzs: 4980000,
      cabinClass: 'Ekonom',
      baggage: '30 kg + 7 kg qo‘l yuki',
    },
  ],
  'TAS-MOW': [
    {
      airline: 'Uzbekistan Airways',
      flightNumber: 'HY-601',
      depTime: '11:10',
      arrTime: '13:35',
      duration: '4s 25d',
      stops: 0,
      baseSupplierUzs: 3250000,
      cabinClass: 'Ekonom',
      baggage: '23 kg + 8 kg qo‘l yuki',
    },
    {
      airline: 'Aeroflot',
      flightNumber: 'SU-1871',
      depTime: '05:45',
      arrTime: '08:15',
      duration: '4s 30d',
      stops: 0,
      baseSupplierUzs: 3420000,
      cabinClass: 'Ekonom',
      baggage: '23 kg + 10 kg qo‘l yuki',
    },
    {
      airline: 'Qanot Sharq',
      flightNumber: 'HH-701',
      depTime: '19:40',
      arrTime: '22:05',
      duration: '4s 25d',
      stops: 0,
      baseSupplierUzs: 2990000,
      cabinClass: 'Ekonom',
      baggage: '20 kg + 5 kg qo‘l yuki',
    },
  ],
  'TAS-ALA': [
    {
      airline: 'Air Astana',
      flightNumber: 'KC-128',
      depTime: '13:45',
      arrTime: '15:20',
      duration: '1s 35d',
      stops: 0,
      baseSupplierUzs: 1850000,
      cabinClass: 'Ekonom',
      baggage: '23 kg + 8 kg qo‘l yuki',
    },
    {
      airline: 'Uzbekistan Airways',
      flightNumber: 'HY-765',
      depTime: '18:05',
      arrTime: '19:40',
      duration: '1s 35d',
      stops: 0,
      baseSupplierUzs: 1720000,
      cabinClass: 'Ekonom',
      baggage: '23 kg + 8 kg qo‘l yuki',
    },
  ],
  'TAS-ICN': [
    {
      airline: 'Uzbekistan Airways',
      flightNumber: 'HY-511',
      depTime: '22:10',
      arrTime: '08:40',
      duration: '6s 30d',
      stops: 0,
      baseSupplierUzs: 6950000,
      cabinClass: 'Ekonom',
      baggage: '2×23 kg + 8 kg qo‘l yuki',
    },
    {
      airline: 'Korean Air',
      flightNumber: 'KE-942',
      depTime: '21:30',
      arrTime: '07:55',
      duration: '6s 25d',
      stops: 0,
      baseSupplierUzs: 7850000,
      cabinClass: 'Ekonom',
      baggage: '2×23 kg + 10 kg qo‘l yuki',
    },
  ],
  'TAS-LHR': [
    {
      airline: 'Uzbekistan Airways',
      flightNumber: 'HY-201',
      depTime: '11:30',
      arrTime: '14:15',
      duration: '7s 45d',
      stops: 0,
      baseSupplierUzs: 7450000,
      cabinClass: 'Ekonom',
      baggage: '23 kg + 8 kg qo‘l yuki',
    },
    {
      airline: 'Turkish Airlines',
      flightNumber: 'TK-369 / TK-1985',
      depTime: '09:15',
      arrTime: '17:20',
      duration: '10s 05d',
      stops: 1,
      baseSupplierUzs: 7900000,
      cabinClass: 'Ekonom (Istanbul orqali)',
      baggage: '30 kg + 8 kg qo‘l yuki',
    },
  ],
  'TAS-AYT': [
    {
      airline: 'Uzbekistan Airways',
      flightNumber: 'HY-3201',
      depTime: '07:30',
      arrTime: '10:50',
      duration: '5s 20d',
      stops: 0,
      baseSupplierUzs: 4450000,
      cabinClass: 'Ekonom',
      baggage: '23 kg + 8 kg qo‘l yuki',
    },
    {
      airline: 'Southwind Airlines',
      flightNumber: '2S-214',
      depTime: '13:15',
      arrTime: '16:40',
      duration: '5s 25d',
      stops: 0,
      baseSupplierUzs: 3980000,
      cabinClass: 'Ekonom',
      baggage: '20 kg + 8 kg qo‘l yuki',
    },
  ],
};

function isPrivateOrLocalHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ipv4Match) {
    const [, a, b] = ipv4Match.map(Number);
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
  }
  if (host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80:')) {
    return true;
  }
  return false;
}

export function validateSafeExternalUrl(rawUrl: string): { valid: boolean; url?: string; error?: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, error: 'URL manzili bo‘sh bo‘lmasligi kerak' };
  }
  try {
    const parsed = new URL(trimmed);
    if (!['https:', 'http:'].includes(parsed.protocol)) {
      return { valid: false, error: 'Faqat https:// yoki http:// protokoli ruxsat etilgan' };
    }
    if (!parsed.hostname || isPrivateOrLocalHostname(parsed.hostname)) {
      return { valid: false, error: 'Mahalliy yoki ichki tarmoq manzillariga ulanish taqiqlangan' };
    }
    return { valid: true, url: parsed.toString() };
  } catch {
    return { valid: false, error: 'Noto‘g‘ri URL formati' };
  }
}

export function normalizeAirportCode(input: string): string {
  const clean = input.trim().toUpperCase();
  const paren = /\(([A-Z]{3})\)/.exec(clean);
  if (paren) return paren[1];
  if (/^[A-Z]{3}$/.test(clean)) return clean;

  const lower = input.trim().toLowerCase();
  for (const [code, info] of Object.entries(AIRPORT_DIRECTORY)) {
    if (info.city.toLowerCase().includes(lower) || lower.includes(info.city.toLowerCase().slice(0, 5))) {
      return code;
    }
  }
  return clean.replace(/[^A-Z]/g, '').slice(0, 3) || 'TAS';
}

export function formatAirportDisplay(code: string): string {
  const upper = normalizeAirportCode(code);
  const info = AIRPORT_DIRECTORY[upper];
  return info ? `${info.city} (${info.code})` : upper;
}

export function sanitizePnrInput(val: string): string {
  return val.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
}

export function applyMarkupPricing(
  supplierCostUzs: number,
  markupPercent = 8,
): { supplierCostUzs: number; recommendedSaleUzs: number; estimatedCommissionUzs: number } {
  const safeCost = Math.max(0, Math.round(supplierCostUzs));
  const safePct = Math.max(0, Math.min(50, Number(markupPercent) || 0));
  const commission = Math.round((safeCost * safePct) / 100 / 1000) * 1000;
  return {
    supplierCostUzs: safeCost,
    recommendedSaleUzs: safeCost + commission,
    estimatedCommissionUzs: commission,
  };
}

export function searchSmartGdsCatalog(params: {
  origin: string;
  destination: string;
  departureDate: string;
  adults?: number;
  markupPercent?: number;
  provider?: string;
}): GdsFlightOffer[] {
  const originCode = normalizeAirportCode(params.origin || 'TAS');
  const destinationCode = normalizeAirportCode(params.destination || 'IST');
  const adults = Math.max(1, Math.min(9, Math.floor(Number(params.adults) || 1)));
  const markupPercent = params.markupPercent ?? 8;
  const departureDate = /^\d{4}-\d{2}-\d{2}$/.test(params.departureDate)
    ? params.departureDate
    : new Date().toISOString().slice(0, 10);

  const forwardKey = `${originCode}-${destinationCode}`;
  const reverseKey = `${destinationCode}-${originCode}`;
  let templates = CORRIDOR_SCHEDULES[forwardKey];

  if (!templates && CORRIDOR_SCHEDULES[reverseKey]) {
    templates = CORRIDOR_SCHEDULES[reverseKey].map((t, idx) => ({
      ...t,
      flightNumber: t.flightNumber.replace(/\d+$/, (n) => String(Number(n) + 1)),
      depTime: idx % 2 === 0 ? '13:30' : '19:15',
      arrTime: idx % 2 === 0 ? '18:45' : '00:25',
    }));
  }

  if (!templates) {
    const domestic =
      AIRPORT_DIRECTORY[originCode]?.country === 'O‘zbekiston' &&
      AIRPORT_DIRECTORY[destinationCode]?.country === 'O‘zbekiston';
    templates = domestic
      ? [
          {
            airline: 'Uzbekistan Airways',
            flightNumber: 'HY-041',
            depTime: '08:15',
            arrTime: '09:20',
            duration: '1s 05d',
            stops: 0,
            baseSupplierUzs: 480000,
            cabinClass: 'Ekonom',
            baggage: '20 kg + 8 kg qo‘l yuki',
          },
          {
            airline: 'Silk Avia',
            flightNumber: 'US-502',
            depTime: '17:30',
            arrTime: '18:40',
            duration: '1s 10d',
            stops: 0,
            baseSupplierUzs: 420000,
            cabinClass: 'Ekonom',
            baggage: '15 kg + 5 kg qo‘l yuki',
          },
        ]
      : [
          {
            airline: 'Uzbekistan Airways',
            flightNumber: 'HY-275',
            depTime: '09:30',
            arrTime: '14:40',
            duration: '5s 10d',
            stops: 0,
            baseSupplierUzs: 4650000,
            cabinClass: 'Ekonom',
            baggage: '23 kg + 8 kg qo‘l yuki',
          },
          {
            airline: 'Turkish Airlines',
            flightNumber: 'TK-371',
            depTime: '14:15',
            arrTime: '20:50',
            duration: '7s 35d',
            stops: 1,
            baseSupplierUzs: 5250000,
            cabinClass: 'Ekonom (Tranzit)',
            baggage: '30 kg + 8 kg qo‘l yuki',
          },
        ];
  }

  const originCity = AIRPORT_DIRECTORY[originCode]?.city || originCode;
  const destinationCity = AIRPORT_DIRECTORY[destinationCode]?.city || destinationCode;

  return templates.map((tpl, index) => {
    const pricing = applyMarkupPricing(tpl.baseSupplierUzs * adults, markupPercent);
    return {
      id: `gds_cat_${originCode}_${destinationCode}_${index + 1}`,
      provider: params.provider || 'Smart Avia GDS',
      sourceMode: 'catalog',
      originCode,
      originCity,
      destinationCode,
      destinationCity,
      departureDate,
      departureTime: tpl.depTime,
      arrivalTime: tpl.arrTime,
      duration: tpl.duration,
      stops: tpl.stops,
      airline: tpl.airline,
      flightNumber: tpl.flightNumber,
      cabinClass: tpl.cabinClass,
      baggage: tpl.baggage,
      seatsAvailable: 6 + ((index * 3) % 5),
      ...pricing,
      currency: 'UZS',
    };
  });
}

function parseIsoDurationToUz(isoDur?: string): string {
  if (!isoDur) return '—';
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?$/i.exec(isoDur);
  if (!match) return isoDur;
  const h = match[1] ? `${match[1]}s ` : '';
  const m = match[2] ? `${match[2]}d` : '';
  return `${h}${m}`.trim() || '—';
}

export function normalizeAmadeusOffers(
  payload: unknown,
  params: {
    origin: string;
    destination: string;
    departureDate: string;
    markupPercent?: number;
    usdToUzsRate?: number;
    eurToUzsRate?: number;
  },
): GdsFlightOffer[] {
  const root = payload as {
    data?: Array<{
      id?: string;
      numberOfBookableSeats?: number;
      itineraries?: Array<{
        duration?: string;
        segments?: Array<{
          departure?: { iataCode?: string; at?: string };
          arrival?: { iataCode?: string; at?: string };
          carrierCode?: string;
          number?: string;
        }>;
      }>;
      price?: { grandTotal?: string; total?: string; currency?: string };
      travelerPricings?: Array<{
        fareDetailsBySegment?: Array<{
          cabin?: string;
          includedCheckedBags?: { quantity?: number; weight?: number; weightUnit?: string };
        }>;
      }>;
    }>;
    dictionaries?: { carriers?: Record<string, string> };
  };

  const list = Array.isArray(root?.data) ? root.data : [];
  const carriers = root?.dictionaries?.carriers || {};
  const usdRate = params.usdToUzsRate ?? 12850;
  const eurRate = params.eurToUzsRate ?? 13650;
  const originCode = normalizeAirportCode(params.origin);
  const destinationCode = normalizeAirportCode(params.destination);

  return list.slice(0, 12).map((item, idx) => {
    const itin = item.itineraries?.[0];
    const segs = itin?.segments || [];
    const firstSeg = segs[0];
    const lastSeg = segs[segs.length - 1];
    const carrierCode = firstSeg?.carrierCode || 'XX';
    const airlineName = carriers[carrierCode] || carrierCode;
    const flightNumbers = segs.map((s) => `${s.carrierCode || ''}-${s.number || ''}`).join(' / ');

    const rawCurr = (item.price?.currency || 'EUR').toUpperCase();
    const rawTotal = Number(item.price?.grandTotal || item.price?.total || 0);
    const uzsSupplier =
      rawCurr === 'UZS'
        ? rawTotal
        : rawCurr === 'USD'
          ? rawTotal * usdRate
          : rawTotal * eurRate;

    const pricing = applyMarkupPricing(uzsSupplier, params.markupPercent ?? 8);
    const segDetail = item.travelerPricings?.[0]?.fareDetailsBySegment?.[0];
    const bags = segDetail?.includedCheckedBags;
    const baggage = bags?.weight
      ? `${bags.weight} ${bags.weightUnit || 'KG'}`
      : bags?.quantity
        ? `${bags.quantity} ta bagaj`
        : 'Qo‘l yuki (standart)';

    return {
      id: `amadeus_${item.id || idx + 1}`,
      provider: 'Amadeus Live GDS',
      sourceMode: 'live_api',
      originCode: firstSeg?.departure?.iataCode || originCode,
      originCity: AIRPORT_DIRECTORY[firstSeg?.departure?.iataCode || originCode]?.city || originCode,
      destinationCode: lastSeg?.arrival?.iataCode || destinationCode,
      destinationCity: AIRPORT_DIRECTORY[lastSeg?.arrival?.iataCode || destinationCode]?.city || destinationCode,
      departureDate: firstSeg?.departure?.at?.slice(0, 10) || params.departureDate,
      departureTime: firstSeg?.departure?.at?.slice(11, 16) || '—',
      arrivalTime: lastSeg?.arrival?.at?.slice(11, 16) || '—',
      duration: parseIsoDurationToUz(itin?.duration),
      stops: Math.max(0, segs.length - 1),
      airline: airlineName,
      flightNumber: flightNumbers || `${carrierCode}-100`,
      cabinClass: segDetail?.cabin || 'ECONOMY',
      baggage,
      seatsAvailable: item.numberOfBookableSeats,
      ...pricing,
      currency: 'UZS',
    };
  });
}
