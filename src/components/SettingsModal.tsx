import { X } from 'lucide-react';
import type { CameraMode, FeatureToggles, GraphicsQuality, WeatherMode } from '../game/systems/types';

interface SettingsModalProps {
  toggles: FeatureToggles;
  weather: WeatherMode;
  cameraMode: CameraMode;
  onUpdateToggle: <K extends keyof FeatureToggles>(key: K, val: FeatureToggles[K]) => void;
  onSetWeather: (w: WeatherMode) => void;
  onSetCamera: (c: CameraMode) => void;
  onClose: () => void;
}

const TOGGLE_LIST: { key: Exclude<keyof FeatureToggles, 'graphicsQuality'>; label: string; desc: string }[] = [
  { key: 'stoppingZoneMarker', label: 'Stopping Zone Marker', desc: 'Shows teal alignment marker on platform' },
  { key: 'brakingDistanceIndicator', label: 'Braking Distance Indicator', desc: 'Live ±m offset readout approaching stop' },
  { key: 'speedLimitHud', label: 'Speed Limit Warning HUD', desc: 'Displays approach & curve limits' },
  { key: 'doorSyncSafetyLock', label: 'Door Sync Safety Lock', desc: 'Prevents opening doors while moving' },
  { key: 'bilingualAnnouncements', label: 'Bilingual Announcements', desc: 'English & Bangla station callouts' },
  { key: 'autoPilot', label: 'Auto-Pilot Assist', desc: 'Automatic driving & smooth braking' },
  { key: 'peakHourMultiplier', label: 'Peak-Hour Demand (1.5x)', desc: 'Rush-hour reward & XP bonus' },
  { key: 'rainWeatherEffects', label: 'Monsoon Rain Effects', desc: 'Falling rain streaks during rain weather' },
  { key: 'dynamicShadows', label: 'Dynamic Shadows', desc: 'Sun shadow projection on viaduct & ground' },
  { key: 'bloom', label: 'Bloom', desc: 'Subtle glow on lights, headlights & lit windows (auto-off on software WebGL)' },
  { key: 'cameraShake', label: 'Camera shake', desc: 'Gentle slow cabin motion while moving at speed' },
];

const GRAPHICS_OPTIONS: { id: GraphicsQuality; label: string; hint: string }[] = [
  { id: 'auto', label: 'Auto', hint: 'Adapts resolution to hold smooth FPS' },
  { id: 'low', label: 'Low', hint: 'DPR 1, no shadows, fewer people & clouds' },
  { id: 'medium', label: 'Medium', hint: 'Balanced resolution, shadows & crowd' },
  { id: 'high', label: 'High', hint: 'Full detail, shadows & weather bloom' },
];

export function SettingsModal({
  toggles,
  weather,
  cameraMode,
  onUpdateToggle,
  onSetWeather,
  onSetCamera,
  onClose,
}: SettingsModalProps) {
  const activeGfxHint =
    GRAPHICS_OPTIONS.find((g) => g.id === toggles.graphicsQuality)?.hint ?? '';

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/72 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Simulator Settings"
    >
      <div className="w-full max-w-xl max-h-[82vh] bg-[#0f1d24] border border-white/15 rounded-xl overflow-hidden flex flex-col shadow-2xl">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
          <h2 className="font-display font-bold text-lg text-white">Settings & Assists</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Settings"
            className="w-8 h-8 flex items-center justify-center rounded-md hover:bg-white/10 text-[#d8e5e9] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto modal-scroll p-5 flex flex-col gap-5">
          {/* Graphics Quality */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-[#c5d7dd]">Graphics</span>
              <span className="text-[11px] text-[#8db2be]">{activeGfxHint}</span>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {GRAPHICS_OPTIONS.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  data-testid={`gfx-${g.id}`}
                  onClick={() => onUpdateToggle('graphicsQuality', g.id)}
                  className={`py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                    toggles.graphicsQuality === g.id
                      ? 'bg-[#0E7C7B] text-white'
                      : 'bg-white/8 hover:bg-white/14 text-[#d1e0e5]'
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>
          </div>

          {/* Weather / Time Cycle */}
          <div>
            <div className="text-xs font-semibold text-[#c5d7dd] mb-2">Lighting & Weather</div>
            <div className="grid grid-cols-4 gap-2">
              {(
                [
                  { id: 'afternoon', label: 'Afternoon' },
                  { id: 'sunset', label: 'Sunset' },
                  { id: 'night', label: 'Night' },
                  { id: 'rain', label: 'Monsoon' },
                ] as const
              ).map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => onSetWeather(w.id)}
                  className={`py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                    weather === w.id
                      ? 'bg-[#0E7C7B] text-white'
                      : 'bg-white/8 hover:bg-white/14 text-[#d1e0e5]'
                  }`}
                >
                  {w.label}
                </button>
              ))}
            </div>
          </div>

          {/* Camera Perspective */}
          <div>
            <div className="text-xs font-semibold text-[#c5d7dd] mb-2">Camera View (C)</div>
            <div className="grid grid-cols-4 gap-2">
              {(
                [
                  { id: 'cockpit', label: 'Cockpit' },
                  { id: 'chase', label: 'Exterior' },
                  { id: 'passenger', label: 'Cabin' },
                  { id: 'orbit', label: 'Orbit' },
                ] as const
              ).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onSetCamera(c.id)}
                  className={`py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                    cameraMode === c.id
                      ? 'bg-[#0E7C7B] text-white'
                      : 'bg-white/8 hover:bg-white/14 text-[#d1e0e5]'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          {/* Feature Toggles */}
          <div className="flex flex-col gap-2">
            <div className="text-xs font-semibold text-[#c5d7dd] mb-1">
              Driving Assists & Features
            </div>
            {TOGGLE_LIST.map((item) => {
              const checked = toggles[item.key];
              return (
                <button
                  key={item.key}
                  type="button"
                  role="switch"
                  aria-checked={checked}
                  onClick={() => onUpdateToggle(item.key, !checked)}
                  className="flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-white/5 hover:bg-white/10 text-left cursor-pointer"
                >
                  <div>
                    <div className="text-sm font-medium text-white">{item.label}</div>
                    <div className="text-[11px] text-[#9eb6bf]">{item.desc}</div>
                  </div>
                  <span
                    className={`w-10 h-5 rounded-full flex items-center px-0.5 transition-colors shrink-0 ${
                      checked ? 'bg-[#0E7C7B] justify-end' : 'bg-white/20 justify-start'
                    }`}
                  >
                    <span className="w-4 h-4 rounded-full bg-white shadow-sm" />
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
