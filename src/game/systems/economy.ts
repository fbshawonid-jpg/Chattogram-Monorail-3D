import type {
  CollectibleItem,
  EconomyState,
  TicketType,
  TrainLivery,
  UpgradeItem,
} from './types';

export const ECONOMY_STORAGE_KEY = 'ctg_monorail_economy_v1';

export const LIVERIES: TrainLivery[] = [
  {
    id: 'teal-classic',
    name: 'Karnaphuli Teal',
    price: 0,
    bodyHex: '#F4F7F8',
    primaryHex: '#0E7C7B',
    accentHex: '#C63A3A',
    visorHex: '#152026',
    seatHex: '#0E7C7B',
    description: 'Signature white, teal & crimson Line 1 livery.',
  },
  {
    id: 'port-blue',
    name: 'City Gate Blue',
    price: 250,
    bodyHex: '#F2F6FA',
    primaryHex: '#1B4965',
    accentHex: '#4A9BBF',
    visorHex: '#0D1B2A',
    seatHex: '#1B4965',
    description: 'Deep maritime blue inspired by Line 2.',
  },
  {
    id: 'oxygen-orange',
    name: 'Oxygen Express',
    price: 350,
    bodyHex: '#FAF7F2',
    primaryHex: '#F07C24',
    accentHex: '#1F3A4D',
    visorHex: '#1E2429',
    seatHex: '#D96B16',
    description: 'Warm sunset orange inspired by Line 3.',
  },
  {
    id: 'heritage-crimson',
    name: 'Port City Crimson',
    price: 550,
    bodyHex: '#F7F5F2',
    primaryHex: '#A8242E',
    accentHex: '#0E7C7B',
    visorHex: '#1B191B',
    seatHex: '#9E2A2B',
    description: 'Bold ceremonial red stripe & emerald trim.',
  },
  {
    id: 'emerald-hill',
    name: 'Batali Emerald',
    price: 700,
    bodyHex: '#F3F7F4',
    primaryHex: '#146B4F',
    accentHex: '#D9A441',
    visorHex: '#101F1A',
    seatHex: '#146B4F',
    description: 'Inspired by Chattogram’s lush green hills.',
  },
];

export const UPGRADES: UpgradeItem[] = [
  {
    id: 'motor-1',
    name: 'SiC Inverter Drive',
    price: 200,
    category: 'motor',
    bonusText: '+18% Acceleration',
    value: 1.18,
  },
  {
    id: 'motor-2',
    name: 'Twin Traction Bogie',
    price: 450,
    category: 'motor',
    bonusText: '+35% Acceleration',
    value: 1.35,
  },
  {
    id: 'brake-1',
    name: 'Regen Brake Pack',
    price: 220,
    category: 'brake',
    bonusText: '+20% Braking Grip',
    value: 1.2,
  },
  {
    id: 'brake-2',
    name: 'Ceramic Disc Array',
    price: 480,
    category: 'brake',
    bonusText: '+40% Braking Grip',
    value: 1.4,
  },
  {
    id: 'audio-bn',
    name: 'Studio Bilingual Chime',
    price: 150,
    category: 'audio',
    bonusText: 'Crystal EN/BN Chimes',
    value: 1.0,
  },
];

export const COLLECTIBLES: CollectibleItem[] = [
  {
    id: 'badge-bahaddarhat',
    name: 'Bahaddarhat Arch Badge',
    bangla: 'বহদ্দারহাট ব্যাজ',
    basePrice: 120,
    rarity: 'Common',
    lineId: 'line1',
  },
  {
    id: 'badge-tigerpass',
    name: 'Tiger Pass Lookout Pass',
    bangla: 'টাইগার পাস স্মারক',
    basePrice: 240,
    rarity: 'Rare',
    lineId: 'line1',
  },
  {
    id: 'badge-airport',
    name: 'Shah Amanat Inaugural',
    bangla: 'বিমানবন্দর উদ্বোধনী',
    basePrice: 380,
    rarity: 'Commemorative',
    lineId: 'line1',
  },
  {
    id: 'badge-sadarghat',
    name: 'Karnaphuli Ferry Token',
    bangla: 'কর্ণফুলী টোকেন',
    basePrice: 210,
    rarity: 'Rare',
    lineId: 'line2',
  },
  {
    id: 'badge-firingi',
    name: 'Firingi Interchange Pin',
    bangla: 'ফিরিঙ্গি ইন্টারচেঞ্জ পিন',
    basePrice: 310,
    rarity: 'Commemorative',
    lineId: 'line3',
  },
];

export function createDefaultEconomy(): EconomyState {
  return {
    walletBdt: 400,
    smartCardBalance: 250,
    xp: 0,
    tripsCompleted: 0,
    bestScore: 0,
    activeTicket: 'single',
    hasDayPass: false,
    hasMonthlyPass: false,
    tappedIn: false,
    tapInStationId: null,
    ownedLiveries: ['teal-classic'],
    equippedLiveryId: 'teal-classic',
    ownedUpgrades: [],
    collectibles: { 'badge-bahaddarhat': 1 },
  };
}

export function loadEconomy(): EconomyState {
  try {
    const raw = window.localStorage.getItem(ECONOMY_STORAGE_KEY);
    if (!raw) return createDefaultEconomy();
    const parsed = JSON.parse(raw) as Partial<EconomyState>;
    return { ...createDefaultEconomy(), ...parsed };
  } catch {
    return createDefaultEconomy();
  }
}

export function saveEconomy(state: EconomyState): void {
  try {
    window.localStorage.setItem(ECONOMY_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors in restricted sandboxes
  }
}

export function getUpgradeModifiers(state: EconomyState): {
  accelMultiplier: number;
  brakeMultiplier: number;
} {
  let accel = 1.0;
  let brake = 1.0;
  for (const u of UPGRADES) {
    if (!state.ownedUpgrades.includes(u.id)) continue;
    if (u.category === 'motor') accel = Math.max(accel, u.value);
    if (u.category === 'brake') brake = Math.max(brake, u.value);
  }
  return { accelMultiplier: accel, brakeMultiplier: brake };
}

export function getEquippedLivery(state: EconomyState): TrainLivery {
  return (
    LIVERIES.find((l) => l.id === state.equippedLiveryId) ?? LIVERIES[0]
  );
}

export function topUpSmartCard(state: EconomyState, amount: number): EconomyState {
  if (amount <= 0 || state.walletBdt < amount) return state;
  return {
    ...state,
    walletBdt: state.walletBdt - amount,
    smartCardBalance: state.smartCardBalance + amount,
  };
}

export function buyPass(
  state: EconomyState,
  ticketType: TicketType
): { next: EconomyState; ok: boolean; cost: number } {
  if (ticketType === 'single') {
    return { next: { ...state, activeTicket: 'single' }, ok: true, cost: 0 };
  }
  if (ticketType === 'day') {
    if (state.hasDayPass) {
      return { next: { ...state, activeTicket: 'day' }, ok: true, cost: 0 };
    }
    const cost = 90;
    if (state.smartCardBalance < cost) return { next: state, ok: false, cost };
    return {
      next: {
        ...state,
        smartCardBalance: state.smartCardBalance - cost,
        hasDayPass: true,
        activeTicket: 'day',
      },
      ok: true,
      cost,
    };
  }
  // Monthly pass
  if (state.hasMonthlyPass) {
    return { next: { ...state, activeTicket: 'monthly' }, ok: true, cost: 0 };
  }
  const cost = 600;
  if (state.smartCardBalance < cost) return { next: state, ok: false, cost };
  return {
    next: {
      ...state,
      smartCardBalance: state.smartCardBalance - cost,
      hasMonthlyPass: true,
      activeTicket: 'monthly',
    },
    ok: true,
    cost,
  };
}

export function tapInSmartCard(
  state: EconomyState,
  stationId: string,
  fare: number
): { next: EconomyState; ok: boolean; charged: number } {
  if (state.tappedIn) return { next: state, ok: true, charged: 0 };
  if (state.activeTicket === 'day' && state.hasDayPass) {
    return {
      next: { ...state, tappedIn: true, tapInStationId: stationId },
      ok: true,
      charged: 0,
    };
  }
  if (state.activeTicket === 'monthly' && state.hasMonthlyPass) {
    return {
      next: { ...state, tappedIn: true, tapInStationId: stationId },
      ok: true,
      charged: 0,
    };
  }
  if (state.smartCardBalance < fare) {
    return { next: state, ok: false, charged: 0 };
  }
  return {
    next: {
      ...state,
      smartCardBalance: state.smartCardBalance - fare,
      tappedIn: true,
      tapInStationId: stationId,
    },
    ok: true,
    charged: fare,
  };
}

export function purchaseLivery(
  state: EconomyState,
  liveryId: string
): { next: EconomyState; ok: boolean } {
  const livery = LIVERIES.find((l) => l.id === liveryId);
  if (!livery) return { next: state, ok: false };
  if (state.ownedLiveries.includes(liveryId)) {
    return { next: { ...state, equippedLiveryId: liveryId }, ok: true };
  }
  if (state.walletBdt < livery.price) return { next: state, ok: false };
  return {
    next: {
      ...state,
      walletBdt: state.walletBdt - livery.price,
      ownedLiveries: [...state.ownedLiveries, liveryId],
      equippedLiveryId: liveryId,
    },
    ok: true,
  };
}

export function purchaseUpgrade(
  state: EconomyState,
  upgradeId: string
): { next: EconomyState; ok: boolean } {
  const upg = UPGRADES.find((u) => u.id === upgradeId);
  if (!upg || state.ownedUpgrades.includes(upgradeId)) {
    return { next: state, ok: false };
  }
  if (state.walletBdt < upg.price) return { next: state, ok: false };
  return {
    next: {
      ...state,
      walletBdt: state.walletBdt - upg.price,
      ownedUpgrades: [...state.ownedUpgrades, upgradeId],
    },
    ok: true,
  };
}

/** Deterministic daily-like fluctuating price for the single-player trading hub */
export function getMarketPrice(item: CollectibleItem, daySeed: number): number {
  const hash = item.id
    .split('')
    .reduce((acc, ch) => acc + ch.charCodeAt(0) * 13, 0);
  const wave = Math.sin((hash + daySeed * 7) * 0.45);
  return Math.max(50, Math.round(item.basePrice * (1 + wave * 0.28)));
}

export function tradeCollectible(
  state: EconomyState,
  itemId: string,
  action: 'buy' | 'sell',
  unitPrice: number
): { next: EconomyState; ok: boolean } {
  const qty = state.collectibles[itemId] ?? 0;
  if (action === 'buy') {
    if (state.walletBdt < unitPrice) return { next: state, ok: false };
    return {
      next: {
        ...state,
        walletBdt: state.walletBdt - unitPrice,
        collectibles: { ...state.collectibles, [itemId]: qty + 1 },
      },
      ok: true,
    };
  }
  if (qty <= 0) return { next: state, ok: false };
  return {
    next: {
      ...state,
      walletBdt: state.walletBdt + unitPrice,
      collectibles: { ...state.collectibles, [itemId]: qty - 1 },
    },
    ok: true,
  };
}

export function getLevelFromXp(xp: number): {
  level: number;
  title: string;
  progress: number;
} {
  const level = Math.floor(xp / 250) + 1;
  const progress = (xp % 250) / 250;
  const titles = [
    'Cadet Operator',
    'Junior Captain',
    'Line Captain',
    'Senior Conductor',
    'Chief Pilot',
    'Network Director',
  ];
  return {
    level,
    title: titles[Math.min(level - 1, titles.length - 1)],
    progress,
  };
}
