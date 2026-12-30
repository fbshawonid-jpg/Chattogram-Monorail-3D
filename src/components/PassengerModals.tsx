import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  CreditCard,
  Home,
  Plus,
  RotateCcw,
  Ticket,
  TrainFront,
  Wallet,
} from 'lucide-react';
import { calculatePassengerFare } from '../game/data/routes';
import type {
  EconomyState,
  LineDef,
  PassengerTicket,
} from '../game/systems/types';

interface TicketBookingPanelProps {
  line: LineDef;
  economy: EconomyState;
  initialFromIdx: number;
  error: string | null;
  onTopUp: (amount: number) => void;
  onPay: (fromIdx: number, toIdx: number, fare: number) => void;
  onReturnHome: () => void;
}

export function TicketBookingPanel({
  line,
  economy,
  initialFromIdx,
  error,
  onTopUp,
  onPay,
  onReturnHome,
}: TicketBookingPanelProps) {
  const safeFrom = Math.min(Math.max(0, initialFromIdx), line.stations.length - 1);
  const defaultTo =
    safeFrom < line.stations.length - 1 ? safeFrom + 1 : Math.max(0, safeFrom - 1);

  const [fromIdx, setFromIdx] = useState<number>(safeFrom);
  const [toIdx, setToIdx] = useState<number>(defaultTo);

  useEffect(() => {
    const nextFrom = Math.min(Math.max(0, initialFromIdx), line.stations.length - 1);
    setFromIdx(nextFrom);
    setToIdx((prev) => {
      if (prev !== nextFrom && prev >= 0 && prev < line.stations.length) return prev;
      return nextFrom < line.stations.length - 1 ? nextFrom + 1 : Math.max(0, nextFrom - 1);
    });
  }, [initialFromIdx, line.id, line.stations.length]);

  const handleFromChange = (nextFrom: number) => {
    setFromIdx(nextFrom);
    if (nextFrom === toIdx) {
      setToIdx(nextFrom < line.stations.length - 1 ? nextFrom + 1 : nextFrom - 1);
    }
  };

  const handleToChange = (nextTo: number) => {
    setToIdx(nextTo);
    if (nextTo === fromIdx) {
      setFromIdx(nextTo > 0 ? nextTo - 1 : nextTo + 1);
    }
  };

  const stops = Math.abs(toIdx - fromIdx);
  const fare = calculatePassengerFare(fromIdx, toIdx);
  const fromSt = line.stations[fromIdx] ?? line.stations[0];
  const toSt = line.stations[toIdx] ?? line.stations[line.stations.length - 1];
  const directionLabel = toIdx > fromIdx ? 'Southbound' : 'Northbound';
  const canAffordCard = economy.smartCardBalance >= fare;
  const canAffordWalletTopUp = economy.walletBdt >= 100;

  return (
    <div className="scroll-overlay fixed inset-0 z-30 flex items-center justify-center bg-[#071117]/75">
      <div className="w-full max-w-lg rounded-2xl bg-[#0d1c24] border border-white/15 shadow-2xl overflow-hidden">
        {/* Header Bar */}
        <div
          className="px-5 py-4 flex items-center justify-between text-white"
          style={{ backgroundColor: line.colorHex }}
        >
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-black/25 flex items-center justify-center">
              <Ticket className="w-5 h-5" />
            </div>
            <div>
              <div className="font-display font-bold text-base leading-tight">
                Book Monorail Ticket
              </div>
              <div className="text-xs text-white/85">
                {line.name} · {directionLabel}
              </div>
            </div>
          </div>
          <span className="font-mono-num text-xs font-bold px-2 py-1 rounded bg-black/25">
            {line.code}
          </span>
        </div>

        <div className="p-5 flex flex-col gap-4">
          {/* Balance Strip */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl bg-[#122631] border border-white/10 px-3.5 py-2.5 flex items-center justify-between">
              <div className="flex items-center gap-2 text-[#9dc4cf]">
                <CreditCard className="w-4 h-4 text-[#38d6ce]" />
                <span className="text-[11px] font-semibold">Smart Card</span>
              </div>
              <span className="font-mono-num font-bold text-base text-white">
                ৳{economy.smartCardBalance}
              </span>
            </div>
            <div className="rounded-xl bg-[#122631] border border-white/10 px-3.5 py-2.5 flex items-center justify-between">
              <div className="flex items-center gap-2 text-[#9dc4cf]">
                <Wallet className="w-4 h-4 text-[#fbbf24]" />
                <span className="text-[11px] font-semibold">Wallet</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono-num font-bold text-base text-white">
                  ৳{economy.walletBdt}
                </span>
                {canAffordWalletTopUp && (
                  <button
                    type="button"
                    onClick={() => onTopUp(100)}
                    title="Transfer ৳100 from Wallet to Smart Card"
                    className="h-6 px-1.5 rounded bg-[#0E7C7B] hover:bg-[#129998] text-[10px] font-bold text-white flex items-center gap-0.5 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    100
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* From / To Station Selectors */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#95bcc7]">
                From Station
              </span>
              <select
                data-testid="booking-from-select"
                value={fromIdx}
                onChange={(e) => handleFromChange(Number(e.target.value))}
                className="w-full h-11 px-3 rounded-lg bg-[#142b37] border border-white/18 text-white text-sm font-medium focus:outline-none focus:border-[#38d6ce]"
              >
                {line.stations.map((st, idx) => (
                  <option key={st.id} value={idx} disabled={idx === toIdx}>
                    {st.name} ({st.bangla})
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#95bcc7]">
                To Station
              </span>
              <select
                data-testid="booking-to-select"
                value={toIdx}
                onChange={(e) => handleToChange(Number(e.target.value))}
                className="w-full h-11 px-3 rounded-lg bg-[#142b37] border border-white/18 text-white text-sm font-medium focus:outline-none focus:border-[#38d6ce]"
              >
                {line.stations.map((st, idx) => (
                  <option key={st.id} value={idx} disabled={idx === fromIdx}>
                    {st.name} ({st.bangla})
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Route Summary & Fare Calculation */}
          <div className="rounded-xl bg-[#09151c] border border-[#2ad1c9]/30 p-3.5 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2 text-sm">
              <div className="min-w-0">
                <div className="font-display font-bold text-white truncate">
                  {fromSt.name}
                </div>
                <div className="text-[11px] text-[#8bc9c6] truncate">{fromSt.bangla}</div>
              </div>
              <ArrowRight className="w-4 h-4 text-[#38d6ce] shrink-0" />
              <div className="min-w-0 text-right">
                <div className="font-display font-bold text-white truncate">
                  {toSt.name}
                </div>
                <div className="text-[11px] text-[#8bc9c6] truncate">{toSt.bangla}</div>
              </div>
            </div>
            <div className="h-px bg-white/10" />
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#9cbdc7]">
                {stops} {stops === 1 ? 'stop' : 'stops'} · ৳20 base + ৳10/stop
              </span>
              <span
                data-testid="booking-fare-amount"
                className="font-mono-num text-xl font-extrabold text-[#5cf0e8]"
              >
                ৳{fare}
              </span>
            </div>
          </div>

          {error && (
            <div className="rounded-lg bg-red-500/20 border border-red-400/40 px-3 py-2 text-xs font-medium text-[#fecaca]">
              {error}
            </div>
          )}

          {!canAffordCard && !error && (
            <div className="rounded-lg bg-amber-500/18 border border-amber-400/40 px-3 py-2 text-xs font-medium text-[#fde68a]">
              Smart Card balance is low. Click +100 above to transfer from your Wallet.
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={onReturnHome}
              className="h-11 px-4 rounded-xl bg-white/10 hover:bg-white/16 text-[#dce8ec] text-sm font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Home className="w-4 h-4" />
              <span>Return to Home</span>
            </button>
            <button
              type="button"
              data-testid="booking-pay-btn"
              disabled={stops === 0}
              onClick={() => onPay(fromIdx, toIdx, fare)}
              className="flex-1 h-11 px-5 rounded-xl bg-[#0E7C7B] hover:bg-[#129998] disabled:opacity-45 disabled:cursor-not-allowed text-white font-display font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <CreditCard className="w-4 h-4" />
              <span>Pay ৳{fare}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface TicketConfirmedCardProps {
  ticket: PassengerTicket;
  remainingBalance: number;
  onProceedToPlatform: () => void;
}

export function TicketConfirmedCard({
  ticket,
  remainingBalance,
  onProceedToPlatform,
}: TicketConfirmedCardProps) {
  const proceedRef = useRef(onProceedToPlatform);
  proceedRef.current = onProceedToPlatform;

  useEffect(() => {
    const id = window.setTimeout(() => proceedRef.current(), 2600);
    return () => window.clearTimeout(id);
  }, []);

  return (
    <div className="scroll-overlay fixed inset-0 z-30 flex items-center justify-center bg-[#071117]/60">
      <div
        data-testid="ticket-confirmed-card"
        className="w-full max-w-sm rounded-2xl bg-[#0d1e26] border border-[#2ad1c9]/55 shadow-2xl p-6 text-center flex flex-col items-center gap-3.5"
      >
        <div className="w-12 h-12 rounded-full bg-[#16a34a]/25 border border-[#4ade80]/60 flex items-center justify-center">
          <CheckCircle2 className="w-7 h-7 text-[#4ade80]" />
        </div>
        <div>
          <h2 className="font-display font-bold text-xl text-white">
            Ticket Confirmed!
          </h2>
          <p className="text-xs font-mono-num text-[#7ceee8] mt-0.5">
            ID: {ticket.id}
          </p>
        </div>

        <div className="w-full rounded-xl bg-[#081319] border border-white/12 p-3.5 text-left flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs text-[#95bcc7]">
            <span>Route</span>
            <span>{ticket.stops} {ticket.stops === 1 ? 'stop' : 'stops'}</span>
          </div>
          <div className="flex items-center justify-between gap-2 text-sm font-display font-bold text-white">
            <span className="truncate">{ticket.fromName}</span>
            <ArrowRight className="w-4 h-4 text-[#38d6ce] shrink-0" />
            <span className="truncate">{ticket.toName}</span>
          </div>
          <div className="h-px bg-white/10" />
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#95bcc7]">Fare Paid</span>
            <span className="font-mono-num font-bold text-[#fde68a]">৳{ticket.farePaid}</span>
          </div>
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#95bcc7]">Remaining Balance</span>
            <span className="font-mono-num font-bold text-white">৳{remainingBalance}</span>
          </div>
        </div>

        <button
          type="button"
          data-testid="go-to-platform-btn"
          onClick={onProceedToPlatform}
          className="w-full h-11 rounded-xl bg-[#0E7C7B] hover:bg-[#129998] text-white font-display font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
        >
          <TrainFront className="w-4 h-4" />
          <span>Go to {ticket.fromName} Platform</span>
        </button>
      </div>
    </div>
  );
}

interface TripCompleteCardProps {
  ticket: PassengerTicket;
  remainingBalance: number;
  onBookAnother: () => void;
  onReturnHome: () => void;
}

export function TripCompleteCard({
  ticket,
  remainingBalance,
  onBookAnother,
  onReturnHome,
}: TripCompleteCardProps) {
  return (
    <div className="scroll-overlay fixed inset-0 z-30 flex items-center justify-center bg-[#071117]/72">
      <div
        data-testid="trip-complete-card"
        className="w-full max-w-md rounded-2xl bg-[#0d1e26] border border-[#2ad1c9]/50 shadow-2xl overflow-hidden"
      >
        <div className="bg-[#0E7C7B] px-5 py-4 text-white flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-black/20 flex items-center justify-center">
            <CheckCircle2 className="w-6 h-6 text-[#9ef7be]" />
          </div>
          <div>
            <h2 className="font-display font-bold text-lg leading-tight">
              Trip Complete!
            </h2>
            <p className="text-xs text-white/85">
              Arrived at {ticket.toName} ({ticket.toBangla})
            </p>
          </div>
        </div>

        <div className="p-5 flex flex-col gap-4">
          <div className="rounded-xl bg-[#081319] border border-white/12 p-4 flex flex-col gap-2.5">
            <div className="flex items-center justify-between text-xs text-[#95bcc7]">
              <span>Ticket ID</span>
              <span className="font-mono-num font-bold text-[#7ceee8]">{ticket.id}</span>
            </div>
            <div className="flex items-center justify-between gap-2 text-sm font-display font-bold text-white">
              <div className="min-w-0">
                <div className="truncate">{ticket.fromName}</div>
                <div className="text-[11px] font-normal text-[#8ac8c5] truncate">{ticket.fromBangla}</div>
              </div>
              <ArrowRight className="w-4 h-4 text-[#38d6ce] shrink-0" />
              <div className="min-w-0 text-right">
                <div className="truncate">{ticket.toName}</div>
                <div className="text-[11px] font-normal text-[#8ac8c5] truncate">{ticket.toBangla}</div>
              </div>
            </div>
            <div className="h-px bg-white/10" />
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#95bcc7]">Fare Paid</span>
              <span className="font-mono-num font-bold text-[#fde68a]">৳{ticket.farePaid}</span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#95bcc7]">Remaining Smart Card Balance</span>
              <span className="font-mono-num font-bold text-white">৳{remainingBalance}</span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              data-testid="book-another-btn"
              onClick={onBookAnother}
              className="flex-1 h-11 px-4 rounded-xl bg-[#0E7C7B] hover:bg-[#129998] text-white font-display font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Book Another Ticket</span>
            </button>
            <button
              type="button"
              data-testid="trip-return-home-btn"
              onClick={onReturnHome}
              className="h-11 px-4 rounded-xl bg-white/10 hover:bg-white/16 text-[#e4eff2] font-display font-semibold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Home className="w-4 h-4" />
              <span>Return to Home</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
