import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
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
import type {
  CameraMode,
  EconomyState,
  FeatureToggles,
  GameMode,
  HudSnapshot,
  LineDef,
  WeatherMode,
} from '../game/systems/types';

interface DrivingHudProps {
  hud: HudSnapshot;
  line: LineDef;
  mode: GameMode;
  weather: WeatherMode;
  muted: boolean;
  announcementsMuted: boolean;
  toggles: FeatureToggles;
  economy: EconomyState;
  onThrottleChange: (v: number) => void;
  onBrakeChange: (v: number) => void;
  onThrottleHeldChange: (held: boolean) => void;
  onBrakeHeldChange: (held: boolean) => void;
  onEmergencyBrake: () => void;
  onToggleDoors: () => void;
  onHorn: () => void;
  onToggleHeadlights: () => void;
  onToggleWipers: () => void;
  onCycleCamera: () => void;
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
  onPassengerTapIn: (fare: number) => void;
  onBoardTrain: () => void;
  onExitTrain: () => void;
  tapError: string | null;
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

export function DrivingHud({
  hud,
  line,
  mode,
  weather,
  muted,
  announcementsMuted,
  toggles,
  economy,
  onThrottleChange,
  onBrakeChange,
  onThrottleHeldChange,
  onBrakeHeldChange,
  onEmergencyBrake,
  onToggleDoors,
  onHorn,
  onToggleHeadlights,
  onToggleWipers,
  onCycleCamera,
  onSetCamera,
  onResetView,
  onCycleWeather,
  onToggleAutoPilot,
  onOpenMap,
  onOpenShop,
  onOpenSettings,
  onToggleMute,
  onToggleAnnouncementsMute,
  onPause,
  onPassengerTapIn,
  onBoardTrain,
  onExitTrain,
  tapError,
  fpsRef,
}: DrivingHudProps) {
  void onThrottleChange;
  void onBrakeChange;
  void onPassengerTapIn;
  void tapError;

  const [menuOpen, setMenuOpen] = useState(false);
  const [showFps, setShowFps] = useState(true);
  const [bannerVisible, setBannerVisible] = useState(false);

  const brakePointers = useRef<Set<number>>(new Set());
  const throttlePointers = useRef<Set<number>>(new Set());
  const brakeHeldCbRef = useRef(onBrakeHeldChange);
  const throttleHeldCbRef = useRef(onThrottleHeldChange);
  brakeHeldCbRef.current = onBrakeHeldChange;
  throttleHeldCbRef.current = onThrottleHeldChange;

  // Release any held touch trigger cleanly if HUD unmounts
  useEffect(() => {
    const bp = brakePointers.current;
    const tp = throttlePointers.current;
    return () => {
      bp.clear();
      tp.clear();
      brakeHeldCbRef.current(false);
      throttleHeldCbRef.current(false);
    };
  }, []);

  // Auto-hide announcement banner after 4 seconds
  const announcementKey = `${hud.announcementText}|${hud.announcementBangla}`;
  useEffect(() => {
    if (!toggles.bilingualAnnouncements || (!hud.announcementText && !hud.announcementBangla)) {
      setBannerVisible(false);
      return;
    }
    setBannerVisible(true);
    const timer = window.setTimeout(() => {
      setBannerVisible(false);
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [announcementKey, toggles.bilingualAnnouncements, hud.announcementText, hud.announcementBangla]);

  const currentStation = line.stations[hud.currentStationIndex] ?? line.stations[0];
  const nextStation =
    line.stations[hud.nextStationIndex] ?? line.stations[line.stations.length - 1];
  const progressPct = Math.round(
    Math.min(100, Math.max(0, (hud.distanceAlongM / Math.max(hud.totalLengthM, 1)) * 100))
  );
  const overspeed = hud.speedKmh > hud.speedLimitKmh + 3;
  const distDisplayM = Math.max(0, Math.round(hud.distanceToNextM));
  const distDisplay =
    distDisplayM >= 1000 ? `${(distDisplayM / 1000).toFixed(2)} km` : `${distDisplayM} m`;

  const activeTicket = hud.passengerActiveTicket;
  const showTicketDest =
    mode === 'passenger' &&
    activeTicket &&
    (hud.passengerStage === 'platform_waiting' ||
      hud.passengerStage === 'platform_ready' ||
      hud.passengerStage === 'arrived_destination');
  const nextLabel = showTicketDest ? activeTicket.toName : nextStation.name;
  const nextBangla = showTicketDest ? activeTicket.toBangla : nextStation.bangla;
  const showDoorCounts =
    hud.doorState === 'opening' ||
    hud.doorState === 'open' ||
    hud.boardingStatus === 'alighting' ||
    hud.boardingStatus === 'boarding';

  const throttlePct = Math.round(Math.min(100, Math.max(0, hud.throttle * 100)));
  const brakePct = Math.round(Math.min(100, Math.max(0, hud.brake * 100)));

  const handleBrakeDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.currentTarget.blur();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture errors on synthetic events
    }
    brakePointers.current.add(e.pointerId);
    onBrakeHeldChange(true);
  };

  const handleBrakeUp = (e: ReactPointerEvent<HTMLButtonElement>) => {
    brakePointers.current.delete(e.pointerId);
    if (brakePointers.current.size === 0) {
      onBrakeHeldChange(false);
    }
  };

  const handleThrottleDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.currentTarget.blur();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture errors on synthetic events
    }
    throttlePointers.current.add(e.pointerId);
    onThrottleHeldChange(true);
  };

  const handleThrottleUp = (e: ReactPointerEvent<HTMLButtonElement>) => {
    throttlePointers.current.delete(e.pointerId);
    if (throttlePointers.current.size === 0) {
      onThrottleHeldChange(false);
    }
  };

  const doorsOpen = hud.doorState === 'open' || hud.doorState === 'opening';
  const cameraLabel =
    hud.cameraMode === 'cockpit'
      ? 'Cockpit'
      : hud.cameraMode === 'passenger'
        ? 'Cabin'
        : hud.cameraMode === 'chase'
          ? 'Exterior'
          : 'Orbit';

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between safe-hud-pad">
      {/* Top Perimeter Row */}
      <div className="flex items-start justify-between gap-2 w-full">
        {/* Top-Left Ultra-Compact Next-Station Card */}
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
                {toggles.speedLimitHud && <span>Lim {hud.speedLimitKmh}</span>}
                <span className="inline-flex items-center gap-0.5 text-[#d7eceb]">
                  <Users className="w-2.5 h-2.5 text-[#38d6ce]" />
                  {hud.passengerCount}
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

          {/* Conditional micro chips */}
          {toggles.brakingDistanceIndicator &&
            Math.abs(hud.distanceToNextM) < 120 &&
            mode !== 'passenger' && (
              <div className="bg-[rgba(12,24,30,0.88)] border border-white/14 rounded px-2 py-0.5 flex items-center justify-between gap-2 text-[10px]">
                <span className="text-[#cde0e6]">Marker</span>
                <span
                  className={`font-mono-num font-bold ${
                    Math.abs(hud.stopOffsetM) <= 1.5
                      ? 'text-[#34e3b8]'
                      : Math.abs(hud.stopOffsetM) <= 4.5
                        ? 'text-[#fbbf24]'
                        : 'text-[#f87171]'
                  }`}
                >
                  {hud.stopOffsetM > 0 ? '+' : ''}
                  {hud.stopOffsetM.toFixed(1)} m
                </span>
              </div>
            )}

          {hud.doorCloseCountdownSec !== null && (
            <div className="px-2 py-0.5 rounded bg-[#d97706]/85 border border-[#fbbf24]/50 text-[10px] font-bold text-[#fef3c7] flex items-center justify-between gap-2">
              <span>Doors closing</span>
              <span className="font-mono-num">{hud.doorCloseCountdownSec}s</span>
            </div>
          )}

          {showDoorCounts && (
            <div className="px-2 py-0.5 rounded bg-[#0E7C7B]/85 border border-[#2ad1c9]/40 text-[10px] font-semibold text-[#e6fffe] flex items-center justify-between gap-2">
              <span>
                Out {hud.exitedCount} · In {hud.boardedCount}
              </span>
              <span className="font-mono-num">{hud.passengerCount}</span>
            </div>
          )}

          {hud.doorLockedWarning && (
            <div className="bg-[rgba(168,36,46,0.94)] border border-red-300/40 rounded px-2 py-0.5 text-[10px] font-semibold text-white">
              Stop completely before opening doors
            </div>
          )}
        </div>

        {/* Top-Center: Auto-hiding Announcement Banner, Speed Warning, Training Tip */}
        <div className="flex flex-col items-center gap-1.5 min-w-0 flex-1 max-w-[420px] px-1 pointer-events-none">
          {hud.reduceSpeedWarning && (
            <div className="flex items-center gap-1.5 px-3 py-1 rounded-md bg-[rgba(185,28,28,0.95)] border border-[#fca5a5] text-white font-display font-extrabold text-[11px] tracking-wide shadow-lg animate-pulse">
              <ArrowDown className="w-3.5 h-3.5 stroke-[3] text-[#fde047]" />
              <span>REDUCE SPEED</span>
              <span className="font-mono-num text-[10px] bg-black/30 px-1.5 py-0.5 rounded">
                {hud.speedLimitKmh}
              </span>
            </div>
          )}

          {bannerVisible && toggles.bilingualAnnouncements && (hud.announcementText || hud.announcementBangla) && (
            <div
              data-testid="announcement-banner"
              className="w-full max-w-[360px] bg-[rgba(10,22,28,0.92)] border border-[#2ad1c9]/40 rounded-lg px-2.5 py-1.5 text-[10px] sm:text-[11px] leading-snug shadow-lg flex items-start gap-1.5"
            >
              <Megaphone className="w-3 h-3 text-[#3ee4dc] shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="text-[#f4f7f8] font-semibold truncate sm:whitespace-normal">
                  {hud.announcementText}
                </div>
                <div className="text-[#9ee8e4] font-medium truncate sm:whitespace-normal">
                  {hud.announcementBangla}
                </div>
              </div>
            </div>
          )}

          {mode === 'training' && (
            <div className="hidden md:flex bg-[rgba(14,34,42,0.9)] border border-[#2ad1c9]/45 rounded-md px-3 py-1 flex-col gap-0.5 shadow-md text-center">
              <div className="text-[10px] font-semibold text-[#3ee4dc]">
                Step {Math.min(hud.trainingStep + 1, 6)}/6
              </div>
              <div className="text-[11px] text-[#f4f7f8]">
                {TRAINING_STEPS[Math.min(hud.trainingStep, TRAINING_STEPS.length - 1)]}
              </div>
            </div>
          )}
        </div>

        {/* Top-Right: Single Collapsible Menu + Pause */}
        <div className="pointer-events-auto relative flex flex-col items-end shrink-0">
          <div className="flex items-center gap-1">
            <button
              type="button"
              data-testid="hud-menu-toggle"
              onClick={(e) => {
                e.currentTarget.blur();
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
                onPause();
              }}
              aria-label="Pause Simulation"
              title="Pause (Esc)"
              className="h-9 w-9 flex items-center justify-center rounded-lg bg-[rgba(12,24,30,0.88)] border border-white/14 hover:bg-[rgba(20,38,46,0.94)] text-[#e6f0f2] shadow-lg shadow-black/25 cursor-pointer"
            >
              <Pause className="w-4 h-4" />
            </button>
          </div>

          {/* Keep menu DOM mounted via hidden so fpsRef stays alive for direct engine writes */}
          <div
            data-testid="hud-menu-panel"
            className={`${
              menuOpen ? 'flex' : 'hidden'
            } absolute top-11 right-0 z-30 w-[236px] flex-col gap-2 p-2.5 rounded-xl bg-[rgba(12,24,30,0.96)] border border-white/15 shadow-2xl shadow-black/50`}
          >
            {/* Wallet & FPS row */}
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
              <div className="flex items-center gap-1.5 text-xs font-mono-num text-[#f4f7f8]">
                <span className="font-bold">৳{economy.walletBdt}</span>
                {hud.peakActive && (
                  <span className="text-[10px] text-[#fbbf24] font-semibold">1.5x</span>
                )}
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

            {/* Train Systems: Lights, Wipers, Auto */}
            <div className={`grid gap-1.5 ${mode !== 'passenger' ? 'grid-cols-3' : 'grid-cols-2'}`}>
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleHeadlights();
                }}
                className={`flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 rounded-lg border text-[10px] font-semibold cursor-pointer ${
                  hud.headlightsOn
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
                  hud.wipersOn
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

            {/* Utility Actions Grid */}
            <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-white/10 text-[11px] font-semibold text-[#e6f0f2]">
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onCycleCamera();
                }}
                className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-white/5 hover:bg-white/12 cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5 text-[#5cf0e8] shrink-0" />
                <span className="truncate">{cameraLabel} (C)</span>
              </button>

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
                <span>Map</span>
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
      </div>

      {/* Bottom Row: Compact Trigger Controls / Passenger Cards */}
      <div className="flex flex-col items-center gap-1 w-full">
        {mode === 'passenger' &&
        (hud.passengerStage === 'booking' ||
          hud.passengerStage === 'confirmed' ||
          hud.passengerStage === 'trip_complete') ? null : mode === 'passenger' &&
          hud.passengerStage === 'platform_waiting' ? (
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
                {hud.passengerArrivalCountdownSec !== null && hud.passengerArrivalCountdownSec > 0
                  ? `${hud.passengerArrivalCountdownSec}s`
                  : 'Arriving'}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs font-semibold text-[#e6f5f6]">
              <span>
                {hud.passengerArrivalCountdownSec !== null && hud.passengerArrivalCountdownSec > 0
                  ? `Next train in ${hud.passengerArrivalCountdownSec}s...`
                  : 'Train pulling in...'}
              </span>
              <span className="text-[10px] text-[#9ec4ce]">Stand behind PSD</span>
            </div>
            <div className="h-1 w-full rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-[#2ad1c9] transition-all duration-300"
                style={{
                  width: `${Math.min(
                    100,
                    Math.max(10, ((8 - (hud.passengerArrivalCountdownSec ?? 0)) / 8) * 100)
                  )}%`,
                }}
              />
            </div>
          </div>
        ) : mode === 'passenger' && hud.passengerStage === 'platform_ready' ? (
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
        ) : mode === 'passenger' && hud.passengerStage === 'arrived_destination' ? (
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
        ) : mode !== 'passenger' ? (
          /* Captain & Training: Bottom-Left BRAKE | Compact Center Speed + Doors/Horn/E-Brake | Bottom-Right THROTTLE */
          <div className="flex items-end justify-between gap-2 w-full">
            {/* Hold-to-press BRAKE trigger */}
            <button
              type="button"
              data-testid="trigger-brake"
              onPointerDown={handleBrakeDown}
              onPointerUp={handleBrakeUp}
              onPointerCancel={handleBrakeUp}
              onLostPointerCapture={handleBrakeUp}
              onContextMenu={(e) => e.preventDefault()}
              aria-label="Hold to Brake"
              className="pointer-events-auto relative overflow-hidden touch-none select-none w-[92px] h-[64px] md:w-[108px] md:h-[52px] rounded-xl bg-[rgba(14,22,28,0.88)] border border-amber-400/50 active:border-amber-300 shadow-xl shadow-black/40 flex flex-col items-center justify-center cursor-pointer"
            >
              <div
                className="absolute bottom-0 left-0 right-0 bg-amber-500/40 transition-[height] duration-75"
                style={{ height: `${brakePct}%` }}
              />
              <span className="relative z-10 text-[11px] font-display font-extrabold tracking-wider text-amber-200 leading-none">
                BRAKE
              </span>
              <span className="relative z-10 text-[10px] font-mono-num font-bold text-white mt-1 leading-none">
                B-{String(brakePct).padStart(2, '0')}
                <span className="hidden md:inline text-amber-200/75 ml-1">S</span>
              </span>
            </button>

            {/* Compact Speed & Primary Action Pill */}
            <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1.5 rounded-xl bg-[rgba(12,24,30,0.88)] border border-white/14 shadow-xl shadow-black/35">
              <div className="flex items-baseline gap-1 pr-1.5 sm:pr-2 border-r border-white/12">
                <span
                  data-testid="hud-speed"
                  className={`font-mono-num text-xl sm:text-2xl font-bold leading-none ${
                    overspeed ? 'text-[#f87171]' : 'text-[#f4f7f8]'
                  }`}
                >
                  {Math.round(hud.speedKmh)}
                </span>
                <div className="flex flex-col leading-none">
                  <span className="text-[9px] text-[#9eb6bf]">km/h</span>
                  {toggles.speedLimitHud && (
                    <span className="text-[8px] font-mono-num text-[#68a3ad]">
                      L{hud.speedLimitKmh}
                    </span>
                  )}
                </div>
              </div>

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
                  doorsOpen
                    ? 'bg-[#0E7C7B] text-white'
                    : 'bg-white/10 hover:bg-white/18 text-[#e6f0f2]'
                }`}
              >
                {doorsOpen ? (
                  <DoorOpen className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <DoorClosed className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="hidden sm:inline">Doors</span>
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
                <span className="hidden sm:inline">Horn</span>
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
                  hud.emergencyBrake
                    ? 'bg-red-600 text-white border border-red-300/70'
                    : 'bg-red-600/25 hover:bg-red-600/45 border border-red-400/40 text-red-200'
                }`}
              >
                <OctagonAlert className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">E-Brake</span>
              </button>
            </div>

            {/* Hold-to-press THROTTLE trigger */}
            <button
              type="button"
              data-testid="trigger-throttle"
              onPointerDown={handleThrottleDown}
              onPointerUp={handleThrottleUp}
              onPointerCancel={handleThrottleUp}
              onLostPointerCapture={handleThrottleUp}
              onContextMenu={(e) => e.preventDefault()}
              aria-label="Hold to Accelerate"
              className="pointer-events-auto relative overflow-hidden touch-none select-none w-[92px] h-[64px] md:w-[108px] md:h-[52px] rounded-xl bg-[rgba(12,26,24,0.88)] border border-emerald-400/50 active:border-emerald-300 shadow-xl shadow-black/40 flex flex-col items-center justify-center cursor-pointer"
            >
              <div
                className="absolute bottom-0 left-0 right-0 bg-emerald-500/40 transition-[height] duration-75"
                style={{ height: `${throttlePct}%` }}
              />
              <span className="relative z-10 text-[11px] font-display font-extrabold tracking-wider text-emerald-200 leading-none">
                THROTTLE
              </span>
              <span className="relative z-10 text-[10px] font-mono-num font-bold text-white mt-1 leading-none">
                P+{String(throttlePct).padStart(2, '0')}
                <span className="hidden md:inline text-emerald-200/75 ml-1">W</span>
              </span>
            </button>
          </div>
        ) : (
          /* Passenger Riding Mode: Compact Single-Row Bar */
          <div className="pointer-events-auto flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[rgba(12,24,30,0.88)] border border-white/14 shadow-xl shadow-black/35 max-w-full overflow-x-auto">
            <div className="flex items-baseline gap-1 pr-2 border-r border-white/12 shrink-0">
              <span
                className={`font-mono-num text-xl font-bold leading-none ${
                  overspeed ? 'text-[#f87171]' : 'text-[#f4f7f8]'
                }`}
              >
                {Math.round(hud.speedKmh)}
              </span>
              <span className="text-[9px] text-[#9eb6bf]">km/h</span>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {(
                [
                  { id: 'passenger', label: 'Cabin' },
                  { id: 'chase', label: 'Exterior' },
                  { id: 'orbit', label: 'Orbit' },
                ] as const
              ).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onSetCamera(c.id)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                    hud.cameraMode === c.id
                      ? 'bg-[#0E7C7B] text-white'
                      : 'bg-white/10 text-[#d3e2e7] hover:bg-white/15'
                  }`}
                >
                  {c.label}
                </button>
              ))}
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
                  doorsOpen
                    ? 'bg-[#0E7C7B] text-white'
                    : 'bg-white/10 hover:bg-white/18 text-[#e6f0f2]'
                }`}
              >
                {doorsOpen ? (
                  <DoorOpen className="w-3.5 h-3.5" />
                ) : (
                  <DoorClosed className="w-3.5 h-3.5" />
                )}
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
        )}
      </div>
    </div>
  );
}
