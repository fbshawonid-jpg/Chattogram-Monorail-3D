import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import type { MonorailEngine as MonorailEngineType } from './game/engine/MonorailEngine';
import { LINES } from './game/data/routes';
import {
  buyPass,
  getEquippedLivery,
  getUpgradeModifiers,
  loadEconomy,
  purchaseLivery,
  purchaseUpgrade,
  saveEconomy,
  topUpSmartCard,
  tradeCollectible,
} from './game/systems/economy';
import { hudStore, useHudSelector } from './game/systems/hudStore';
import {
  DEFAULT_TOGGLES,
  type AppPhase,
  type CameraMode,
  type EconomyState,
  type FeatureToggles,
  type GameMode,
  type GraphicsQuality,
  type LineId,
  type PassengerTicket,
  type StopScoreReport,
  type TicketType,
  type WeatherMode,
} from './game/systems/types';
import { TitleScreen } from './components/TitleScreen';
import { DrivingHud } from './components/DrivingHud';

// Lazy-load secondary modals so initial mobile JS parse stays lean and fast
const MapModal = lazy(() =>
  import('./components/MapModal').then((m) => ({ default: m.MapModal }))
);
const EconomyModal = lazy(() =>
  import('./components/EconomyModal').then((m) => ({ default: m.EconomyModal }))
);
const SettingsModal = lazy(() =>
  import('./components/SettingsModal').then((m) => ({ default: m.SettingsModal }))
);
const PauseModal = lazy(() =>
  import('./components/StatusModal').then((m) => ({ default: m.PauseModal }))
);
const TripSummaryModal = lazy(() =>
  import('./components/StatusModal').then((m) => ({ default: m.TripSummaryModal }))
);
const TicketBookingPanel = lazy(() =>
  import('./components/PassengerModals').then((m) => ({ default: m.TicketBookingPanel }))
);
const TicketConfirmedCard = lazy(() =>
  import('./components/PassengerModals').then((m) => ({ default: m.TicketConfirmedCard }))
);
const TripCompleteCard = lazy(() =>
  import('./components/PassengerModals').then((m) => ({ default: m.TripCompleteCard }))
);

function loadInitialToggles(): FeatureToggles {
  try {
    const saved = localStorage.getItem('ctg_graphics_quality') as GraphicsQuality | null;
    if (saved === 'auto' || saved === 'low' || saved === 'medium' || saved === 'high') {
      return { ...DEFAULT_TOGGLES, graphicsQuality: saved };
    }
  } catch {
    // Ignore storage failures
  }
  return DEFAULT_TOGGLES;
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<MonorailEngineType | null>(null);
  const fpsRef = useRef<HTMLSpanElement | null>(null);
  const debugRef = useRef<HTMLDivElement | null>(null);
  const debugEnabled = useRef<boolean>(
    typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('debug') === '1'
  );

  // Subscribe only to rare top-level state slices (speed/distance ticks never re-render App!)
  const passengerStage = useHudSelector((s) => s.passengerStage);
  const passengerActiveTicket = useHudSelector((s) => s.passengerActiveTicket);
  const finalReport = useHudSelector((s) => s.finalReport);
  const cameraMode = useHudSelector((s) => s.cameraMode);

  const [engineReady, setEngineReady] = useState(false);
  const [phase, setPhase] = useState<AppPhase>('title');
  const [mode, setMode] = useState<GameMode>('driver');
  const [lineId, setLineId] = useState<LineId>('line1');
  const [weather, setWeather] = useState<WeatherMode>('afternoon');
  const [toggles, setToggles] = useState<FeatureToggles>(loadInitialToggles);
  const [muted, setMuted] = useState(false);
  const [announcementsMuted, setAnnouncementsMuted] = useState(false);
  const [economy, setEconomy] = useState<EconomyState>(() => loadEconomy());

  const [activeModal, setActiveModal] = useState<'none' | 'map' | 'shop' | 'settings'>('none');
  const [stopToast, setStopToast] = useState<StopScoreReport | null>(null);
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

  useEffect(() => {
    document.body.dataset.state = phase;
  }, [phase]);

  useEffect(() => {
    const handler = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  useEffect(() => {
    saveEconomy(economy);
    engineRef.current?.setLivery(getEquippedLivery(economy));
    engineRef.current?.setUpgrades(getUpgradeModifiers(economy));
  }, [economy]);

  // Lazy-load and initialize isolated Three.js engine with ResizeObserver & loading screen
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    let cancelled = false;
    let engine: MonorailEngineType | null = null;
    let observer: ResizeObserver | null = null;

    setWebglError(null);
    setEngineReady(false);

    (async () => {
      try {
        const { MonorailEngine } = await import('./game/engine/MonorailEngine');
        if (cancelled) return;

        const initialEco = loadEconomy();
        const initialToggles = loadInitialToggles();
        engine = new MonorailEngine(el, {
          lineId: 'line1',
          toggles: initialToggles,
          livery: getEquippedLivery(initialEco),
          weather: 'afternoon',
          callbacks: {
            onHudUpdate: (snapshot) => {
              hudStore.setSnapshot(snapshot);
            },
            onFpsUpdate: (fps) => {
              if (fpsRef.current) {
                fpsRef.current.textContent = `${fps} FPS`;
              }
            },
            onDebugUpdate: debugEnabled.current
              ? (stats) => {
                  if (debugRef.current) {
                    debugRef.current.textContent = `FPS: ${stats.fps} | Calls: ${stats.calls} | Tris: ${stats.triangles.toLocaleString()} | Geo: ${stats.geometries} | DPR: ${stats.pixelRatio.toFixed(2)} | Q: ${stats.quality}`;
                  }
                }
              : undefined,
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

        observer =
          typeof ResizeObserver !== 'undefined'
            ? new ResizeObserver(() => {
                engineRef.current?.resize();
              })
            : null;
        observer?.observe(el);
        setEngineReady(true);
      } catch (err) {
        if (cancelled) return;
        const msg =
          err instanceof Error
            ? err.message
            : 'WebGL 3D rendering could not be initialized in this browser.';
        setWebglError(msg);
      }
    })();

    return () => {
      cancelled = true;
      observer?.disconnect();
      engine?.dispose();
      engineRef.current = null;
    };
  }, [engineRetry]);

  const enterFullscreenLandscape = useCallback(() => {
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
  }, []);

  const handleDismissIosHint = useCallback(() => {
    setShowIosHint(false);
    try {
      localStorage.setItem('ctg_ios_a2hs_dismissed', '1');
    } catch {
      // Ignore storage failures
    }
  }, []);

  const handleStart = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    enterFullscreenLandscape();
    setActiveModal('none');
    setStopToast(null);
    setBookingError(null);
    engineRef.current?.setMode(mode);
    if (mode === 'passenger') {
      setBookingInitialFromIdx(0);
      engineRef.current?.startPassengerBooking(0);
    }
    engineRef.current?.setPhase('playing');
    setPhase('playing');
  }, [enterFullscreenLandscape, mode]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (phase === 'title' && engineReady && (e.code === 'Enter' || e.code === 'Space')) {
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
  }, [phase, activeModal, engineReady, handleStart]);

  const handleSelectLine = useCallback((nextLine: LineId) => {
    setLineId(nextLine);
    engineRef.current?.loadLine(nextLine);
  }, []);

  const handleSelectMode = useCallback((nextMode: GameMode) => {
    setMode(nextMode);
    engineRef.current?.setMode(nextMode);
  }, []);

  const handleCycleWeather = useCallback(() => {
    const order: WeatherMode[] = ['afternoon', 'sunset', 'night', 'rain'];
    setWeather((prev) => {
      const next = order[(order.indexOf(prev) + 1) % order.length];
      engineRef.current?.applyWeather(next);
      return next;
    });
  }, []);

  const handleUpdateToggle = useCallback(
    <K extends keyof FeatureToggles>(key: K, val: FeatureToggles[K]) => {
      if (key === 'graphicsQuality') {
        try {
          localStorage.setItem('ctg_graphics_quality', String(val));
        } catch {
          // Ignore storage failures
        }
      }
      setToggles((prev) => {
        const next = { ...prev, [key]: val };
        engineRef.current?.setToggles(next);
        return next;
      });
    },
    []
  );

  const handlePayPassengerTicket = useCallback(
    (fromIdx: number, toIdx: number, fare: number) => {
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
    },
    [lineId, economy.smartCardBalance]
  );

  const handleProceedToPlatform = useCallback(() => {
    const params = new URLSearchParams(window.location.search);
    const reqScenario = params.get('scenario');
    const forced =
      reqScenario === 'waiting' || reqScenario === 'approaching' ? reqScenario : undefined;
    engineRef.current?.enterPassengerPlatform(forced);
  }, []);

  const handleBookAnother = useCallback(() => {
    const nextFrom = passengerActiveTicket?.toIdx ?? 0;
    setBookingError(null);
    setBookingInitialFromIdx(nextFrom);
    engineRef.current?.startPassengerBooking(nextFrom);
  }, [passengerActiveTicket]);

  const handleReturnHome = useCallback(() => {
    setActiveModal('none');
    setBookingError(null);
    engineRef.current?.setPhase('title');
    setPhase('title');
  }, []);

  const handleThrottleHeld = useCallback((held: boolean) => {
    engineRef.current?.setThrottleHeld(held);
  }, []);

  const handleBrakeHeld = useCallback((held: boolean) => {
    engineRef.current?.setBrakeHeld(held);
  }, []);

  const handleReverseHeld = useCallback((held: boolean) => {
    engineRef.current?.setReverseHeld(held);
  }, []);

  const handleEmergencyBrake = useCallback(() => engineRef.current?.triggerEmergencyBrake(), []);
  const handleToggleDoors = useCallback(() => engineRef.current?.toggleDoorsAction(), []);
  const handleHorn = useCallback(() => engineRef.current?.triggerHorn(), []);
  const handleToggleHeadlights = useCallback(() => engineRef.current?.toggleHeadlights(), []);
  const handleToggleWipers = useCallback(() => engineRef.current?.toggleWipers(), []);
  const handleCycleCamera = useCallback(() => engineRef.current?.cycleCamera(), []);
  const handleSetCamera = useCallback((cam: CameraMode) => engineRef.current?.setCameraMode(cam), []);
  const handleResetView = useCallback(() => engineRef.current?.resetView(), []);
  const handleToggleAutoPilot = useCallback(() => {
    setToggles((prev) => {
      const next = { ...prev, autoPilot: !prev.autoPilot };
      engineRef.current?.setToggles(next);
      return next;
    });
  }, []);
  const handleOpenMap = useCallback(() => setActiveModal('map'), []);
  const handleOpenShop = useCallback(() => setActiveModal('shop'), []);
  const handleOpenSettings = useCallback(() => setActiveModal('settings'), []);
  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      engineRef.current?.setMuted(next);
      return next;
    });
  }, []);
  const handleToggleAnnouncementsMute = useCallback(() => {
    setAnnouncementsMuted((prev) => {
      const next = !prev;
      engineRef.current?.setAnnouncementsMuted(next);
      return next;
    });
  }, []);
  const handlePause = useCallback(() => {
    engineRef.current?.setPhase('paused');
    setPhase('paused');
  }, []);
  const handleBoardTrain = useCallback(() => engineRef.current?.boardAsPassenger(), []);
  const handleExitTrain = useCallback(() => engineRef.current?.exitPassengerTrain(), []);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0b161b]">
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

      {/* Lightweight Loading Screen while 3D Engine chunk loads & builds */}
      {!engineReady && !webglError && (
        <div
          data-testid="loading-screen"
          className="fixed inset-0 z-30 flex flex-col items-center justify-center bg-[#0b161b] text-white p-6"
        >
          <div className="w-12 h-12 rounded-xl bg-[#0E7C7B] flex items-center justify-center mb-4 shadow-lg shadow-[#0E7C7B]/30">
            <div className="w-6 h-1.5 rounded-full bg-white animate-pulse" />
          </div>
          <h1 className="font-display font-bold text-xl tracking-wide">Chattogram Monorail 3D</h1>
          <p className="text-xs text-[#8cb9c4] mt-1">Loading 3D corridor &amp; stations...</p>
          <div className="w-44 h-1 rounded-full bg-white/10 overflow-hidden mt-4">
            <div className="h-full w-1/2 rounded-full bg-[#2ad1c9] animate-pulse" />
          </div>
        </div>
      )}

      {/* WebGL Error Fallback */}
      {webglError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0b161b] p-6">
          <div className="max-w-md w-full bg-[#11222a] border border-red-400/40 rounded-xl p-6 text-center shadow-2xl">
            <h2 className="font-display font-bold text-lg text-white mb-2">3D View Unavailable</h2>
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
      {engineReady && phase === 'title' && (
        <TitleScreen
          selectedMode={mode}
          selectedLine={lineId}
          onSelectMode={handleSelectMode}
          onSelectLine={handleSelectLine}
          onStart={handleStart}
          onOpenMap={handleOpenMap}
        />
      )}

      {/* Active Gameplay HUD (slice-subscribed via useSyncExternalStore) */}
      {phase === 'playing' && (
        <DrivingHud
          line={LINES[lineId]}
          mode={mode}
          weather={weather}
          muted={muted}
          announcementsMuted={announcementsMuted}
          toggles={toggles}
          economy={economy}
          onThrottleHeldChange={handleThrottleHeld}
          onBrakeHeldChange={handleBrakeHeld}
          onReverseHeldChange={handleReverseHeld}
          onEmergencyBrake={handleEmergencyBrake}
          onToggleDoors={handleToggleDoors}
          onHorn={handleHorn}
          onToggleHeadlights={handleToggleHeadlights}
          onToggleWipers={handleToggleWipers}
          onCycleCamera={handleCycleCamera}
          onSetCamera={handleSetCamera}
          onResetView={handleResetView}
          onCycleWeather={handleCycleWeather}
          onToggleAutoPilot={handleToggleAutoPilot}
          onOpenMap={handleOpenMap}
          onOpenShop={handleOpenShop}
          onOpenSettings={handleOpenSettings}
          onToggleMute={handleToggleMute}
          onToggleAnnouncementsMute={handleToggleAnnouncementsMute}
          onPause={handlePause}
          onBoardTrain={handleBoardTrain}
          onExitTrain={handleExitTrain}
          fpsRef={fpsRef}
        />
      )}

      {/* Lazy-Loaded Passenger Modals & Secondary Overlays */}
      <Suspense fallback={null}>
        {phase === 'playing' &&
          mode === 'passenger' &&
          activeModal === 'none' &&
          passengerStage === 'booking' && (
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
          passengerStage === 'confirmed' &&
          passengerActiveTicket && (
            <TicketConfirmedCard
              ticket={passengerActiveTicket}
              remainingBalance={economy.smartCardBalance}
              onProceedToPlatform={handleProceedToPlatform}
            />
          )}

        {phase === 'playing' &&
          mode === 'passenger' &&
          passengerStage === 'trip_complete' &&
          passengerActiveTicket && (
            <TripCompleteCard
              ticket={passengerActiveTicket}
              remainingBalance={economy.smartCardBalance}
              onBookAnother={handleBookAnother}
              onReturnHome={handleReturnHome}
            />
          )}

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

        {phase === 'gameover' && finalReport && (
          <TripSummaryModal
            report={finalReport}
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
            onBuyPass={(type: TicketType) => {
              const res = buyPass(economy, type);
              if (res.ok) setEconomy(res.next);
            }}
            onBuyLivery={(id: string) => {
              const res = purchaseLivery(economy, id);
              if (res.ok) setEconomy(res.next);
            }}
            onBuyUpgrade={(id: string) => {
              const res = purchaseUpgrade(economy, id);
              if (res.ok) setEconomy(res.next);
            }}
            onTrade={(id: string, action: 'buy' | 'sell', unitPrice: number) => {
              const res = tradeCollectible(economy, id, action, unitPrice);
              if (res.ok) setEconomy(res.next);
            }}
            onClose={() => setActiveModal('none')}
          />
        )}

        {activeModal === 'settings' && (
          <SettingsModal
            toggles={toggles}
            weather={weather}
            cameraMode={cameraMode}
            onUpdateToggle={handleUpdateToggle}
            onSetWeather={(w) => {
              setWeather(w);
              engineRef.current?.applyWeather(w);
            }}
            onSetCamera={handleSetCamera}
            onClose={() => setActiveModal('none')}
          />
        )}
      </Suspense>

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

      {/* Optional ?debug=1 performance overlay (direct DOM write, zero re-renders) */}
      {debugEnabled.current && (
        <div
          ref={debugRef}
          data-testid="debug-overlay"
          className="fixed top-14 right-3 z-50 pointer-events-none px-2.5 py-1 rounded bg-black/80 border border-[#2ad1c9]/50 font-mono-num text-[10px] text-[#7ef4ee] whitespace-nowrap"
        >
          FPS: -- | Calls: -- | Tris: -- | Geo: -- | DPR: -- | Q: --
        </div>
      )}
    </div>
  );
}
