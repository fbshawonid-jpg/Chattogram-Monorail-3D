import { useState } from 'react';
import {
  ArrowDown,
  Camera,
  ChevronDown,
  ChevronUp,
  CloudRain,
  DoorClosed,
  DoorOpen,
  Lightbulb,
  Map as MapIcon,
  Pause,
  RotateCcw,
  Settings,
  ShoppingBag,
  Users,
  Volume2,
  VolumeX,
  Wind,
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
import { calculateFare } from '../game/data/routes';

interface DrivingHudProps {
  hud: HudSnapshot;
  line: LineDef;
  mode: GameMode;
  weather: WeatherMode;
  muted: boolean;
  toggles: FeatureToggles;
  economy: EconomyState;
  onThrottleChange: (v: number) => void;
  onBrakeChange: (v: number) => void;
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
  onPause: () => void;
  onPassengerTapIn: (fare: number) => void;
  onBoardTrain: () => void;
  tapError: string | null;
}

const TRAINING_STEPS = [
  'Release brake & hold W (or raise Throttle) to depart.',
  'Maintain speed below the corridor limit approaching the next curve.',
  'Reduce throttle and apply Service Brake (S) as you near the station.',
  'Stop cleanly inside the ±1.5m teal marker at the platform.',
  'Press E (or click Doors) to open synchronized train & platform doors.',
  'Training objective complete! Continue along the corridor.',
];

export function DrivingHud({
  hud,
  line,
  mode,
  weather,
  muted,
  toggles,
  economy,
  onThrottleChange,
  onBrakeChange,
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
  onPause,
  onPassengerTapIn,
  onBoardTrain,
  tapError,
}: DrivingHudProps) {
  const [dockCollapsed, setDockCollapsed] = useState(false);

  const currentStation =
    line.stations[hud.currentStationIndex] ?? line.stations[0];
  const nextStation =
    line.stations[hud.nextStationIndex] ?? line.stations[line.stations.length - 1];
  const progressPct = Math.round(
    Math.min(100, Math.max(0, (hud.distanceAlongM / Math.max(hud.totalLengthM, 1)) * 100))
  );
  const overspeed = hud.speedKmh > hud.speedLimitKmh + 3;
  const distDisplayM = Math.max(0, Math.round(hud.distanceToNextM));
  const distDisplay =
    distDisplayM >= 1000 ? `${(distDisplayM / 1000).toFixed(2)} km` : `${distDisplayM} m`;
  const passengerFare = calculateFare(line.id, 0, line.stations.length - 1);
  const showDoorCounts =
    hud.doorState === 'opening' ||
    hud.doorState === 'open' ||
    hud.boardingStatus === 'alighting' ||
    hud.boardingStatus === 'boarding';

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-3 md:p-4">
      {/* Top Perimeter Row */}
      <div className="flex items-start justify-between gap-3">
        {/* Top-Left Route Strip (Bilingual Station Signage Style) */}
        <div className="pointer-events-auto flex flex-col gap-1.5 max-w-[330px]">
          <div className="bg-[rgba(12,24,30,0.88)] border border-white/14 rounded-lg overflow-hidden shadow-lg shadow-black/25">
            <div
              className="flex items-center justify-between gap-3 px-3 py-1.5 text-white"
              style={{ backgroundColor: line.colorHex }}
            >
              <span className="text-xs font-display font-bold tracking-wide truncate">
                {currentStation.name} → {nextStation.name}
              </span>
              <span className="text-xs font-mono-num font-bold shrink-0">
                {distDisplay}
              </span>
            </div>
            <div className="px-3 py-1.5 flex items-center justify-between gap-3 text-xs">
              <span className="text-[#dce7eb] font-medium truncate">
                {nextStation.bangla} · Limit {hud.speedLimitKmh} km/h
              </span>
              <span className="flex items-center gap-2 text-[#9cb6bf] font-mono-num shrink-0">
                <span className="inline-flex items-center gap-1 text-[#d7eceb]" title="Passengers onboard">
                  <Users className="w-3.5 h-3.5 text-[#38d6ce]" />
                  {hud.passengerCount}
                </span>
                <span>{hud.stopsCompleted}/{hud.totalStops}</span>
              </span>
            </div>
            {hud.doorCloseCountdownSec !== null && (
              <div className="px-3 py-1.5 bg-[#d97706]/35 border-t border-[#fbbf24]/45 text-xs font-bold text-[#fef3c7] flex items-center justify-between">
                <span>Doors closing in {hud.doorCloseCountdownSec}s</span>
                <span className="font-mono-num">AUTO STOP</span>
              </div>
            )}
            {showDoorCounts && (
              <div className="px-3 py-1 bg-[#0E7C7B]/40 border-t border-[#2ad1c9]/35 text-[11px] font-semibold text-[#c5fbf7] flex items-center justify-between">
                <span>Exited: {hud.exitedCount} | Boarded: {hud.boardedCount}</span>
                <span className="font-mono-num">{hud.passengerCount} onboard</span>
              </div>
            )}
            {/* Route progress hairline */}
            <div className="h-1 bg-white/10 w-full">
              <div
                className="h-full transition-all duration-150"
                style={{ width: `${progressPct}%`, backgroundColor: '#2ad1c9' }}
              />
            </div>
          </div>

          {/* Bilingual Announcement Banner */}
          {toggles.bilingualAnnouncements && hud.announcementText && (
            <div className="bg-[rgba(12,24,30,0.82)] border border-white/10 rounded-md px-2.5 py-1 text-[11px] text-[#e5eff2] leading-snug">
              <div>{hud.announcementText}</div>
              <div className="text-[#9fd9d6]">{hud.announcementBangla}</div>
            </div>
          )}

          {/* Alignment helper bar when nearing station */}
          {toggles.brakingDistanceIndicator && Math.abs(hud.distanceToNextM) < 120 && mode !== 'passenger' && (
            <div className="bg-[rgba(12,24,30,0.88)] border border-white/14 rounded-md px-3 py-1.5 flex items-center justify-between text-xs">
              <span className="text-[#cde0e6]">Marker Offset</span>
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

          {/* Door safety warning */}
          {hud.doorLockedWarning && (
            <div className="bg-[rgba(168,36,46,0.94)] border border-red-300/40 rounded-md px-3 py-1 text-xs font-semibold text-white">
              Stop train completely before opening doors
            </div>
          )}
        </div>

        {/* Center-Top Prominent Speed Warning & Training Guidance */}
        <div className="flex flex-col items-center gap-2 pointer-events-none">
          {hud.reduceSpeedWarning && (
            <div className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[rgba(185,28,28,0.95)] border-2 border-[#fca5a5] text-white font-display font-extrabold text-sm tracking-wide shadow-xl shadow-black/40 animate-pulse">
              <ArrowDown className="w-5 h-5 stroke-[3] text-[#fde047]" />
              <span>REDUCE SPEED</span>
              <span className="font-mono-num text-xs bg-black/30 px-2 py-0.5 rounded">
                Limit {hud.speedLimitKmh} km/h
              </span>
            </div>
          )}
          {mode === 'training' && (
            <div className="hidden md:flex pointer-events-auto max-w-md bg-[rgba(14,34,42,0.92)] border border-[#2ad1c9]/50 rounded-lg px-4 py-2 flex-col gap-0.5 shadow-lg shadow-black/25">
              <div className="text-[11px] font-semibold text-[#3ee4dc]">
                Training Step {Math.min(hud.trainingStep + 1, 6)} of 6
              </div>
              <div className="text-xs text-[#f4f7f8]">
                {TRAINING_STEPS[Math.min(hud.trainingStep, TRAINING_STEPS.length - 1)]}
              </div>
            </div>
          )}
        </div>

        {/* Top-Right Compact Utility Controls */}
        <div className="pointer-events-auto flex items-center gap-1.5 bg-[rgba(12,24,30,0.86)] border border-white/14 p-1 rounded-lg shadow-lg shadow-black/25">
          <div className="hidden sm:flex items-center gap-2 px-2 text-xs font-mono-num text-[#f4f7f8]">
            <span>৳{economy.walletBdt}</span>
            {hud.peakActive && (
              <span className="text-[#fbbf24] font-semibold">1.5x Peak</span>
            )}
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onCycleCamera();
            }}
            aria-label="Switch Camera"
            title="Camera View (C)"
            className="w-9 h-9 flex items-center justify-center rounded-md hover:bg-white/12 text-[#e6f0f2] cursor-pointer"
          >
            <Camera className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onResetView();
            }}
            aria-label="Reset View"
            title="Reset View (R)"
            className="h-9 px-2.5 flex items-center gap-1 rounded-md hover:bg-white/12 text-[#e6f0f2] text-[11px] font-semibold cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Reset View</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onCycleWeather();
            }}
            aria-label={`Weather: ${weather}`}
            title={`Weather: ${weather}`}
            className="w-9 h-9 flex items-center justify-center rounded-md hover:bg-white/12 text-[#e6f0f2] cursor-pointer"
          >
            <CloudRain className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenMap();
            }}
            aria-label="Open Network Map"
            title="Network & Google Map"
            className="w-9 h-9 flex items-center justify-center rounded-md hover:bg-white/12 text-[#e6f0f2] cursor-pointer"
          >
            <MapIcon className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenShop();
            }}
            aria-label="Open Smart Card and Shop"
            title="Smart Card, Shop & Trading"
            className="w-9 h-9 flex items-center justify-center rounded-md hover:bg-white/12 text-[#e6f0f2] cursor-pointer"
          >
            <ShoppingBag className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenSettings();
            }}
            aria-label="Open Settings"
            title="Settings & Toggles"
            className="w-9 h-9 flex items-center justify-center rounded-md hover:bg-white/12 text-[#e6f0f2] cursor-pointer"
          >
            <Settings className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            aria-label={muted ? 'Unmute Audio' : 'Mute Audio'}
            title={muted ? 'Unmute' : 'Mute'}
            className="w-9 h-9 flex items-center justify-center rounded-md hover:bg-white/12 text-[#e6f0f2] cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            aria-label="Pause Simulation"
            title="Pause (Esc)"
            className="w-9 h-9 flex items-center justify-center rounded-md hover:bg-white/12 text-[#e6f0f2] cursor-pointer"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Bottom Dock: Passenger Onboarding vs. Captain Control Desk */}
      <div className="flex flex-col items-center gap-1.5">
        {mode === 'passenger' && !hud.passengerBoarded ? (
          <div className="pointer-events-auto bg-[rgba(12,24,30,0.92)] border border-white/15 rounded-xl px-5 py-4 max-w-md w-full shadow-2xl shadow-black/40 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div>
                <div className="font-display font-bold text-base text-white">
                  {line.stations[0].name} Platform
                </div>
                <div className="text-xs text-[#9edbd8]">
                  {line.stations[0].bangla} · Smart Card ৳{economy.smartCardBalance}
                </div>
              </div>
              <span className="text-xs font-mono-num text-[#d4e4ea]">
                Fare ৳{passengerFare}
              </span>
            </div>
            {tapError && (
              <div className="text-xs text-[#fca5a5] font-medium">{tapError}</div>
            )}
            <div className="flex items-center gap-2">
              {!hud.passengerTappedIn ? (
                <button
                  type="button"
                  onClick={() => onPassengerTapIn(passengerFare)}
                  className="flex-1 py-2.5 px-4 rounded-lg bg-[#0E7C7B] hover:bg-[#119492] text-white font-display font-bold text-sm cursor-pointer transition-colors"
                >
                  Tap Smart Card ({economy.activeTicket === 'single' ? `৳${passengerFare}` : 'Pass'})
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onBoardTrain}
                  className="flex-1 py-2.5 px-4 rounded-lg bg-[#16a34a] hover:bg-[#15803d] text-white font-display font-bold text-sm cursor-pointer transition-colors"
                >
                  Board Monorail & Depart
                </button>
              )}
              <button
                type="button"
                onClick={onOpenShop}
                className="py-2.5 px-3 rounded-lg bg-white/10 hover:bg-white/15 text-white text-xs font-semibold cursor-pointer"
              >
                Top Up
              </button>
            </div>
          </div>
        ) : (
          <div className="pointer-events-auto flex flex-col items-center max-w-[940px] w-full">
            {/* Collapse / Expand toggle tab */}
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                setDockCollapsed((v) => !v);
              }}
              className="flex items-center gap-1 px-3 py-1 rounded-t-md bg-[rgba(12,24,30,0.88)] border border-b-0 border-white/14 text-[11px] font-medium text-[#cfe0e5] hover:text-white cursor-pointer"
            >
              {dockCollapsed ? (
                <>
                  <ChevronUp className="w-3.5 h-3.5" />
                  <span>Show Controls</span>
                </>
              ) : (
                <>
                  <ChevronDown className="w-3.5 h-3.5" />
                  <span>Hide Controls</span>
                </>
              )}
            </button>

            {!dockCollapsed && (
              <div className="w-full bg-[rgba(12,24,30,0.92)] border border-white/14 rounded-xl px-4 py-1.5 shadow-2xl shadow-black/45 flex flex-wrap md:flex-nowrap items-center justify-between gap-4">
                {/* Digital Speedometer */}
                <div className="flex items-center gap-3 shrink-0 min-w-[132px]">
                  <div>
                    <div
                      className={`font-mono-num text-3xl font-bold leading-none ${
                        overspeed ? 'text-[#f87171]' : 'text-[#f4f7f8]'
                      }`}
                    >
                      {Math.round(hud.speedKmh)}
                    </div>
                    <div className="text-[11px] text-[#9eb6bf] mt-0.5">
                      km/h {toggles.speedLimitHud && `· Limit ${hud.speedLimitKmh}`}
                    </div>
                  </div>
                </div>

                {/* Camera Pills */}
                {mode === 'passenger' ? (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs text-[#a5c0c8] mr-1">Auto-Pilot Active</span>
                    {(
                      [
                        { id: 'passenger', label: 'Window Seat' },
                        { id: 'chase', label: 'Exterior' },
                        { id: 'orbit', label: 'Orbit' },
                      ] as const
                    ).map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => onSetCamera(c.id)}
                        className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                          hud.cameraMode === c.id
                            ? 'bg-[#0E7C7B] text-white'
                            : 'bg-white/10 text-[#d3e2e7] hover:bg-white/15'
                        }`}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                ) : (
                  /* Interactive Throttle Lever + Fine Sliders */
                  <div className="flex items-center gap-4 flex-1 min-w-[260px]">
                    {/* Tactile Tilting Lever */}
                    <div
                      className="hidden sm:flex flex-col items-center justify-center shrink-0 px-2"
                      title="Drag sliders or press W/S to shift power lever"
                    >
                      <div className="relative w-12 h-12 rounded-md bg-[#0b151a] border border-white/15 flex items-center justify-center overflow-hidden">
                        {/* Quadrant slot */}
                        <div className="w-1.5 h-8 rounded-full bg-white/15" />
                        {/* Tilting arm */}
                        <div
                          className="absolute bottom-2 left-1/2 -translate-x-1/2 w-1.5 h-7 origin-bottom rounded-full transition-transform duration-100"
                          style={{
                            transform: `translateX(-50%) rotate(${Math.round(
                              (hud.throttle - hud.brake) * 32
                            )}deg)`,
                            backgroundColor:
                              hud.emergencyBrake
                                ? '#ef4444'
                                : hud.throttle > hud.brake + 0.05
                                  ? '#10b981'
                                  : '#f59e0b',
                          }}
                        >
                          <div className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-5 h-2.5 rounded-sm bg-[#f4f7f8] border border-black/40 shadow" />
                        </div>
                      </div>
                      <span className="text-[9px] font-mono-num text-[#9bb7c0] mt-0.5 uppercase tracking-wider">
                        {hud.emergencyBrake
                          ? 'E-STOP'
                          : hud.throttle > 0.05
                            ? `P+${Math.round(hud.throttle * 100)}`
                            : hud.brake > 0.05
                              ? `B-${Math.round(hud.brake * 100)}`
                              : 'IDLE'}
                      </span>
                    </div>

                    <label className="flex flex-col gap-1 flex-1">
                      <span className="flex items-center justify-between text-[11px] text-[#9dddc2]">
                        <span>Throttle</span>
                        <span className="font-mono-num">{Math.round(hud.throttle * 100)}%</span>
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round(hud.throttle * 100)}
                        onChange={(e) => onThrottleChange(Number(e.target.value) / 100)}
                        style={{ '--thumb-color': '#10b981' } as React.CSSProperties}
                        className="rail-slider w-full"
                        aria-label="Throttle"
                      />
                    </label>
                    <label className="flex flex-col gap-1 flex-1">
                      <span className="flex items-center justify-between text-[11px] text-[#fbd280]">
                        <span>Brake</span>
                        <span className="font-mono-num">{Math.round(hud.brake * 100)}%</span>
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round(hud.brake * 100)}
                        onChange={(e) => onBrakeChange(Number(e.target.value) / 100)}
                        style={{ '--thumb-color': '#f59e0b' } as React.CSSProperties}
                        className="rail-slider w-full"
                        aria-label="Service Brake"
                      />
                    </label>
                  </div>
                )}

                {/* Tactile Transit Action Buttons */}
                <div className="flex items-center gap-1.5 shrink-0">
                  {mode !== 'passenger' && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onEmergencyBrake();
                      }}
                      className={`px-3 py-2 rounded-md text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
                        hud.emergencyBrake
                          ? 'bg-[#dc2626] text-white'
                          : 'bg-[#7f1d1d] hover:bg-[#991b1b] text-[#fee2e2]'
                      }`}
                    >
                      E-Brake
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onToggleDoors();
                    }}
                    className={`flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                      hud.doorState === 'open' || hud.doorState === 'opening'
                        ? 'bg-[#0E7C7B] text-white'
                        : 'bg-white/10 hover:bg-white/18 text-[#e6f0f2]'
                    }`}
                  >
                    {hud.doorState === 'open' ? (
                      <DoorOpen className="w-3.5 h-3.5" />
                    ) : (
                      <DoorClosed className="w-3.5 h-3.5" />
                    )}
                    <span>Doors</span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onHorn();
                    }}
                    className="px-2.5 py-2 rounded-md bg-white/10 hover:bg-white/18 text-[#e6f0f2] text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    Horn
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onToggleHeadlights();
                    }}
                    aria-label="Toggle Headlights"
                    title="Headlights (L)"
                    className={`p-2 rounded-md cursor-pointer ${
                      hud.headlightsOn
                        ? 'bg-[#d9a441]/30 text-[#fde68a]'
                        : 'bg-white/10 text-[#9db3bc]'
                    }`}
                  >
                    <Lightbulb className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onToggleWipers();
                    }}
                    aria-label="Toggle Wipers"
                    title="Windshield Wipers"
                    className={`p-2 rounded-md cursor-pointer ${
                      hud.wipersOn
                        ? 'bg-[#0E7C7B]/60 text-white'
                        : 'bg-white/10 text-[#9db3bc]'
                    }`}
                  >
                    <Wind className="w-4 h-4" />
                  </button>
                  {mode !== 'passenger' && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onToggleAutoPilot();
                      }}
                      className={`px-2.5 py-2 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap ${
                        toggles.autoPilot
                          ? 'bg-[#0E7C7B] text-white'
                          : 'bg-white/10 hover:bg-white/18 text-[#d3e2e7]'
                      }`}
                    >
                      Auto
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
