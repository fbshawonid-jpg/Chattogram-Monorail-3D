import { lazy, memo, Suspense, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import {
  ArrowDown,
  Bot,
  Camera,
  CloudRain,
  DoorClosed,
  DoorOpen,
  Lightbulb,
  Map as MapIcon,
  Megaphone,
  MegaphoneOff,
  Menu,
  OctagonAlert,
  Pause,
  RotateCcw,
  Settings,
  ShoppingBag,
  Users,
  Volume2,
  VolumeX,
  Wind,
  X,
} from 'lucide-react';
import { useHudSelector } from '../game/systems/hudStore';
import type {
  CameraMode,
  EconomyState,
  FeatureToggles,
  GameMode,
  LineDef,
  WeatherMode,
} from '../game/systems/types';

interface DrivingHudProps {
  line: LineDef;
  mode: GameMode;
  weather: WeatherMode;
  muted: boolean;
  announcementsMuted: boolean;
  toggles: FeatureToggles;
  economy: EconomyState;
  mapOpen: boolean;
  onThrottleHeldChange: (held: boolean) => void;
  onBrakeHeldChange: (held: boolean) => void;
  onReverseHeldChange: (held: boolean) => void;
  onEmergencyBrake: () => void;
  onToggleDoors: () => void;
  onHorn: () => void;
  onToggleHeadlights: () => void;
  onToggleWipers: () => void;
  onSetCamera: (cam: CameraMode) => void;
  onResetView: () => void;
  onCycleWeather: () => void;
  onToggleAutoPilot: () => void;
  onOpenMap: () => void;
  onOpenShop: () => void;
  onOpenSettings: () => void;
  onToggleMute: () => void;
  onToggleAnnouncementsMute: () => void;
  onPause: () => void;
  onBoardTrain: () => void;
  onExitTrain: () => void;
  fpsRef: RefObject<HTMLSpanElement | null>;
}

const TRAINING_STEPS = [
  'Release brake & hold W (or Throttle) to depart.',
  'Stay below the corridor speed limit approaching the curve.',
  'Ease throttle and hold S (or Brake) nearing the station.',
  'Stop inside the ±1.5m teal marker at the platform.',
  'Press E (or Doors) to open train & platform doors.',
  'Training complete! Continue along the corridor.',
];

const MapMiniMap = lazy(() =>
  import('./MapMiniMap').then((module) => ({ default: module.MapMiniMap }))
);

const NextStationCard = memo(function NextStationCard({
  line,
  mode,
  showSpeedLimit,
  showBrakingMarker,
}: {
  line: LineDef;
  mode: GameMode;
  showSpeedLimit: boolean;
  showBrakingMarker: boolean;
}) {
  const nextStationIndex = useHudSelector((s) => s.nextStationIndex);
  const distanceToNextM = useHudSelector((s) => Math.max(0, Math.round(s.distanceToNextM)));
  const progressPct = useHudSelector((s) =>
    Math.round(Math.min(100, Math.max(0, (s.distanceAlongM / Math.max(s.totalLengthM, 1)) * 100)))
  );
  const speedLimitKmh = useHudSelector((s) => s.speedLimitKmh);
  const passengerCount = useHudSelector((s) => s.passengerCount);
  const stopOffsetM = useHudSelector((s) => Number(s.stopOffsetM.toFixed(1)));
  const doorCloseCountdownSec = useHudSelector((s) => s.doorCloseCountdownSec);
  const doorState = useHudSelector((s) => s.doorState);
  const boardingStatus = useHudSelector((s) => s.boardingStatus);
  const exitedCount = useHudSelector((s) => s.exitedCount);
  const boardedCount = useHudSelector((s) => s.boardedCount);
  const doorLockedWarning = useHudSelector((s) => s.doorLockedWarning);
  const passengerStage = useHudSelector((s) => s.passengerStage);
  const activeTicket = useHudSelector((s) => s.passengerActiveTicket);

  const nextStation =
    line.stations[nextStationIndex] ?? line.stations[line.stations.length - 1];
  const showTicketDest =
    mode === 'passenger' &&
    activeTicket &&
    (passengerStage === 'platform_waiting' ||
      passengerStage === 'platform_ready' ||
      passengerStage === 'arrived_destination');
  const nextLabel = showTicketDest ? activeTicket.toName : nextStation.name;
  const nextBangla = showTicketDest ? activeTicket.toBangla : nextStation.bangla;
  const distDisplay =
    distanceToNextM >= 1000 ? `${(distanceToNextM / 1000).toFixed(2)} km` : `${distanceToNextM} m`;
  const showDoorCounts =
    doorState === 'opening' ||
    doorState === 'open' ||
    boardingStatus === 'alighting' ||
    boardingStatus === 'boarding';

  return (
    <div className="pointer-events-auto flex flex-col gap-1 max-w-[210px] sm:max-w-[240px] min-w-0">
      <div className="bg-[rgba(12,24,30,0.88)] border border-white/14 rounded-lg overflow-hidden shadow-lg shadow-black/25">
        <div className="flex items-center justify-between gap-2 px-2.5 py-1 text-white">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: line.colorHex }}
            />
            <span className="text-[11px] font-display font-bold tracking-wide truncate">
              {nextLabel}
            </span>
          </div>
          <span className="text-[11px] font-mono-num font-bold text-[#6df2eb] shrink-0">
            {distDisplay}
          </span>
        </div>
        <div className="px-2.5 pb-1 flex items-center justify-between gap-2 text-[10px] text-[#b9cfd6]">
          <span className="truncate">{nextBangla}</span>
          <span className="flex items-center gap-1.5 font-mono-num shrink-0">
            {showSpeedLimit && <span>Lim {speedLimitKmh}</span>}
            <span className="inline-flex items-center gap-0.5 text-[#d7eceb]">
              <Users className="w-2.5 h-2.5 text-[#38d6ce]" />
              {passengerCount}
            </span>
          </span>
        </div>
        <div className="h-[3px] bg-white/10 w-full">
          <div
            className="h-full transition-all duration-150"
            style={{ width: `${progressPct}%`, backgroundColor: '#2ad1c9' }}
          />
        </div>
      </div>

      {showBrakingMarker && distanceToNextM < 120 && mode !== 'passenger' && (
        <div className="bg-[rgba(12,24,30,0.88)] border border-white/14 rounded px-2 py-0.5 flex items-center justify-between gap-2 text-[10px]">
          <span className="text-[#cde0e6]">Marker</span>
          <span
            className={`font-mono-num font-bold ${
              Math.abs(stopOffsetM) <= 1.5
                ? 'text-[#34e3b8]'
                : Math.abs(stopOffsetM) <= 4.5
                  ? 'text-[#fbbf24]'
                  : 'text-[#f87171]'
            }`}
          >
            {stopOffsetM > 0 ? '+' : ''}
            {stopOffsetM.toFixed(1)} m
          </span>
        </div>
      )}

      {doorCloseCountdownSec !== null && (
        <div className="px-2 py-0.5 rounded bg-[#d97706]/85 border border-[#fbbf24]/50 text-[10px] font-bold text-[#fef3c7] flex items-center justify-between gap-2">
          <span>Doors closing</span>
          <span className="font-mono-num">{doorCloseCountdownSec}s</span>
        </div>
      )}

      {showDoorCounts && (
        <div className="px-2 py-0.5 rounded bg-[#0E7C7B]/85 border border-[#2ad1c9]/40 text-[10px] font-semibold text-[#e6fffe] flex items-center justify-between gap-2">
          <span>
            Out {exitedCount} · In {boardedCount}
          </span>
          <span className="font-mono-num">{passengerCount}</span>
        </div>
      )}

      {doorLockedWarning && (
        <div className="bg-[rgba(168,36,46,0.94)] border border-red-300/40 rounded px-2 py-0.5 text-[10px] font-semibold text-white">
          Stop completely before opening doors
        </div>
      )}
    </div>
  );
});

const CenterTopBanners = memo(function CenterTopBanners({
  mode,
  announcementsEnabled,
}: {
  mode: GameMode;
  announcementsEnabled: boolean;
}) {
  const reduceSpeedWarning = useHudSelector((s) => s.reduceSpeedWarning);
  const closeDoorsWarning = useHudSelector((s) => s.closeDoorsWarning);
  const speedLimitKmh = useHudSelector((s) => s.speedLimitKmh);
  const announcementText = useHudSelector((s) => s.announcementText);
  const announcementBangla = useHudSelector((s) => s.announcementBangla);
  const trainingStep = useHudSelector((s) => s.trainingStep);
  const [bannerVisible, setBannerVisible] = useState(false);

  const announcementKey = `${announcementText}|${announcementBangla}`;
  useEffect(() => {
    if (!announcementsEnabled || (!announcementText && !announcementBangla)) {
      setBannerVisible(false);
      return;
    }
    setBannerVisible(true);
    const timer = window.setTimeout(() => setBannerVisible(false), 4000);
    return () => window.clearTimeout(timer);
  }, [announcementKey, announcementsEnabled, announcementText, announcementBangla]);

  return (
    <div className="flex flex-col items-center gap-1.5 min-w-0 flex-1 max-w-[420px] px-1 pointer-events-none">
      {closeDoorsWarning && (
        <div
          data-testid="close-doors-warning"
          className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[rgba(185,28,28,0.96)] border border-[#fde047]/80 text-white font-display font-bold text-xs sm:text-sm tracking-wide shadow-xl"
        >
          <DoorOpen className="w-4 h-4 text-[#fde047] shrink-0" />
          <span>আগে দরজা বন্ধ করুন</span>
        </div>
      )}

      {reduceSpeedWarning && (
        <div className="flex items-center gap-1.5 px-3 py-1 rounded-md bg-[rgba(185,28,28,0.95)] border border-[#fca5a5] text-white font-display font-extrabold text-[11px] tracking-wide shadow-lg animate-pulse">
          <ArrowDown className="w-3.5 h-3.5 stroke-[3] text-[#fde047]" />
          <span>REDUCE SPEED</span>
          <span className="font-mono-num text-[10px] bg-black/30 px-1.5 py-0.5 rounded">
            {speedLimitKmh}
          </span>
        </div>
      )}

      {bannerVisible && announcementsEnabled && (announcementText || announcementBangla) && (
        <div
          data-testid="announcement-banner"
          className="w-full max-w-[360px] bg-[rgba(10,22,28,0.92)] border border-[#2ad1c9]/40 rounded-lg px-2.5 py-1.5 text-[10px] sm:text-[11px] leading-snug shadow-lg flex items-start gap-1.5"
        >
          <Megaphone className="w-3 h-3 text-[#3ee4dc] shrink-0 mt-0.5" />
          <div className="min-w-0">
            <div className="text-[#f4f7f8] font-semibold truncate sm:whitespace-normal">
              {announcementText}
            </div>
            <div className="text-[#9ee8e4] font-medium truncate sm:whitespace-normal">
              {announcementBangla}
            </div>
          </div>
        </div>
      )}

      {mode === 'training' && (
        <div className="hidden md:flex bg-[rgba(14,34,42,0.9)] border border-[#2ad1c9]/45 rounded-md px-3 py-1 flex-col gap-0.5 shadow-md text-center">
          <div className="text-[10px] font-semibold text-[#3ee4dc]">
            Step {Math.min(trainingStep + 1, 6)}/6
          </div>
          <div className="text-[11px] text-[#f4f7f8]">
            {TRAINING_STEPS[Math.min(trainingStep, TRAINING_STEPS.length - 1)]}
          </div>
        </div>
      )}
    </div>
  );
});

const ReverseTrigger = memo(function ReverseTrigger({
  onReverseHeldChange,
}: {
  onReverseHeldChange: (held: boolean) => void;
}) {
  const reversing = useHudSelector((s) => s.reversing);
  const canReverse = useHudSelector(
    (s) =>
      (s.reversing || s.speedKmh < 0.9) &&
      s.doorState === 'closed'
  );
  const pointers = useRef<Set<number>>(new Set());
  const cbRef = useRef(onReverseHeldChange);
  cbRef.current = onReverseHeldChange;

  useEffect(() => {
    const p = pointers.current;
    return () => {
      p.clear();
      cbRef.current(false);
    };
  }, []);

  const handleDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.currentTarget.blur();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic event errors
    }
    pointers.current.add(e.pointerId);
    cbRef.current(true);
  };

  const handleUp = (e: ReactPointerEvent<HTMLButtonElement>) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size === 0) cbRef.current(false);
  };

  return (
    <button
      type="button"
      data-testid="trigger-reverse"
      onPointerDown={handleDown}
      onPointerUp={handleUp}
      onPointerCancel={handleUp}
      onLostPointerCapture={handleUp}
      onContextMenu={(e) => e.preventDefault()}
      aria-label="Hold to Reverse"
      className={`pointer-events-auto relative overflow-hidden no-touch-callout w-[78px] h-[34px] sm:w-[84px] sm:h-[36px] rounded-lg border shadow-lg shadow-black/40 flex items-center justify-center gap-1 cursor-pointer transition-colors ${
        reversing
          ? 'bg-sky-700/90 border-sky-300 text-white'
          : canReverse
            ? 'bg-[rgba(14,24,36,0.9)] border-sky-400/55 text-sky-200 active:bg-sky-700/80'
            : 'bg-[rgba(14,22,28,0.68)] border-white/15 text-[#7a9099]'
      }`}
    >
      <RotateCcw className="w-3 h-3 shrink-0" />
      <span className="text-[9px] sm:text-[10px] font-display font-extrabold tracking-wider leading-none">
        REV
      </span>
      <span className="hidden md:inline text-[9px] font-mono-num opacity-75">R</span>
    </button>
  );
});

const BrakeTrigger = memo(function BrakeTrigger({
  onBrakeHeldChange,
}: {
  onBrakeHeldChange: (held: boolean) => void;
}) {
  const brakePct = useHudSelector((s) => Math.round(Math.min(100, Math.max(0, s.brake * 100))));
  const brakeEngaged = useHudSelector((s) => s.brakeEngaged);
  const pointers = useRef<Set<number>>(new Set());
  const cbRef = useRef(onBrakeHeldChange);
  cbRef.current = onBrakeHeldChange;

  useEffect(() => {
    const p = pointers.current;
    return () => {
      p.clear();
      cbRef.current(false);
    };
  }, []);

  const handleDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.currentTarget.blur();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic event errors
    }
    pointers.current.add(e.pointerId);
    cbRef.current(true);
  };

  const handleUp = (e: ReactPointerEvent<HTMLButtonElement>) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size === 0) cbRef.current(false);
  };

  return (
    <button
      type="button"
      data-testid="trigger-brake"
      onPointerDown={handleDown}
      onPointerUp={handleUp}
      onPointerCancel={handleUp}
      onLostPointerCapture={handleUp}
      onContextMenu={(e) => e.preventDefault()}
      aria-label="Hold to Brake"
      className={`pointer-events-auto relative overflow-hidden no-touch-callout w-[78px] h-[48px] sm:w-[84px] sm:h-[50px] rounded-lg bg-[rgba(14,22,28,0.92)] border active:border-amber-200 shadow-xl shadow-black/45 flex flex-col items-center justify-center cursor-pointer ${
        brakeEngaged ? 'border-amber-300' : 'border-amber-400/55'
      }`}
    >
      <div
        className="absolute bottom-0 left-0 right-0 bg-amber-500/45 transition-[height] duration-75"
        style={{ height: `${brakePct}%` }}
      />
      <span className="relative z-10 text-[10px] sm:text-xs font-display font-extrabold tracking-wider text-amber-100 leading-none">
        BRAKE
      </span>
      <span className="relative z-10 text-[9px] font-mono-num font-bold text-white/95 mt-1 leading-none">
        {brakeEngaged ? 'HOLD' : `B-${String(brakePct).padStart(2, '0')}`}
        <span className="hidden md:inline text-amber-200/80 ml-1">S</span>
      </span>
    </button>
  );
});

const ThrottleTrigger = memo(function ThrottleTrigger({
  onThrottleHeldChange,
}: {
  onThrottleHeldChange: (held: boolean) => void;
}) {
  const throttlePct = useHudSelector((s) => Math.round(Math.min(100, Math.max(0, s.throttle * 100))));
  const reversing = useHudSelector((s) => s.reversing);
  const pointers = useRef<Set<number>>(new Set());
  const cbRef = useRef(onThrottleHeldChange);
  cbRef.current = onThrottleHeldChange;

  useEffect(() => {
    const p = pointers.current;
    return () => {
      p.clear();
      cbRef.current(false);
    };
  }, []);

  const handleDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.currentTarget.blur();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic event errors
    }
    pointers.current.add(e.pointerId);
    cbRef.current(true);
  };

  const handleUp = (e: ReactPointerEvent<HTMLButtonElement>) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size === 0) cbRef.current(false);
  };

  return (
    <button
      type="button"
      data-testid="trigger-throttle"
      onPointerDown={handleDown}
      onPointerUp={handleUp}
      onPointerCancel={handleUp}
      onLostPointerCapture={handleUp}
      onContextMenu={(e) => e.preventDefault()}
      aria-label="Hold to Move Forward"
      className="pointer-events-auto relative overflow-hidden no-touch-callout w-[82px] h-[48px] sm:w-[88px] sm:h-[50px] rounded-lg bg-[rgba(12,28,24,0.92)] border border-emerald-400/65 active:border-emerald-200 shadow-xl shadow-black/45 flex flex-col items-center justify-center cursor-pointer"
    >
      <div
        className="absolute bottom-0 left-0 right-0 bg-emerald-500/45 transition-[height] duration-75"
        style={{ height: `${reversing ? 0 : throttlePct}%` }}
      />
      <span className="relative z-10 text-[10px] sm:text-xs font-display font-extrabold tracking-wider text-emerald-100 leading-none">
        FWD
      </span>
      <span className="relative z-10 text-[9px] font-mono-num font-bold text-white/95 mt-1 leading-none">
        {reversing ? 'FWD' : `P+${String(throttlePct).padStart(2, '0')}`}
        <span className="hidden md:inline text-emerald-200/80 ml-1">W</span>
      </span>
    </button>
  );
});

const CenterActionPill = memo(function CenterActionPill({
  showSpeedLimit,
  hideSpeed = false,
  onToggleDoors,
  onHorn,
  onEmergencyBrake,
}: {
  showSpeedLimit: boolean;
  hideSpeed?: boolean;
  onToggleDoors: () => void;
  onHorn: () => void;
  onEmergencyBrake: () => void;
}) {
  const speed = useHudSelector((s) => Math.round(s.speedKmh));
  const speedLimitKmh = useHudSelector((s) => s.speedLimitKmh);
  const overspeed = useHudSelector((s) => s.speedKmh > s.speedLimitKmh + 3);
  const reversing = useHudSelector((s) => s.reversing);
  const doorsOpen = useHudSelector((s) => s.doorState === 'open' || s.doorState === 'opening');
  const emergencyBrake = useHudSelector((s) => s.emergencyBrake);

  return (
    <div className="pointer-events-auto flex items-center justify-between gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1.5 rounded-xl bg-[rgba(12,24,30,0.88)] border border-white/14 shadow-xl shadow-black/35">
      {!hideSpeed && (
        <div className="flex items-baseline gap-1 pr-1.5 sm:pr-2 border-r border-white/12">
          <span
            data-testid="hud-speed"
            className={`font-mono-num text-xl sm:text-2xl font-bold leading-none ${
              overspeed ? 'text-[#f87171]' : reversing ? 'text-sky-300' : 'text-[#f4f7f8]'
            }`}
          >
            {reversing ? 'R ' : ''}
            {speed}
          </span>
          <div className="flex flex-col leading-none">
            <span className="text-[9px] text-[#9eb6bf]">km/h</span>
            {showSpeedLimit && (
              <span className="text-[8px] font-mono-num text-[#68a3ad]">
                {reversing ? 'R15' : `L${speedLimitKmh}`}
              </span>
            )}
          </div>
        </div>
      )}

      <button
        type="button"
        data-testid="btn-doors"
        onClick={(e) => {
          e.currentTarget.blur();
          onToggleDoors();
        }}
        title="Doors (E)"
        aria-label="Toggle Doors"
        className={`h-8 px-2 sm:px-2.5 rounded-lg flex items-center gap-1 text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap ${
          doorsOpen ? 'bg-[#0E7C7B] text-white' : 'bg-white/10 hover:bg-white/18 text-[#e6f0f2]'
        }`}
      >
        {doorsOpen ? (
          <DoorOpen className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <DoorClosed className="w-3.5 h-3.5 shrink-0" />
        )}
        <span className={hideSpeed ? 'hidden' : 'hidden sm:inline'}>Doors</span>
      </button>

      <button
        type="button"
        data-testid="btn-horn"
        onClick={(e) => {
          e.currentTarget.blur();
          onHorn();
        }}
        title="Horn (H)"
        aria-label="Sound Horn"
        className="h-8 px-2 sm:px-2.5 rounded-lg bg-white/10 hover:bg-white/18 text-[#e6f0f2] text-[11px] font-semibold cursor-pointer flex items-center gap-1 whitespace-nowrap"
      >
        <Megaphone className="w-3.5 h-3.5 shrink-0" />
        <span className={hideSpeed ? 'hidden' : 'hidden sm:inline'}>Horn</span>
      </button>

      <button
        type="button"
        data-testid="btn-ebrake"
        onClick={(e) => {
          e.currentTarget.blur();
          onEmergencyBrake();
        }}
        title="Emergency Brake (Space)"
        aria-label="Emergency Brake"
        className={`h-8 px-2 sm:px-2.5 rounded-lg flex items-center gap-1 text-[11px] font-bold cursor-pointer transition-colors whitespace-nowrap ${
          emergencyBrake
            ? 'bg-red-600 text-white border border-red-300/70'
            : 'bg-red-600/25 hover:bg-red-600/45 border border-red-400/40 text-red-200'
        }`}
      >
        <OctagonAlert className="w-3.5 h-3.5 shrink-0" />
        <span className={hideSpeed ? 'hidden' : 'hidden sm:inline'}>E-Brake</span>
      </button>
    </div>
  );
});

const PassengerBottomSection = memo(function PassengerBottomSection({
  line,
  onToggleDoors,
  onHorn,
  onBoardTrain,
  onExitTrain,
}: {
  line: LineDef;
  onToggleDoors: () => void;
  onHorn: () => void;
  onBoardTrain: () => void;
  onExitTrain: () => void;
}) {
  const passengerStage = useHudSelector((s) => s.passengerStage);
  const activeTicket = useHudSelector((s) => s.passengerActiveTicket);
  const currentStationIndex = useHudSelector((s) => s.currentStationIndex);
  const arrivalSec = useHudSelector((s) => s.passengerArrivalCountdownSec);
  const speed = useHudSelector((s) => Math.round(s.speedKmh));
  const overspeed = useHudSelector((s) => s.speedKmh > s.speedLimitKmh + 3);
  const doorsOpen = useHudSelector((s) => s.doorState === 'open' || s.doorState === 'opening');

  if (
    passengerStage === 'booking' ||
    passengerStage === 'confirmed' ||
    passengerStage === 'trip_complete'
  ) {
    return null;
  }

  if (passengerStage === 'platform_waiting') {
    return (
      <div
        data-testid="platform-waiting-card"
        className="pointer-events-auto bg-[rgba(12,24,30,0.94)] border border-[#2ad1c9]/50 rounded-xl px-4 py-3 max-w-sm w-full shadow-2xl shadow-black/40 flex flex-col gap-2"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="font-display font-bold text-sm text-white truncate">
              {activeTicket?.fromName ?? line.stations[0].name} Platform
            </div>
            <div className="text-[11px] text-[#9edbd8] truncate">
              {activeTicket?.fromBangla ?? line.stations[0].bangla} · To {activeTicket?.toName}
            </div>
          </div>
          <span className="px-2 py-0.5 rounded bg-[#0E7C7B]/40 border border-[#2ad1c9]/45 font-mono-num text-[11px] font-bold text-[#7ef4ee] shrink-0">
            {arrivalSec !== null && arrivalSec > 0 ? `${arrivalSec}s` : 'Arriving'}
          </span>
        </div>
        <div className="flex items-center justify-between text-xs font-semibold text-[#e6f5f6]">
          <span>
            {arrivalSec !== null && arrivalSec > 0
              ? `Next train in ${arrivalSec}s...`
              : 'Train pulling in...'}
          </span>
          <span className="text-[10px] text-[#9ec4ce]">Stand behind PSD</span>
        </div>
        <div className="h-1 w-full rounded-full bg-white/10 overflow-hidden">
          <div
            className="h-full bg-[#2ad1c9] transition-all duration-300"
            style={{ width: `${Math.min(100, Math.max(10, ((8 - (arrivalSec ?? 0)) / 8) * 100))}%` }}
          />
        </div>
      </div>
    );
  }

  if (passengerStage === 'platform_ready') {
    return (
      <div
        data-testid="platform-ready-card"
        className="pointer-events-auto bg-[rgba(12,24,30,0.94)] border border-[#4ade80]/55 rounded-xl px-4 py-3 max-w-sm w-full shadow-2xl shadow-black/40 flex flex-col gap-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="font-display font-bold text-sm text-white truncate">
              {activeTicket?.fromName ?? line.stations[0].name} · Doors Open
            </div>
            <div className="text-[11px] text-[#9edbd8] truncate">
              {activeTicket?.id} → {activeTicket?.toName}
            </div>
          </div>
          <span className="px-2 py-0.5 rounded bg-[#16a34a]/30 border border-[#4ade80]/50 text-[10px] font-bold text-[#bbf7d0] shrink-0">
            Ready
          </span>
        </div>
        <button
          type="button"
          data-testid="board-train-btn"
          onClick={onBoardTrain}
          className="w-full py-2.5 px-4 rounded-lg bg-[#16a34a] hover:bg-[#15803d] text-white font-display font-bold text-sm cursor-pointer transition-colors"
        >
          Board Train
        </button>
      </div>
    );
  }

  if (passengerStage === 'arrived_destination') {
    const currentStation = line.stations[currentStationIndex] ?? line.stations[0];
    return (
      <div
        data-testid="arrived-destination-card"
        className="pointer-events-auto bg-[rgba(12,24,30,0.95)] border border-[#2ad1c9]/65 rounded-xl px-4 py-3 max-w-sm w-full shadow-2xl shadow-black/45 flex flex-col gap-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="font-display font-bold text-sm text-white truncate">
              Arrived at {activeTicket?.toName ?? currentStation.name}
            </div>
            <div className="text-[11px] text-[#9ee8e4] truncate">
              {activeTicket?.toBangla ?? currentStation.bangla} · Doors Open
            </div>
          </div>
          <DoorOpen className="w-4 h-4 text-[#4ade80] shrink-0" />
        </div>
        <button
          type="button"
          data-testid="exit-train-btn"
          onClick={onExitTrain}
          className="w-full py-2.5 px-4 rounded-lg bg-[#0E7C7B] hover:bg-[#129998] text-white font-display font-bold text-sm cursor-pointer transition-colors"
        >
          Exit Train
        </button>
      </div>
    );
  }

  return (
    <div className="pointer-events-auto flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[rgba(12,24,30,0.88)] border border-white/14 shadow-xl shadow-black/35 max-w-full overflow-x-auto">
      <div className="flex items-baseline gap-1 pr-2 border-r border-white/12 shrink-0">
        <span
          className={`font-mono-num text-xl font-bold leading-none ${
            overspeed ? 'text-[#f87171]' : 'text-[#f4f7f8]'
          }`}
        >
          {speed}
        </span>
        <span className="text-[9px] text-[#9eb6bf]">km/h</span>
      </div>

      <div className="flex items-center gap-1 pl-1 border-l border-white/12 shrink-0">
        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleDoors();
          }}
          aria-label="Toggle Doors"
          className={`h-8 px-2 rounded-md flex items-center gap-1 text-[11px] font-semibold cursor-pointer ${
            doorsOpen ? 'bg-[#0E7C7B] text-white' : 'bg-white/10 hover:bg-white/18 text-[#e6f0f2]'
          }`}
        >
          {doorsOpen ? <DoorOpen className="w-3.5 h-3.5" /> : <DoorClosed className="w-3.5 h-3.5" />}
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onHorn();
          }}
          aria-label="Sound Horn"
          className="h-8 px-2 rounded-md bg-white/10 hover:bg-white/18 text-[#e6f0f2] cursor-pointer flex items-center"
        >
          <Megaphone className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
});

const TopRightMenu = memo(function TopRightMenu({
  mode,
  weather,
  muted,
  announcementsMuted,
  toggles,
  economy,
  onEmergencyBrake,
  onToggleDoors,
  onHorn,
  onToggleHeadlights,
  onToggleWipers,
  onToggleAutoPilot,
  onResetView,
  onCycleWeather,
  onOpenMap,
  onOpenShop,
  onOpenSettings,
  onToggleMute,
  onToggleAnnouncementsMute,
  onSetCamera,
  onPause,
  fpsRef,
}: Omit<
  DrivingHudProps,
  'line' | 'mapOpen' | 'onThrottleHeldChange' | 'onBrakeHeldChange' | 'onReverseHeldChange' | 'onBoardTrain' | 'onExitTrain'
>) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [cameraMenuOpen, setCameraMenuOpen] = useState(false);
  const [showFps, setShowFps] = useState(true);
  const headlightsOn = useHudSelector((s) => s.headlightsOn);
  const wipersOn = useHudSelector((s) => s.wipersOn);
  const peakActive = useHudSelector((s) => s.peakActive);
  const cameraMode = useHudSelector((s) => s.cameraMode);
  const cameraModes: { id: CameraMode; label: string }[] = [
    { id: 'cockpit', label: 'Cockpit' },
    { id: 'chase', label: 'Chase' },
    { id: 'passenger', label: 'Passenger' },
    { id: 'orbit', label: 'Orbit' },
  ];
  return (
    <div className="pointer-events-auto relative flex flex-col items-end shrink-0">
      <div className="flex items-center gap-1">
        <button
          type="button"
          data-testid="hud-menu-toggle"
          onClick={(e) => {
            e.currentTarget.blur();
            setCameraMenuOpen(false);
            setMenuOpen((v) => !v);
          }}
          aria-label={menuOpen ? 'Close Menu' : 'Open Menu'}
          aria-expanded={menuOpen}
          title="Controls & Menu"
          className={`h-9 w-9 flex items-center justify-center rounded-lg border shadow-lg shadow-black/25 cursor-pointer transition-colors ${
            menuOpen
              ? 'bg-[#0E7C7B] border-[#3ee4dc]/60 text-white'
              : 'bg-[rgba(12,24,30,0.88)] border-white/14 hover:bg-[rgba(20,38,46,0.94)] text-[#e6f0f2]'
          }`}
        >
          {menuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
        </button>

        <button
          type="button"
          data-testid="hud-pause-btn"
          onClick={(e) => {
            e.currentTarget.blur();
            setMenuOpen(false);
            setCameraMenuOpen(false);
            onPause();
          }}
          aria-label="Pause Simulation"
          title="Pause (Esc)"
          className="h-9 w-9 flex items-center justify-center rounded-lg bg-[rgba(12,24,30,0.88)] border border-white/14 hover:bg-[rgba(20,38,46,0.94)] text-[#e6f0f2] shadow-lg shadow-black/25 cursor-pointer"
        >
          <Pause className="w-4 h-4" />
        </button>

        <button
          type="button"
          data-testid="hud-camera-toggle"
          onClick={(e) => {
            e.currentTarget.blur();
            setMenuOpen(false);
            setCameraMenuOpen((v) => !v);
          }}
          aria-label={cameraMenuOpen ? 'Close Camera Options' : 'Camera Options'}
          aria-expanded={cameraMenuOpen}
          title="Camera"
          className={`h-9 w-9 flex items-center justify-center rounded-lg border shadow-lg shadow-black/25 cursor-pointer transition-colors ${
            cameraMenuOpen
              ? 'bg-[#0E7C7B] border-[#3ee4dc]/60 text-white'
              : 'bg-[rgba(12,24,30,0.88)] border-white/14 hover:bg-[rgba(20,38,46,0.94)] text-[#e6f0f2]'
          }`}
        >
          <Camera className="w-4 h-4" />
        </button>
      </div>

      {cameraMenuOpen && (
        <div
          data-testid="camera-menu-panel"
          className="absolute top-11 right-0 z-30 w-[184px] flex flex-col gap-1 p-2 rounded-xl bg-[rgba(12,24,30,0.96)] border border-white/15 shadow-2xl shadow-black/50"
        >
          {cameraModes.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              aria-pressed={cameraMode === id}
              onClick={(e) => {
                e.currentTarget.blur();
                onSetCamera(id);
                setCameraMenuOpen(false);
              }}
              className={`flex min-h-9 items-center gap-2 px-2.5 rounded-lg text-left text-xs font-semibold cursor-pointer ${
                cameraMode === id
                  ? 'bg-[#0E7C7B] text-white'
                  : 'text-[#d3e2e7] hover:bg-white/10'
              }`}
            >
              <Camera className="h-3.5 w-3.5 text-[#5cf0e8]" />
              <span>{label}</span>
            </button>
          ))}
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onResetView();
              setCameraMenuOpen(false);
            }}
            className="mt-1 flex min-h-9 items-center gap-2 px-2.5 rounded-lg border-t border-white/10 text-left text-xs font-semibold text-[#d3e2e7] hover:bg-white/10 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5 text-[#9edbd8]" />
            <span>Recentre view</span>
          </button>
        </div>
      )}

      {/* Kept mounted via hidden class so fpsRef receives direct engine updates safely */}
      <div
        data-testid="hud-menu-panel"
        className={`${
          menuOpen ? 'flex' : 'hidden'
        } absolute top-11 right-0 z-30 w-[236px] flex-col gap-2 p-2.5 rounded-xl bg-[rgba(12,24,30,0.96)] border border-white/15 shadow-2xl shadow-black/50`}
      >
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
          <div className="flex items-center gap-1.5 text-xs font-mono-num text-[#f4f7f8]">
            <span className="font-bold">৳{economy.walletBdt}</span>
            {peakActive && <span className="text-[10px] text-[#fbbf24] font-semibold">1.5x</span>}
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              setShowFps((v) => !v);
            }}
            className="h-6 px-2 rounded bg-black/40 hover:bg-white/12 border border-white/10 text-[10px] font-mono-num font-semibold text-[#5cf0e8] cursor-pointer"
          >
            <span ref={fpsRef} className={showFps ? '' : 'hidden'}>
              -- FPS
            </span>
            {!showFps && <span className="text-[#8fb0ba]">FPS Off</span>}
          </button>
        </div>

        <div className={`grid gap-1.5 ${mode !== 'passenger' ? 'grid-cols-3' : 'grid-cols-2'}`}>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleHeadlights();
            }}
            className={`flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 rounded-lg border text-[10px] font-semibold cursor-pointer ${
              headlightsOn
                ? 'bg-[#d9a441]/25 border-[#fde68a]/45 text-[#fde68a]'
                : 'bg-white/5 border-white/10 text-[#b7cbd2] hover:bg-white/10'
            }`}
          >
            <Lightbulb className="w-3.5 h-3.5" />
            <span>Lights</span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleWipers();
            }}
            className={`flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 rounded-lg border text-[10px] font-semibold cursor-pointer ${
              wipersOn
                ? 'bg-[#0E7C7B]/55 border-[#2ad1c9]/50 text-white'
                : 'bg-white/5 border-white/10 text-[#b7cbd2] hover:bg-white/10'
            }`}
          >
            <Wind className="w-3.5 h-3.5" />
            <span>Wipers</span>
          </button>

          {mode !== 'passenger' && (
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleAutoPilot();
              }}
              className={`flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 rounded-lg border text-[10px] font-semibold cursor-pointer ${
                toggles.autoPilot
                  ? 'bg-[#0E7C7B]/70 border-[#3ee4dc]/60 text-white'
                  : 'bg-white/5 border-white/10 text-[#b7cbd2] hover:bg-white/10'
              }`}
            >
              <Bot className="w-3.5 h-3.5" />
              <span>Auto</span>
            </button>
          )}
        </div>

        {mode !== 'passenger' && (
          <CenterActionPill
            showSpeedLimit={false}
            hideSpeed
            onToggleDoors={onToggleDoors}
            onHorn={onHorn}
            onEmergencyBrake={onEmergencyBrake}
          />
        )}

        <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-white/10 text-[11px] font-semibold text-[#e6f0f2]">
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onResetView();
            }}
            className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-white/5 hover:bg-white/12 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 text-[#9edbd8] shrink-0" />
            <span className="truncate">Reset View</span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onCycleWeather();
            }}
            className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-white/5 hover:bg-white/12 cursor-pointer capitalize"
          >
            <CloudRain className="w-3.5 h-3.5 text-[#93c5fd] shrink-0" />
            <span className="truncate">{weather}</span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              setMenuOpen(false);
              onOpenMap();
            }}
            className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-white/5 hover:bg-white/12 cursor-pointer"
          >
            <MapIcon className="w-3.5 h-3.5 text-[#34d399] shrink-0" />
            <span>Map (M)</span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              setMenuOpen(false);
              onOpenShop();
            }}
            className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-white/5 hover:bg-white/12 cursor-pointer"
          >
            <ShoppingBag className="w-3.5 h-3.5 text-[#fbbf24] shrink-0" />
            <span>Shop</span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              setMenuOpen(false);
              onOpenSettings();
            }}
            className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-white/5 hover:bg-white/12 cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5 text-[#cbd5e1] shrink-0" />
            <span>Settings</span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleAnnouncementsMute();
            }}
            className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-white/5 hover:bg-white/12 cursor-pointer ${
              announcementsMuted ? 'text-[#fca5a5]' : 'text-[#e6f0f2]'
            }`}
          >
            {announcementsMuted ? (
              <MegaphoneOff className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Megaphone className="w-3.5 h-3.5 text-[#5cf0e8] shrink-0" />
            )}
            <span>{announcementsMuted ? 'Voice Off' : 'Voice On'}</span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-white/5 hover:bg-white/12 cursor-pointer ${
              muted ? 'text-[#fca5a5]' : 'text-[#e6f0f2]'
            }`}
          >
            {muted ? (
              <VolumeX className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Volume2 className="w-3.5 h-3.5 text-[#34d399] shrink-0" />
            )}
            <span>{muted ? 'Audio Off' : 'Audio On'}</span>
          </button>
        </div>
      </div>
    </div>
  );
});

export function DrivingHud(props: DrivingHudProps) {
  const cameraMode = useHudSelector((snapshot) => snapshot.cameraMode);
  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between safe-hud-pad">
      <div className="flex w-full shrink-0 flex-col items-center gap-1">
        <div className="flex items-start justify-between gap-2 w-full">
          <div className="relative flex shrink-0 flex-col items-start gap-1.5">
            <NextStationCard
              line={props.line}
              mode={props.mode}
              showSpeedLimit={props.toggles.speedLimitHud}
              showBrakingMarker={props.toggles.brakingDistanceIndicator}
            />
            {cameraMode !== 'cockpit' && !props.mapOpen && (
              <Suspense fallback={null}>
                <MapMiniMap lineId={props.line.id} />
              </Suspense>
            )}
          </div>

          <CenterTopBanners
            mode={props.mode}
            announcementsEnabled={props.toggles.bilingualAnnouncements}
          />

          <TopRightMenu
            mode={props.mode}
            weather={props.weather}
            muted={props.muted}
            announcementsMuted={props.announcementsMuted}
            toggles={props.toggles}
            economy={props.economy}
            onEmergencyBrake={props.onEmergencyBrake}
            onToggleDoors={props.onToggleDoors}
            onHorn={props.onHorn}
            onToggleHeadlights={props.onToggleHeadlights}
            onToggleWipers={props.onToggleWipers}
            onToggleAutoPilot={props.onToggleAutoPilot}
            onResetView={props.onResetView}
            onCycleWeather={props.onCycleWeather}
            onOpenMap={props.onOpenMap}
            onOpenShop={props.onOpenShop}
            onOpenSettings={props.onOpenSettings}
            onToggleMute={props.onToggleMute}
            onToggleAnnouncementsMute={props.onToggleAnnouncementsMute}
            onSetCamera={props.onSetCamera}
            onPause={props.onPause}
            fpsRef={props.fpsRef}
          />
        </div>

      </div>

      {/* Bottom Row: Compact Trigger Controls / Passenger Cards */}
      <div className="flex flex-col items-center gap-1 w-full">
        {props.mode === 'passenger' ? (
          <PassengerBottomSection
            line={props.line}
            onToggleDoors={props.onToggleDoors}
            onHorn={props.onHorn}
            onBoardTrain={props.onBoardTrain}
            onExitTrain={props.onExitTrain}
          />
        ) : (
          <div className="flex items-end justify-between gap-2 w-full">
            <div className="flex flex-col items-start gap-1.5">
              <ReverseTrigger onReverseHeldChange={props.onReverseHeldChange} />
              <BrakeTrigger onBrakeHeldChange={props.onBrakeHeldChange} />
            </div>
            <ThrottleTrigger onThrottleHeldChange={props.onThrottleHeldChange} />
          </div>
        )}
      </div>
    </div>
  );
}
