import { memo, useRef, type PointerEvent } from 'react';
import {
  ArrowDown,
  DoorClosed,
  DoorOpen,
  Lightbulb,
  Volume2,
  Wind,
} from 'lucide-react';
import type { FeatureToggles, HudSnapshot, LineDef } from '../game/systems/types';

interface CaptainConsoleProps {
  hud: HudSnapshot;
  line: LineDef;
  toggles: FeatureToggles;
  onThrottleChange: (v: number) => void;
  onBrakeChange: (v: number) => void;
  onEmergencyBrake: () => void;
  onToggleDoors: () => void;
  onHorn: () => void;
  onToggleHeadlights: () => void;
  onToggleWipers: () => void;
  onToggleAutoPilot: () => void;
}

export const CaptainConsole = memo(function CaptainConsole({
  hud,
  line,
  toggles,
  onThrottleChange,
  onBrakeChange,
  onEmergencyBrake,
  onToggleDoors,
  onHorn,
  onToggleHeadlights,
  onToggleWipers,
  onToggleAutoPilot,
}: CaptainConsoleProps) {
  const leverTrackRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  const nextStation =
    line.stations[hud.nextStationIndex] ?? line.stations[line.stations.length - 1];
  const distM = Math.max(0, Math.round(hud.distanceToNextM));
  const distText = distM >= 1000 ? `${(distM / 1000).toFixed(2)} km` : `${distM} m`;
  const progress01 = Math.min(
    1,
    Math.max(0, hud.distanceAlongM / Math.max(hud.totalLengthM, 1))
  );
  const overspeed = hud.speedKmh > hud.speedLimitKmh + 2;
  const caution = !overspeed && hud.speedKmh > hud.speedLimitKmh - 5;
  const doorsOpen = hud.doorState === 'open' || hud.doorState === 'opening';

  // Circular SVG speedometer math (220° sweep from 160° to 380°)
  const maxDial = 100;
  const radius = 38;
  const cx = 50;
  const cy = 50;
  const startDeg = 140;
  const sweepDeg = 260;
  const spdRatio = Math.min(1, Math.max(0, hud.speedKmh / maxDial));
  const limRatio = Math.min(1, Math.max(0, hud.speedLimitKmh / maxDial));

  const polar = (deg: number, r = radius) => {
    const rad = (deg * Math.PI) / 180;
    return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
  };
  const arcPath = (fromPct: number, toPct: number, r = radius) => {
    const a0 = startDeg + fromPct * sweepDeg;
    const a1 = startDeg + toPct * sweepDeg;
    const p0 = polar(a0, r);
    const p1 = polar(a1, r);
    const large = a1 - a0 > 180 ? 1 : 0;
    return `M ${p0.x.toFixed(2)} ${p0.y.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`;
  };
  const needleAngle = startDeg + spdRatio * sweepDeg;
  const needleTip = polar(needleAngle, radius - 9);

  // Combined interactive lever value: +1 = full throttle, 0 = idle, -1 = full brake
  const leverNet = hud.emergencyBrake ? -1 : hud.throttle - hud.brake;
  const leverPct = ((1 - leverNet) / 2) * 100; // 0% = top (full power), 100% = bottom (full brake)

  const applyLeverFromClientY = (clientY: number) => {
    const el = leverTrackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const frac = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
    const net = 1 - frac * 2; // +1 at top, -1 at bottom
    if (net >= 0.04) {
      onThrottleChange(net);
      onBrakeChange(0);
    } else if (net <= -0.04) {
      onThrottleChange(0);
      onBrakeChange(-net);
    } else {
      onThrottleChange(0);
      onBrakeChange(0);
    }
  };

  const handleLeverDown = (e: PointerEvent<HTMLDivElement>) => {
    draggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    applyLeverFromClientY(e.clientY);
  };
  const handleLeverMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    applyLeverFromClientY(e.clientY);
  };
  const handleLeverUp = () => {
    draggingRef.current = false;
  };

  return (
    <div className="w-full max-w-[1180px] rounded-t-2xl rounded-b-xl bg-[#0c1419] border-2 border-[#263842] shadow-[0_-6px_28px_rgba(0,0,0,0.65)] px-3 py-2 flex flex-wrap lg:flex-nowrap items-stretch gap-2.5">
      {/* === 3 RECESSED MONORAIL MFD SCREENS === */}
      <div className="flex-1 grid grid-cols-1 sm:grid-cols-3 gap-2 min-w-0">
        {/* LEFT SCREEN: Circular Digital Speedometer + Power Bar + Door Status */}
        <div className="bg-[#081116] border border-[#1f3945] rounded-lg px-2.5 py-2 shadow-inner flex items-center justify-between gap-2 min-w-0">
          <div className="relative w-[96px] h-[88px] shrink-0">
            <svg viewBox="0 0 100 100" className="w-full h-full">
              {/* Background arc */}
              <path
                d={arcPath(0, 1)}
                fill="none"
                stroke="#182e38"
                strokeWidth="8"
                strokeLinecap="round"
              />
              {/* Red speed-limit caution zone */}
              <path
                d={arcPath(limRatio, 1)}
                fill="none"
                stroke="rgba(239,68,68,0.45)"
                strokeWidth="8"
                strokeLinecap="round"
              />
              {/* Active speed arc */}
              {spdRatio > 0.005 && (
                <path
                  d={arcPath(0, spdRatio)}
                  fill="none"
                  stroke={overspeed ? '#ef4444' : '#26d6cd'}
                  strokeWidth="8"
                  strokeLinecap="round"
                />
              )}
              {/* Needle */}
              <line
                x1={cx}
                y1={cy}
                x2={needleTip.x}
                y2={needleTip.y}
                stroke="#ff6b57"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
              <circle cx={cx} cy={cy} r="3.5" fill="#d8e7eb" />
            </svg>
            <div className="absolute inset-x-0 bottom-1.5 flex flex-col items-center justify-end pointer-events-none">
              <span
                className={`font-mono-num text-[19px] font-bold leading-none ${
                  overspeed ? 'text-[#f87171]' : 'text-[#f4f7f8]'
                }`}
              >
                {Math.round(hud.speedKmh)}
              </span>
              <span className="text-[8px] text-[#8eb3be] tracking-wider font-semibold mt-0.5">
                KM/H
              </span>
            </div>
          </div>

          {/* Power/Traction bar + Door Status */}
          <div className="flex-1 flex flex-col justify-between h-full py-0.5 min-w-0 gap-1.5">
            <div>
              <div className="flex items-center justify-between text-[10px] font-semibold text-[#8ed8bc] mb-1">
                <span>POWER</span>
                <span className="font-mono-num">{Math.round(hud.throttle * 100)}%</span>
              </div>
              <div className="w-full h-3 rounded bg-[#142730] overflow-hidden border border-[#223d49]">
                <div
                  className="h-full bg-[#10b981] transition-all duration-100"
                  style={{ width: `${Math.round(hud.throttle * 100)}%` }}
                />
              </div>
            </div>

            <div
              className={`rounded px-2 py-1 border flex items-center gap-1.5 text-[10px] font-bold tracking-wide ${
                doorsOpen
                  ? 'bg-[#0E7C7B]/45 border-[#2ad1c9]/60 text-[#c9fffb]'
                  : 'bg-[#12222b] border-[#263f4c] text-[#9ec0cb]'
              }`}
            >
              {doorsOpen ? (
                <DoorOpen className="w-3.5 h-3.5 shrink-0 text-[#3ee4dc]" />
              ) : (
                <DoorClosed className="w-3.5 h-3.5 shrink-0 text-[#7fa4b0]" />
              )}
              <span className="truncate">
                {doorsOpen ? 'DOORS OPEN' : 'DOORS LOCKED'}
              </span>
            </div>
          </div>
        </div>

        {/* CENTER SCREEN: Live Schematic Chattogram Route Map */}
        <div className="bg-[#081116] border border-[#1f3945] rounded-lg px-3 py-2 shadow-inner flex flex-col justify-between min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#6fbec8] truncate">
              {line.code} · Route Map
            </span>
            <span className="text-xs font-mono-num font-bold text-[#fde047] shrink-0">
              {distText}
            </span>
          </div>

          {/* Schematic Line + Stations + Live Train Dot */}
          <div className="relative h-12 flex items-center my-0.5">
            <div className="w-full h-1.5 bg-[#1a3340] rounded-full relative">
              <div
                className="h-full rounded-full transition-all duration-150"
                style={{
                  width: `${Math.round(progress01 * 100)}%`,
                  backgroundColor: line.colorHex,
                }}
              />
              {line.stations.map((st, idx) => {
                const passed = progress01 >= st.t - 0.01;
                const isNext = idx === hud.nextStationIndex;
                return (
                  <div
                    key={st.id}
                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 flex flex-col items-center"
                    style={{ left: `${Math.min(98, Math.max(2, st.t * 100))}%` }}
                  >
                    <span
                      className={`block rounded-full border border-[#081116] ${
                        isNext
                          ? 'w-3 h-3 bg-[#3ee4dc] ring-2 ring-[#3ee4dc]/40'
                          : passed
                            ? 'w-2.5 h-2.5 bg-[#10b981]'
                            : 'w-2 h-2 bg-[#c8dde4]'
                      }`}
                    />
                    {(idx === 0 ||
                      idx === line.stations.length - 1 ||
                      isNext) && (
                      <span
                        className={`absolute whitespace-nowrap text-[8px] font-semibold ${
                          idx % 2 === 0 ? '-top-4' : 'top-3.5'
                        } ${
                          idx === 0
                            ? 'left-0'
                            : idx === line.stations.length - 1
                              ? 'right-0'
                              : 'left-1/2 -translate-x-1/2'
                        } ${isNext ? 'text-[#5cf0e8]' : 'text-[#9bb8c2]'}`}
                      >
                        {st.name.replace('Shah Amanat Airport', 'Airport').slice(0, 12)}
                      </span>
                    )}
                  </div>
                );
              })}
              {/* Glowing active train position marker */}
              <div
                className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-[#fde047] border-2 border-[#081116] shadow-[0_0_8px_rgba(253,224,71,0.85)]"
                style={{ left: `${Math.min(99, Math.max(1, progress01 * 100))}%` }}
              />
            </div>
          </div>

          <div className="flex items-center justify-between text-[10px] border-t border-white/10 pt-1">
            <span className="text-[#dcebf0] font-semibold truncate">
              Next: {nextStation.name}
            </span>
            <span className="text-[#8accc8] truncate ml-2">
              {nextStation.bangla}
            </span>
          </div>
        </div>

        {/* RIGHT SCREEN: Brake Pressure, Signal Lamp, Speed Limit & Approach Warning */}
        <div className="bg-[#081116] border border-[#1f3945] rounded-lg px-2.5 py-2 shadow-inner flex items-center justify-between gap-2.5 min-w-0">
          <div className="flex-1 flex flex-col justify-between h-full py-0.5 min-w-0 gap-1.5">
            <div>
              <div className="flex items-center justify-between text-[10px] font-semibold text-[#f7c873] mb-1">
                <span>BRAKE</span>
                <span className="font-mono-num">{Math.round(hud.brake * 100)}%</span>
              </div>
              <div className="w-full h-3 rounded bg-[#142730] overflow-hidden border border-[#223d49]">
                <div
                  className="h-full transition-all duration-100"
                  style={{
                    width: `${Math.round(hud.brake * 100)}%`,
                    backgroundColor: hud.emergencyBrake ? '#ef4444' : '#f59e0b',
                  }}
                />
              </div>
            </div>

            {hud.reduceSpeedWarning ? (
              <div className="rounded px-2 py-1 bg-[#991b1b] border border-[#fca5a5]/70 text-white flex items-center gap-1 text-[10px] font-extrabold tracking-wide animate-pulse">
                <ArrowDown className="w-3.5 h-3.5 text-[#fde047] stroke-[3] shrink-0" />
                <span className="truncate">REDUCE SPEED</span>
              </div>
            ) : (
              <div className="rounded px-2 py-1 bg-[#12222b] border border-[#263f4c] flex items-center gap-1.5 text-[10px] font-bold">
                <span
                  className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                    overspeed
                      ? 'bg-[#ef4444]'
                      : caution
                        ? 'bg-[#f59e0b]'
                        : 'bg-[#22c55e]'
                  }`}
                />
                <span className="text-[#dce9ed] truncate">
                  {overspeed ? 'SIGNAL: OVERSPD' : caution ? 'SIGNAL: CAUTION' : 'SIGNAL: CLEAR'}
                </span>
              </div>
            )}
          </div>

          {/* Crisp Red-Ringed Speed Limit Readout */}
          {toggles.speedLimitHud && (
            <div className="flex flex-col items-center justify-center shrink-0">
              <div className="w-14 h-14 rounded-full bg-[#f4f7f8] border-[5px] border-[#c63a3a] flex flex-col items-center justify-center shadow-inner">
                <span className="font-mono-num text-xl font-extrabold text-[#101a20] leading-none">
                  {hud.speedLimitKmh}
                </span>
                <span className="text-[7px] font-bold text-[#4a5d66] uppercase">
                  limit
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* === RIGHT-SIDE CONTROL BAY: Interactive Angled Throttle Lever + Backlit Buttons === */}
      <div className="flex items-center gap-2.5 shrink-0 pl-1 border-t lg:border-t-0 lg:border-l border-white/10 pt-2 lg:pt-0 lg:pl-2.5 w-full lg:w-auto justify-between">
        {/* Physical-style angled interactive throttle quadrant lever */}
        <div className="flex flex-col items-center shrink-0">
          <div
            ref={leverTrackRef}
            onPointerDown={handleLeverDown}
            onPointerMove={handleLeverMove}
            onPointerUp={handleLeverUp}
            onPointerCancel={handleLeverUp}
            title="Drag up for Throttle (W) or down for Brake (S)"
            className="relative w-12 h-[82px] rounded-md bg-[#060c10] border border-[#2b424d] cursor-ns-resize select-none touch-none shadow-inner flex flex-col items-center justify-between py-1"
          >
            {/* Track slot & detent ticks */}
            <div className="absolute inset-y-2 left-1/2 -translate-x-1/2 w-1.5 rounded-full bg-[#1a2e38]" />
            {[0, 25, 50, 75, 100].map((pct) => (
              <div
                key={pct}
                className="w-6 h-[1px] bg-white/18 pointer-events-none"
              />
            ))}
            {/* Moving handle grip */}
            <div
              className="absolute left-1/2 -translate-x-1/2 -translate-y-1/2 w-10 h-4 rounded-sm border border-black/50 shadow-md transition-[top] duration-75 flex items-center justify-center pointer-events-none"
              style={{
                top: `${Math.min(90, Math.max(10, leverPct))}%`,
                backgroundColor: hud.emergencyBrake
                  ? '#dc2626'
                  : leverNet > 0.05
                    ? '#10b981'
                    : leverNet < -0.05
                      ? '#f59e0b'
                      : '#d1dce0',
              }}
            >
              <span className="w-5 h-[2px] rounded-full bg-black/45" />
            </div>
          </div>
          <span className="text-[9px] font-mono-num font-bold text-[#a2c0c9] mt-1 tracking-wider">
            {hud.emergencyBrake
              ? 'E-STOP'
              : hud.throttle > 0.04
                ? `P+${Math.round(hud.throttle * 100)}`
                : hud.brake > 0.04
                  ? `B-${Math.round(hud.brake * 100)}`
                  : 'IDLE'}
          </span>
        </div>

        {/* Backlit tactile button matrix */}
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleDoors();
            }}
            className={`h-10 px-2.5 rounded-md border text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors ${
              doorsOpen
                ? 'bg-[#0E7C7B] border-[#3ee4dc]/70 text-white shadow-[0_0_10px_rgba(42,209,201,0.4)]'
                : 'bg-[#14232c] border-[#2c4654] text-[#d6e7ec] hover:bg-[#1c323e]'
            }`}
          >
            {doorsOpen ? <DoorOpen className="w-3.5 h-3.5" /> : <DoorClosed className="w-3.5 h-3.5" />}
            <span>Doors</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onHorn();
            }}
            className="h-10 px-2.5 rounded-md border bg-[#14232c] border-[#2c4654] hover:bg-[#1c323e] text-[#d6e7ec] text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span>Horn</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleHeadlights();
            }}
            aria-label="Toggle Headlights"
            className={`h-10 px-2.5 rounded-md border text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors ${
              hud.headlightsOn
                ? 'bg-[#a16207]/55 border-[#fde047]/65 text-[#fef08a] shadow-[0_0_8px_rgba(250,204,21,0.3)]'
                : 'bg-[#14232c] border-[#2c4654] text-[#9cb6bf] hover:bg-[#1c323e]'
            }`}
          >
            <Lightbulb className="w-3.5 h-3.5" />
            <span>Lights</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onEmergencyBrake();
            }}
            className={`h-10 px-2.5 rounded-md border text-[11px] font-bold cursor-pointer transition-colors ${
              hud.emergencyBrake
                ? 'bg-[#dc2626] border-[#fca5a5] text-white shadow-[0_0_12px_rgba(220,38,38,0.5)]'
                : 'bg-[#5c1616] border-[#991b1b] hover:bg-[#7f1d1d] text-[#fecaca]'
            }`}
          >
            E-Brake
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleWipers();
            }}
            aria-label="Toggle Wipers"
            className={`h-10 px-2.5 rounded-md border text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer ${
              hud.wipersOn
                ? 'bg-[#0E7C7B]/70 border-[#3ee4dc]/60 text-white'
                : 'bg-[#14232c] border-[#2c4654] text-[#9cb6bf] hover:bg-[#1c323e]'
            }`}
          >
            <Wind className="w-3.5 h-3.5" />
            <span>Wiper</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleAutoPilot();
            }}
            className={`h-10 px-2.5 rounded-md border text-[11px] font-bold cursor-pointer transition-colors ${
              toggles.autoPilot
                ? 'bg-[#0E7C7B] border-[#3ee4dc]/70 text-white'
                : 'bg-[#14232c] border-[#2c4654] text-[#d6e7ec] hover:bg-[#1c323e]'
            }`}
          >
            Auto
          </button>
        </div>

        {/* Accessible hidden/compact range inputs for keyboard/automation precision */}
        <div className="sr-only">
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(hud.throttle * 100)}
            onChange={(e) => onThrottleChange(Number(e.target.value) / 100)}
            aria-label="Throttle"
          />
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(hud.brake * 100)}
            onChange={(e) => onBrakeChange(Number(e.target.value) / 100)}
            aria-label="Service Brake"
          />
        </div>
      </div>
    </div>
  );
});
