import { useEffect, useRef, useState } from 'react';
import { MonorailEngine } from './game/engine/MonorailEngine';
import { LINES, calculateFare } from './game/data/routes';
import {
  buyPass,
  getEquippedLivery,
  getUpgradeModifiers,
  loadEconomy,
  purchaseLivery,
  purchaseUpgrade,
  saveEconomy,
  tapInSmartCard,
  topUpSmartCard,
  tradeCollectible,
} from './game/systems/economy';
import {
  DEFAULT_TOGGLES,
  type AppPhase,
  type CameraMode,
  type EconomyState,
  type FeatureToggles,
  type GameMode,
  type HudSnapshot,
  type LineId,
  type PassengerTicket,
  type StopScoreReport,
  type TicketType,
  type WeatherMode,
} from './game/systems/types';
import { TitleScreen } from './components/TitleScreen';
import { DrivingHud } from './components/DrivingHud';
import { MapModal } from './components/MapModal';
import { EconomyModal } from './components/EconomyModal';
import { SettingsModal } from './components/SettingsModal';
import { PauseModal, TripSummaryModal } from './components/StatusModal';
import {
  TicketBookingPanel,
  TicketConfirmedCard,
  TripCompleteCard,
} from './components/PassengerModals';

const INITIAL_HUD: HudSnapshot = {
  speedKmh: 0,
  speedLimitKmh: 50,
  throttle: 0,
  brake: 0.35,
  emergencyBrake: false,
  distanceAlongM: 0,
  totalLengthM: 1000,
  currentStationIndex: 0,
  nextStationIndex: 1,
  distanceToNextM: 400,
  atStation: false,
  alignedPerfectly: false,
  stopOffsetM: 0,
  doorState: 'closed',
  doorProgress: 0,
  doorLockedWarning: false,
  headlightsOn: true,
  wipersOn: false,
  cameraMode: 'cockpit',
  tripElapsedSec: 0,
  scheduleTargetSec: 90,
  speedViolations: 0,
  comfortPenalty: 0,
  announcementText: '',
  announcementBangla: '',
  trainingStep: 0,
  passengerBoarded: false,
  passengerTappedIn: false,
  passengerArrived: false,
  tripComplete: false,
  finalReport: null,
  peakActive: true,
  stopsCompleted: 0,
  totalStops: 5,
  passengerCount: 18,
  boardingStatus: 'idle',
  doorCloseCountdownSec: null,
  exitedCount: 0,
  boardedCount: 0,
  reduceSpeedWarning: false,
  passengerStage: 'booking',
  passengerScenario: null,
  passengerArrivalCountdownSec: null,
  passengerBoardCountdownSec: null,
  passengerActiveTicket: null,
  passengerTravelDir: 1,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<MonorailEngine | null>(null);
  const fpsRef = useRef<HTMLSpanElement | null>(null);

  const [phase, setPhase] = useState<AppPhase>('title');
  const [mode, setMode] = useState<GameMode>('driver');
  const [lineId, setLineId] = useState<LineId>('line1');
  const [weather, setWeather] = useState<WeatherMode>('afternoon');
  const [toggles, setToggles] = useState<FeatureToggles>(DEFAULT_TOGGLES);
  const [muted, setMuted] = useState(false);
  const [announcementsMuted, setAnnouncementsMuted] = useState(false);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [economy, setEconomy] = useState<EconomyState>(() => loadEconomy());

  const [activeModal, setActiveModal] = useState<'none' | 'map' | 'shop' | 'settings'>('none');
  const [stopToast, setStopToast] = useState<StopScoreReport | null>(null);
  const [tapError, setTapError] = useState<string | null>(null);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [bookingInitialFromIdx, setBookingInitialFromIdx] = useState(0);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [engineRetry, setEngineRetry] = useState(0);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);
  const [showIosHint, setShowIosHint] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const isIphone = /\biPhone\b/i.test(navigator.userAgent);
    const nav = navigator as Navigator & { standalone?: boolean };
    const isStandalone =
      Boolean(nav.standalone) ||
      window.matchMedia?.('(display-mode: standalone)').matches ||
      window.matchMedia?.('(display-mode: fullscreen)').matches;
    try {
      return isIphone && !isStandalone && localStorage.getItem('ctg_ios_a2hs_dismissed') !== '1';
    } catch {
      return false;
    }
  });

  // Sync body dataset state for testability and game shell transitions
  useEffect(() => {
    document.body.dataset.state = phase;
  }, [phase]);

  // Listen for Google Maps Platform quota events
  useEffect(() => {
    const handler = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  // Persist economy changes to localStorage
  useEffect(() => {
    saveEconomy(economy);
    engineRef.current?.setLivery(getEquippedLivery(economy));
    engineRef.current?.setUpgrades(getUpgradeModifiers(economy));
  }, [economy]);

  // Initialize isolated Three.js engine ONCE with ResizeObserver & WebGL error fallback
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    let engine: MonorailEngine | null = null;
    try {
      setWebglError(null);
      const initialEco = loadEconomy();
      engine = new MonorailEngine(el, {
        lineId: 'line1',
        toggles: DEFAULT_TOGGLES,
        livery: getEquippedLivery(initialEco),
        weather: 'afternoon',
        callbacks: {
          onHudUpdate: (snapshot) => {
            setHud(snapshot);
          },
          onFpsUpdate: (fps) => {
            if (fpsRef.current) {
              fpsRef.current.textContent = `${fps} FPS`;
            }
          },
          onStopComplete: (report, isFinalStop) => {
            setEconomy((prev) => {
              const nextCollectibles = { ...prev.collectibles };
              if (report.badgeUnlocked) {
                nextCollectibles[report.badgeUnlocked] =
                  (nextCollectibles[report.badgeUnlocked] ?? 0) + 1;
              }
              return {
                ...prev,
                walletBdt: prev.walletBdt + report.creditsEarned,
                xp: prev.xp + report.xpEarned,
                tripsCompleted: isFinalStop ? prev.tripsCompleted + 1 : prev.tripsCompleted,
                bestScore: Math.max(prev.bestScore, report.satisfaction),
                collectibles: nextCollectibles,
                tappedIn: isFinalStop ? false : prev.tappedIn,
              };
            });
            if (isFinalStop) {
              setPhase('gameover');
            } else {
              setStopToast(report);
              window.setTimeout(() => setStopToast(null), 4200);
            }
          },
        },
      });
      engineRef.current = engine;
      engine.resize();

      // Support ?autostart=1 (and optional &mode=passenger) for immediate testing / direct play
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') {
        const reqMode = params.get('mode');
        const nextMode: GameMode =
          reqMode === 'passenger' ? 'passenger' : reqMode === 'training' ? 'training' : 'driver';
        setMode(nextMode);
        engine.setMode(nextMode);
        if (nextMode === 'passenger') {
          setBookingInitialFromIdx(0);
          engine.startPassengerBooking(0);
        }
        engine.setPhase('playing', false);
        setPhase('playing');
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'WebGL 3D rendering could not be initialized in this browser.';
      setWebglError(msg);
      return;
    }

    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            engineRef.current?.resize();
          })
        : null;
    observer?.observe(el);

    return () => {
      observer?.disconnect();
      engine?.dispose();
      engineRef.current = null;
    };
  }, [engineRetry]);

  // Global keyboard shortcuts (Enter/Space on Title, Esc/P for Pause)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (phase === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
        if (activeModal !== 'none') return;
        e.preventDefault();
        handleStart();
      } else if (e.code === 'Escape' || (e.code === 'KeyP' && phase === 'playing')) {
        if (activeModal !== 'none') {
          setActiveModal('none');
          return;
        }
        if (phase === 'playing') {
          engineRef.current?.setPhase('paused');
          setPhase('paused');
        } else if (phase === 'paused') {
          engineRef.current?.setPhase('playing');
          setPhase('playing');
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const enterFullscreenLandscape = () => {
    try {
      const root = document.documentElement as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void> | void;
      };
      const req = root.requestFullscreen?.() ?? root.webkitRequestFullscreen?.();
      if (req && typeof (req as Promise<void>).catch === 'function') {
        (req as Promise<void>).catch(() => {});
      }
    } catch {
      // Fail silently if fullscreen is unsupported
    }
    try {
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (mode: 'landscape') => Promise<void>;
      };
      const lockPromise = orientation?.lock?.('landscape');
      if (lockPromise && typeof lockPromise.catch === 'function') {
        lockPromise.catch(() => {});
      }
    } catch {
      // Fail silently if orientation lock is unsupported
    }
  };

  const handleDismissIosHint = () => {
    setShowIosHint(false);
    try {
      localStorage.setItem('ctg_ios_a2hs_dismissed', '1');
    } catch {
      // Ignore storage failures
    }
  };

  const handleStart = () => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    enterFullscreenLandscape();
    setActiveModal('none');
    setStopToast(null);
    setTapError(null);
    setBookingError(null);
    engineRef.current?.setMode(mode);
    if (mode === 'passenger') {
      setBookingInitialFromIdx(0);
      engineRef.current?.startPassengerBooking(0);
    }
    engineRef.current?.setPhase('playing');
    setPhase('playing');
  };

  const handleSelectLine = (nextLine: LineId) => {
    setLineId(nextLine);
    engineRef.current?.loadLine(nextLine);
  };

  const handleSelectMode = (nextMode: GameMode) => {
    setMode(nextMode);
    engineRef.current?.setMode(nextMode);
  };

  const handleCycleWeather = () => {
    const order: WeatherMode[] = ['afternoon', 'sunset', 'night', 'rain'];
    const next = order[(order.indexOf(weather) + 1) % order.length];
    setWeather(next);
    engineRef.current?.applyWeather(next);
  };

  const handleUpdateToggle = <K extends keyof FeatureToggles>(
    key: K,
    val: FeatureToggles[K]
  ) => {
    setToggles((prev) => {
      const next = { ...prev, [key]: val };
      engineRef.current?.setToggles(next);
      return next;
    });
  };

  const handlePassengerTap = (fare: number) => {
    const res = tapInSmartCard(economy, LINES[lineId].stations[0].id, fare);
    if (!res.ok) {
      setTapError('Insufficient Smart Card balance. Tap Top Up to add funds.');
      return;
    }
    setTapError(null);
    setEconomy(res.next);
    engineRef.current?.setPassengerTapped(true);
  };

  const handlePayPassengerTicket = (fromIdx: number, toIdx: number, fare: number) => {
    const activeLine = LINES[lineId];
    const fromSt = activeLine.stations[fromIdx];
    const toSt = activeLine.stations[toIdx];
    if (!fromSt || !toSt || fromIdx === toIdx) return;

    if (economy.smartCardBalance < fare) {
      setBookingError(
        `Insufficient Smart Card balance (need ৳${fare}, have ৳${economy.smartCardBalance}). Click +100 to top up from Wallet.`
      );
      return;
    }

    setBookingError(null);
    setEconomy((prev) => ({
      ...prev,
      smartCardBalance: prev.smartCardBalance - fare,
      tappedIn: true,
      tapInStationId: fromSt.id,
    }));

    const ticketCode = `CTG-${activeLine.code}-${Math.floor(1000 + Math.random() * 9000)}`;
    const ticket: PassengerTicket = {
      id: ticketCode,
      lineId,
      fromIdx,
      toIdx,
      fromName: fromSt.name,
      fromBangla: fromSt.bangla,
      toName: toSt.name,
      toBangla: toSt.bangla,
      farePaid: fare,
      stops: Math.abs(toIdx - fromIdx),
    };
    engineRef.current?.confirmPassengerTicket(ticket);
  };

  const handleProceedToPlatform = () => {
    const params = new URLSearchParams(window.location.search);
    const reqScenario = params.get('scenario');
    const forced =
      reqScenario === 'waiting' || reqScenario === 'approaching' ? reqScenario : undefined;
    engineRef.current?.enterPassengerPlatform(forced);
  };

  const handleBookAnother = () => {
    const nextFrom = hud.passengerActiveTicket?.toIdx ?? 0;
    setBookingError(null);
    setBookingInitialFromIdx(nextFrom);
    engineRef.current?.startPassengerBooking(nextFrom);
  };

  const handleReturnHome = () => {
    setActiveModal('none');
    setBookingError(null);
    engineRef.current?.setPhase('title');
    setPhase('title');
  };

  const handleBuyPass = (type: TicketType) => {
    const res = buyPass(economy, type);
    if (res.ok) setEconomy(res.next);
  };

  const handleBuyLivery = (id: string) => {
    const res = purchaseLivery(economy, id);
    if (res.ok) setEconomy(res.next);
  };

  const handleBuyUpgrade = (id: string) => {
    const res = purchaseUpgrade(economy, id);
    if (res.ok) setEconomy(res.next);
  };

  const handleTrade = (id: string, action: 'buy' | 'sell', unitPrice: number) => {
    const res = tradeCollectible(economy, id, action, unitPrice);
    if (res.ok) setEconomy(res.next);
  };

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0b161b]">
      {/* Google Maps Platform Quota Exceeded Banner (only visible if triggered) */}
      {gmpQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2 text-xs md:text-sm text-center fixed top-0 left-0 right-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* Isolated Three.js WebGL Mount (never re-rendered on HUD ticks) */}
      <div
        ref={mountRef}
        data-testid="monorail-canvas-mount"
        className="fixed inset-0 w-screen h-screen z-0"
      />

      {/* Visible WebGL Fallback Card if initialization fails */}
      {webglError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0b161b] p-6">
          <div className="max-w-md w-full bg-[#11222a] border border-red-400/40 rounded-xl p-6 text-center shadow-2xl">
            <h2 className="font-display font-bold text-lg text-white mb-2">
              3D View Unavailable
            </h2>
            <p className="text-sm text-[#c3d6dc] mb-4">{webglError}</p>
            <button
              type="button"
              onClick={() => setEngineRetry((n) => n + 1)}
              className="px-4 py-2 rounded-lg bg-[#0E7C7B] hover:bg-[#119492] text-white text-sm font-semibold cursor-pointer"
            >
              Retry 3D Engine
            </button>
          </div>
        </div>
      )}

      {/* Title Screen */}
      {phase === 'title' && (
        <TitleScreen
          selectedMode={mode}
          selectedLine={lineId}
          onSelectMode={handleSelectMode}
          onSelectLine={handleSelectLine}
          onStart={handleStart}
          onOpenMap={() => setActiveModal('map')}
        />
      )}

      {/* Active Gameplay HUD */}
      {phase === 'playing' && (
        <DrivingHud
          hud={hud}
          line={LINES[lineId]}
          mode={mode}
          weather={weather}
          muted={muted}
          announcementsMuted={announcementsMuted}
          toggles={toggles}
          economy={economy}
          onThrottleChange={(v) => engineRef.current?.setThrottle(v)}
          onBrakeChange={(v) => engineRef.current?.setBrake(v)}
          onThrottleHeldChange={(held) => engineRef.current?.setThrottleHeld(held)}
          onBrakeHeldChange={(held) => engineRef.current?.setBrakeHeld(held)}
          onEmergencyBrake={() => engineRef.current?.triggerEmergencyBrake()}
          onToggleDoors={() => engineRef.current?.toggleDoorsAction()}
          onHorn={() => engineRef.current?.triggerHorn()}
          onToggleHeadlights={() => engineRef.current?.toggleHeadlights()}
          onToggleWipers={() => engineRef.current?.toggleWipers()}
          onCycleCamera={() => engineRef.current?.cycleCamera()}
          onSetCamera={(cam: CameraMode) => engineRef.current?.setCameraMode(cam)}
          onResetView={() => engineRef.current?.resetView()}
          onCycleWeather={handleCycleWeather}
          onToggleAutoPilot={() => handleUpdateToggle('autoPilot', !toggles.autoPilot)}
          onOpenMap={() => setActiveModal('map')}
          onOpenShop={() => setActiveModal('shop')}
          onOpenSettings={() => setActiveModal('settings')}
          onToggleMute={() => {
            const next = !muted;
            setMuted(next);
            engineRef.current?.setMuted(next);
          }}
          onToggleAnnouncementsMute={() => {
            const next = !announcementsMuted;
            setAnnouncementsMuted(next);
            engineRef.current?.setAnnouncementsMuted(next);
          }}
          onPause={() => {
            engineRef.current?.setPhase('paused');
            setPhase('paused');
          }}
          onPassengerTapIn={handlePassengerTap}
          onBoardTrain={() => engineRef.current?.boardAsPassenger()}
          onExitTrain={() => engineRef.current?.exitPassengerTrain()}
          tapError={tapError}
          fpsRef={fpsRef}
        />
      )}

      {/* Passenger Mode End-to-End Ticket Booking, Confirmation & Trip Complete Modals */}
      {phase === 'playing' && mode === 'passenger' && activeModal === 'none' && hud.passengerStage === 'booking' && (
        <TicketBookingPanel
          line={LINES[lineId]}
          economy={economy}
          initialFromIdx={bookingInitialFromIdx}
          error={bookingError}
          onTopUp={(amt) => {
            setBookingError(null);
            setEconomy((prev) => topUpSmartCard(prev, amt));
          }}
          onPay={handlePayPassengerTicket}
          onReturnHome={handleReturnHome}
        />
      )}

      {phase === 'playing' &&
        mode === 'passenger' &&
        hud.passengerStage === 'confirmed' &&
        hud.passengerActiveTicket && (
          <TicketConfirmedCard
            ticket={hud.passengerActiveTicket}
            remainingBalance={economy.smartCardBalance}
            onProceedToPlatform={handleProceedToPlatform}
          />
        )}

      {phase === 'playing' &&
        mode === 'passenger' &&
        hud.passengerStage === 'trip_complete' &&
        hud.passengerActiveTicket && (
          <TripCompleteCard
            ticket={hud.passengerActiveTicket}
            remainingBalance={economy.smartCardBalance}
            onBookAnother={handleBookAnother}
            onReturnHome={handleReturnHome}
          />
        )}

      {/* Intermediate Station Stop Toast */}
      {stopToast && phase === 'playing' && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-30 pointer-events-none bg-[rgba(12,28,34,0.94)] border border-[#2ad1c9]/60 rounded-lg px-5 py-2.5 shadow-xl flex items-center gap-4">
          <div className="w-9 h-9 rounded-md bg-[#0E7C7B] flex items-center justify-center font-display font-extrabold text-lg text-white">
            {stopToast.grade}
          </div>
          <div>
            <div className="text-sm font-display font-bold text-white">
              {stopToast.stationName} · {stopToast.stopOffsetM > 0 ? '+' : ''}
              {stopToast.stopOffsetM.toFixed(1)} m
            </div>
            <div className="text-xs text-[#fde68a] font-mono-num">
              +৳{stopToast.creditsEarned} · +{stopToast.xpEarned} XP · {stopToast.satisfaction}% sat.
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      {phase === 'paused' && (
        <PauseModal
          onResume={() => {
            engineRef.current?.setPhase('playing');
            setPhase('playing');
          }}
          onRestart={() => {
            engineRef.current?.resetTripState();
            engineRef.current?.setPhase('playing');
            setPhase('playing');
          }}
          onTitle={() => {
            engineRef.current?.setPhase('title');
            setPhase('title');
          }}
        />
      )}

      {phase === 'gameover' && hud.finalReport && (
        <TripSummaryModal
          report={hud.finalReport}
          bestScore={economy.bestScore}
          onPlayAgain={handleStart}
          onTitle={() => {
            engineRef.current?.setPhase('title');
            setPhase('title');
          }}
        />
      )}

      {activeModal === 'map' && (
        <MapModal
          activeLineId={lineId}
          onSelectLine={handleSelectLine}
          onClose={() => setActiveModal('none')}
        />
      )}

      {activeModal === 'shop' && (
        <EconomyModal
          economy={economy}
          onTopUp={(amt) => setEconomy((prev) => topUpSmartCard(prev, amt))}
          onBuyPass={handleBuyPass}
          onBuyLivery={handleBuyLivery}
          onBuyUpgrade={handleBuyUpgrade}
          onTrade={handleTrade}
          onClose={() => setActiveModal('none')}
        />
      )}

      {activeModal === 'settings' && (
        <SettingsModal
          toggles={toggles}
          weather={weather}
          cameraMode={hud.cameraMode}
          onUpdateToggle={handleUpdateToggle}
          onSetWeather={(w) => {
            setWeather(w);
            engineRef.current?.applyWeather(w);
          }}
          onSetCamera={(cam) => engineRef.current?.setCameraMode(cam)}
          onClose={() => setActiveModal('none')}
        />
      )}
      {/* One-time dismissible iPhone Bangla hint for fullscreen play */}
      {showIosHint && (
        <div
          data-testid="ios-a2hs-hint"
          className="fixed bottom-3 left-3 right-3 z-40 mx-auto max-w-md bg-[rgba(12,24,30,0.96)] border border-[#2ad1c9]/50 rounded-xl px-3.5 py-2.5 shadow-2xl flex items-center justify-between gap-3 text-xs text-[#e8f6f7]"
          style={{ bottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
        >
          <span className="leading-snug">
            URL বার ছাড়া ফুলস্ক্রিনে খেলতে Safari-এর{' '}
            <strong className="text-[#6df2eb]">Share &gt; Add to Home Screen</strong> ট্যাপ করুন।
          </span>
          <button
            type="button"
            onClick={handleDismissIosHint}
            className="shrink-0 px-2.5 py-1 rounded-md bg-[#0E7C7B] hover:bg-[#129998] text-white font-semibold cursor-pointer"
          >
            বুঝেছি
          </button>
        </div>
      )}
    </div>
  );
}
