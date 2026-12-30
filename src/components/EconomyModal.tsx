import { useState } from 'react';
import { CreditCard, Palette, Repeat, X, Zap } from 'lucide-react';
import {
  COLLECTIBLES,
  LIVERIES,
  UPGRADES,
  getLevelFromXp,
  getMarketPrice,
} from '../game/systems/economy';
import type { EconomyState, TicketType } from '../game/systems/types';

interface EconomyModalProps {
  economy: EconomyState;
  onTopUp: (amount: number) => void;
  onBuyPass: (type: TicketType) => void;
  onBuyLivery: (id: string) => void;
  onBuyUpgrade: (id: string) => void;
  onTrade: (id: string, action: 'buy' | 'sell', unitPrice: number) => void;
  onClose: () => void;
}

export function EconomyModal({
  economy,
  onTopUp,
  onBuyPass,
  onBuyLivery,
  onBuyUpgrade,
  onTrade,
  onClose,
}: EconomyModalProps) {
  const [tab, setTab] = useState<'card' | 'shop' | 'trading'>('card');
  const levelInfo = getLevelFromXp(economy.xp);
  const daySeed = Math.floor(Date.now() / (1000 * 60 * 60));

  return (
    <div
      className="scroll-overlay fixed inset-0 z-40 flex items-center justify-center bg-black/72"
      role="dialog"
      aria-modal="true"
      aria-label="Smart Card, Shop and Trading"
    >
      <div className="w-full max-w-3xl max-h-[calc(100dvh-2rem)] bg-[#0f1d24] border border-white/15 rounded-xl overflow-hidden flex flex-col shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
          <div>
            <h2 className="font-display font-bold text-lg text-white">
              Transit Wallet & Depot Shop
            </h2>
            <div className="text-xs text-[#9cb6bf] font-mono-num">
              Wallet ৳{economy.walletBdt} · Smart Card ৳{economy.smartCardBalance} · Lv {levelInfo.level} {levelInfo.title}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Wallet and Shop"
            className="w-8 h-8 flex items-center justify-center rounded-md hover:bg-white/10 text-[#d8e5e9] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1 px-5 pt-3">
          {(
            [
              { id: 'card', label: 'Smart Card', Icon: CreditCard },
              { id: 'shop', label: 'Liveries & Upgrades', Icon: Palette },
              { id: 'trading', label: 'Collectible Trading', Icon: Repeat },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-t-lg text-xs font-semibold cursor-pointer ${
                tab === id
                  ? 'bg-white/12 text-white'
                  : 'text-[#a3bac2] hover:bg-white/6'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto modal-scroll p-5 bg-white/[0.04] border-t border-white/10">
          {tab === 'card' && (
            <div className="flex flex-col gap-5">
              {/* Digital Smart Card Visual */}
              <div className="rounded-xl p-5 bg-gradient-to-br from-[#0E7C7B] via-[#0d5e64] to-[#132f3a] border border-white/20 flex flex-col gap-4 max-w-md shadow-lg">
                <div className="flex items-center justify-between">
                  <span className="font-display font-bold text-base text-white">
                    Chattogram Rapid Pass
                  </span>
                  <span className="text-xs font-medium text-white/80">
                    {economy.activeTicket === 'monthly'
                      ? 'Monthly Pass'
                      : economy.activeTicket === 'day'
                        ? 'Day Pass'
                        : 'Pay-Per-Trip'}
                  </span>
                </div>
                <div className="font-mono-num text-3xl font-bold text-white">
                  ৳{economy.smartCardBalance}
                </div>
                <div className="text-xs text-white/75 flex items-center justify-between">
                  <span>{economy.tripsCompleted} trips completed</span>
                  <span>XP {economy.xp}</span>
                </div>
              </div>

              {/* Top-Up Buttons */}
              <div>
                <div className="text-xs font-semibold text-[#c5d7dd] mb-2">
                  Top Up Smart Card from Driver Wallet (৳{economy.walletBdt})
                </div>
                <div className="flex flex-wrap gap-2">
                  {[50, 100, 200].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      disabled={economy.walletBdt < amt}
                      onClick={() => onTopUp(amt)}
                      className="px-4 py-2 rounded-lg bg-[#0E7C7B] hover:bg-[#119492] disabled:opacity-40 text-white text-xs font-semibold cursor-pointer"
                    >
                      + ৳{amt}
                    </button>
                  ))}
                </div>
              </div>

              {/* Pass Tiers */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {(
                  [
                    { id: 'single', title: 'Single-Trip', price: '৳30–৳80', note: 'Deducted on tap-in', owned: true },
                    { id: 'day', title: 'Day Pass', price: '৳90', note: 'Unlimited daily rides', owned: economy.hasDayPass },
                    { id: 'monthly', title: 'Monthly Pass', price: '৳600', note: 'All 3 corridors unlimited', owned: economy.hasMonthlyPass },
                  ] as const
                ).map((p) => (
                  <div
                    key={p.id}
                    className="p-3.5 rounded-lg bg-white/6 border border-white/10 flex flex-col justify-between gap-2"
                  >
                    <div>
                      <div className="font-display font-bold text-sm text-white">{p.title}</div>
                      <div className="text-xs font-mono-num text-[#3ee4dc]">{p.price}</div>
                      <div className="text-[11px] text-[#9cb6bf] mt-1">{p.note}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onBuyPass(p.id)}
                      className={`py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                        economy.activeTicket === p.id
                          ? 'bg-[#16a34a] text-white'
                          : 'bg-white/12 hover:bg-white/20 text-white'
                      }`}
                    >
                      {economy.activeTicket === p.id ? 'Active' : p.owned ? 'Activate' : 'Buy Pass'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'shop' && (
            <div className="flex flex-col gap-6">
              <div>
                <h3 className="font-display font-bold text-sm text-white mb-2.5 flex items-center gap-1.5">
                  <Palette className="w-4 h-4 text-[#2ad1c9]" />
                  <span>Train Liveries</span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {LIVERIES.map((liv) => {
                    const owned = economy.ownedLiveries.includes(liv.id);
                    const equipped = economy.equippedLiveryId === liv.id;
                    return (
                      <div
                        key={liv.id}
                        className="p-3.5 rounded-lg bg-white/6 border border-white/10 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-md overflow-hidden border border-white/20 flex flex-col shrink-0">
                            <div className="flex-1" style={{ backgroundColor: liv.bodyHex }} />
                            <div className="h-2.5" style={{ backgroundColor: liv.primaryHex }} />
                            <div className="h-1.5" style={{ backgroundColor: liv.accentHex }} />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-white truncate">{liv.name}</div>
                            <div className="text-[11px] text-[#9eb6bf] truncate">{liv.description}</div>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={!owned && economy.walletBdt < liv.price}
                          onClick={() => onBuyLivery(liv.id)}
                          className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer shrink-0 disabled:opacity-40 ${
                            equipped
                              ? 'bg-[#16a34a] text-white'
                              : owned
                                ? 'bg-white/14 hover:bg-white/22 text-white'
                                : 'bg-[#0E7C7B] hover:bg-[#119492] text-white'
                          }`}
                        >
                          {equipped ? 'Equipped' : owned ? 'Equip' : `৳${liv.price}`}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div>
                <h3 className="font-display font-bold text-sm text-white mb-2.5 flex items-center gap-1.5">
                  <Zap className="w-4 h-4 text-[#fbbf24]" />
                  <span>Performance & Audio Upgrades</span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {UPGRADES.map((u) => {
                    const owned = economy.ownedUpgrades.includes(u.id);
                    return (
                      <div
                        key={u.id}
                        className="p-3.5 rounded-lg bg-white/6 border border-white/10 flex items-center justify-between gap-3"
                      >
                        <div>
                          <div className="text-sm font-semibold text-white">{u.name}</div>
                          <div className="text-[11px] text-[#3ee4dc]">{u.bonusText}</div>
                        </div>
                        <button
                          type="button"
                          disabled={owned || economy.walletBdt < u.price}
                          onClick={() => onBuyUpgrade(u.id)}
                          className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer shrink-0 disabled:opacity-45 ${
                            owned ? 'bg-[#16a34a]/70 text-white' : 'bg-[#0E7C7B] hover:bg-[#119492] text-white'
                          }`}
                        >
                          {owned ? 'Installed' : `৳${u.price}`}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {tab === 'trading' && (
            <div className="flex flex-col gap-3">
              <p className="text-xs text-[#a3bcc4]">
                Buy and sell commemorative Chattogram station badges and inaugural passes in the single-player exchange. Prices update hourly.
              </p>
              <div className="flex flex-col gap-2">
                {COLLECTIBLES.map((item) => {
                  const price = getMarketPrice(item, daySeed);
                  const qty = economy.collectibles[item.id] ?? 0;
                  return (
                    <div
                      key={item.id}
                      className="p-3.5 rounded-lg bg-white/6 border border-white/10 flex items-center justify-between gap-4"
                    >
                      <div>
                        <div className="text-sm font-semibold text-white">
                          {item.name}
                        </div>
                        <div className="text-[11px] text-[#9edbd8]">
                          {item.bangla} · {item.rarity} · Owned: {qty}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono-num text-sm font-bold text-[#fbbf24] mr-1">
                          ৳{price}
                        </span>
                        <button
                          type="button"
                          disabled={economy.walletBdt < price}
                          onClick={() => onTrade(item.id, 'buy', price)}
                          className="px-3 py-1.5 rounded-md bg-[#0E7C7B] hover:bg-[#119492] disabled:opacity-40 text-white text-xs font-semibold cursor-pointer"
                        >
                          Buy
                        </button>
                        <button
                          type="button"
                          disabled={qty <= 0}
                          onClick={() => onTrade(item.id, 'sell', price)}
                          className="px-3 py-1.5 rounded-md bg-white/12 hover:bg-white/20 disabled:opacity-40 text-white text-xs font-semibold cursor-pointer"
                        >
                          Sell
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
