import { LINE_LIST } from '../game/data/routes';
import type { GameMode, LineId } from '../game/systems/types';
import { ArrowRight, Compass, GraduationCap, Users } from 'lucide-react';

interface TitleScreenProps {
  selectedMode: GameMode;
  selectedLine: LineId;
  onSelectMode: (mode: GameMode) => void;
  onSelectLine: (line: LineId) => void;
  onStart: () => void;
  onOpenMap: () => void;
}

export function TitleScreen({
  selectedMode,
  selectedLine,
  onSelectMode,
  onSelectLine,
  onStart,
  onOpenMap,
}: TitleScreenProps) {
  return (
    <div className="screen-scroll fixed inset-0 z-20 flex flex-col justify-between pointer-events-none">
      {/* Subtle directional gradient scrim in upper-left so title sits cleanly over live 3D sky */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(108deg, rgba(11,22,27,0.82) 0%, rgba(11,22,27,0.45) 38%, rgba(11,22,27,0.0) 68%)',
        }}
      />

      {/* Main Title & Launch Panel (Left third over calm negative space) */}
      <div className="relative z-10 max-w-md pointer-events-auto flex flex-col gap-5 pt-2">
        {/* Bespoke Inline SVG Emblem Lockup */}
        <div className="flex flex-col gap-2">
          <svg
            viewBox="0 0 380 96"
            className="w-full max-w-[360px] h-auto"
            role="img"
            aria-label="Chattogram Monorail 3D"
          >
            {/* Monorail streamline crest */}
            <path
              d="M6 16 L70 16 Q88 16 94 34 L96 42 Q88 46 72 46 L6 46 Z"
              fill="#F4F7F8"
            />
            <path
              d="M62 20 L74 20 Q84 20 88 33 L68 33 Z"
              fill="#152026"
            />
            <rect x="6" y="34" width="76" height="5" fill="#0E7C7B" />
            <rect x="6" y="40" width="66" height="2.5" fill="#C63A3A" />
            <rect x="14" y="22" width="16" height="8" rx="1.5" fill="#1B4965" />
            <rect x="34" y="22" width="16" height="8" rx="1.5" fill="#1B4965" />
            {/* Viaduct track beam */}
            <rect x="2" y="49" width="110" height="4" fill="#CBD5D9" />
            <rect x="24" y="53" width="6" height="8" fill="#90A4AE" />
            <rect x="74" y="53" width="6" height="8" fill="#90A4AE" />

            {/* Display wordmark */}
            <text
              x="120"
              y="34"
              fill="#F4F7F8"
              fontFamily="Outfit, sans-serif"
              fontWeight="800"
              fontSize="28"
              letterSpacing="-0.5"
            >
              Chattogram
            </text>
            <text
              x="120"
              y="62"
              fill="#2AD1C9"
              fontFamily="Outfit, sans-serif"
              fontWeight="700"
              fontSize="26"
              letterSpacing="0.2"
            >
              Monorail 3D
            </text>
            <text
              x="6"
              y="84"
              fill="rgba(244,247,248,0.82)"
              fontFamily="Plus Jakarta Sans, sans-serif"
              fontWeight="500"
              fontSize="12.5"
            >
              চট্টগ্রাম মনোরেইল · Elevated Transit Simulator
            </text>
          </svg>
        </div>

        {/* Mode Selection Tabs */}
        <div className="flex flex-col gap-2">
          <div className="text-xs font-medium text-[#c5d7dd]">Mode</div>
          <div className="grid grid-cols-3 gap-1.5 bg-[rgba(12,24,30,0.82)] p-1 rounded-lg border border-white/12">
            {(
              [
                { id: 'driver', label: 'Captain', Icon: Compass },
                { id: 'passenger', label: 'Passenger', Icon: Users },
                { id: 'training', label: 'Training', Icon: GraduationCap },
              ] as const
            ).map(({ id, label, Icon }) => {
              const active = selectedMode === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSelectMode(id)}
                  className={`flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#0E7C7B] text-white'
                      : 'text-[#d1dfe4] hover:bg-white/10'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Line Selector */}
        <div className="flex flex-col gap-2">
          <div className="text-xs font-medium text-[#c5d7dd]">Corridor</div>
          <div className="flex flex-col gap-1.5">
            {LINE_LIST.map((line) => {
              const active = selectedLine === line.id;
              return (
                <button
                  key={line.id}
                  type="button"
                  onClick={() => onSelectLine(line.id)}
                  className={`flex items-center justify-between px-3.5 py-2.5 rounded-lg text-left transition-colors cursor-pointer border ${
                    active
                      ? 'bg-[rgba(14,34,42,0.92)] border-[#2ad1c9] text-white'
                      : 'bg-[rgba(12,24,30,0.72)] border-white/10 text-[#d1dfe4] hover:bg-[rgba(18,36,44,0.86)]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-3 h-3 rounded-sm shrink-0"
                      style={{ backgroundColor: line.colorHex }}
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold font-display truncate">
                        {line.origin} → {line.destination}
                      </div>
                      <div className="text-[11px] text-[#a7bec6]">
                        {line.stations.length} stops · {line.lengthKm} km
                      </div>
                    </div>
                  </div>
                  <span className="text-[11px] font-mono-num text-[#c5d7dd] shrink-0 pl-2">
                    {line.code}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Primary Launch CTA & Route Map Action */}
        <div className="flex items-center gap-3 pt-1">
          <button
            type="button"
            data-start="true"
            onClick={onStart}
            className="flex items-center gap-2 px-6 py-3 rounded-lg bg-[#0E7C7B] hover:bg-[#119492] text-white font-display font-bold text-sm transition-colors cursor-pointer shadow-lg shadow-black/30 whitespace-nowrap"
          >
            <span>
              {selectedMode === 'passenger'
                ? 'Board Station'
                : selectedMode === 'training'
                  ? 'Start Training'
                  : 'Start Driving'}
            </span>
            <ArrowRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onOpenMap}
            className="px-4 py-3 rounded-lg bg-[rgba(12,24,30,0.82)] hover:bg-[rgba(20,40,48,0.92)] border border-white/15 text-[#e8f0f2] text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
          >
            Network Map (M)
          </button>
        </div>
      </div>

      {/* Single flat control hint line at bottom safe margin */}
      <div className="relative z-10 flex items-center justify-between text-xs text-white/85 drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">
        <span className="font-medium">
          W/Up Throttle · S/Down Brake · Space E-Brake · E Doors · H Horn · C Camera · M Map · Esc Pause
        </span>
      </div>
    </div>
  );
}
