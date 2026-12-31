import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  buildMonorailRig,
  AISLE_HALF_WIDTH,
  CAR_SPACING,
  DOOR_OFFSETS_Z,
  FLOOR_TOP_Y,
  SEAT_CENTER_X,
  SEAT_TOP_Y,
  type MonorailRig,
} from '../models/monorail';
import {
  buildChattogramWorld,
  createCommuterFigure,
  TRACK_OFFSET,
  type ChattogramWorld,
  type CommuterFigure,
} from '../world/chattogramWorld';
import { LINES, getOsmRoute, getSpeedLimitAtT } from '../data/routes';
import {
  createInitialPhysicsState,
  stepTrainPhysics,
  evaluateStopAlignment,
  computeAutoPilotControls,
  mpsToKmh,
  type TrainPhysicsState,
} from '../systems/trainPhysics';
import {
  createInitialDoorState,
  toggleDoors,
  stepDoorState,
  areDoorsBlockingMotion,
  type DoorSystemState,
} from '../systems/doorManager';
import { computeStopReport } from '../systems/scoring';
import { TransitAudioEngine } from '../systems/audio';
import type {
  AppPhase,
  CameraMode,
  FeatureToggles,
  GameMode,
  GraphicsQuality,
  HudSnapshot,
  LineId,
  PassengerStage,
  PassengerTicket,
  StopScoreReport,
  TrainLivery,
  WeatherMode,
} from '../systems/types';

export interface DebugStats {
  fps: number;
  calls: number;
  triangles: number;
  geometries: number;
  pixelRatio: number;
  quality: string;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onStopComplete: (report: StopScoreReport, isFinalStop: boolean) => void;
  onOpenMap?: () => void;
  onPassengerTapPrompt?: () => void;
  onFpsUpdate?: (fps: number) => void;
  onDebugUpdate?: (stats: DebugStats) => void;
}

const WEATHER_PRESETS: Record<
  WeatherMode,
  {
    bgHex: number;
    fogHex: number;
    fogDensity: number;
    sunHex: number;
    sunInt: number;
    hemiSky: number;
    hemiGround: number;
    hemiInt: number;
    exposure: number;
    isNight: boolean;
    isRain: boolean;
    bloom: { strength: number; radius: number; threshold: number };
  }
> = {
  afternoon: {
    bgHex: 0xaad6ec,
    fogHex: 0xd7c3a5,
    fogDensity: 0.00175,
    sunHex: 0xffd9ad,
    sunInt: 1.9,
    hemiSky: 0x829eae,
    hemiGround: 0x5c7f4e,
    hemiInt: 0.82,
    exposure: 0.88,
    isNight: false,
    isRain: false,
    // Off in bright daylight so sky and white walls never wash out
    bloom: { strength: 0.0, radius: 0.35, threshold: 1.35 },
  },
  cloudy: {
    bgHex: 0x9ba9ae,
    fogHex: 0xaab7bb,
    fogDensity: 0.0018,
    sunHex: 0xdce1df,
    sunInt: 0.82,
    hemiSky: 0x9eafb8,
    hemiGround: 0x505950,
    hemiInt: 0.9,
    exposure: 1.02,
    isNight: false,
    isRain: false,
    bloom: { strength: 0.08, radius: 0.4, threshold: 1.1 },
  },
  'morning-fog': {
    bgHex: 0xc2d0cf,
    fogHex: 0xc7d2d0,
    fogDensity: 0.0034,
    sunHex: 0xffe7c1,
    sunInt: 1.35,
    hemiSky: 0xc5d9e0,
    hemiGround: 0x747b6d,
    hemiInt: 1.0,
    exposure: 1.04,
    isNight: false,
    isRain: false,
    bloom: { strength: 0.05, radius: 0.45, threshold: 1.2 },
  },
  sunset: {
    bgHex: 0xe69f73,
    fogHex: 0xdca07b,
    fogDensity: 0.00175,
    sunHex: 0xffb36c,
    sunInt: 2.1,
    hemiSky: 0xec9e7d,
    hemiGround: 0x4b4a3f,
    hemiInt: 0.85,
    exposure: 1.05,
    isNight: false,
    isRain: false,
    // Medium warm glow for streetlights, station LEDs, and headlights at evening
    bloom: { strength: 0.32, radius: 0.45, threshold: 0.92 },
  },
  night: {
    bgHex: 0x0d1b2a,
    fogHex: 0x102032,
    fogDensity: 0.0022,
    sunHex: 0x7da2d4,
    sunInt: 0.55,
    hemiSky: 0x243b55,
    hemiGround: 0x151e22,
    hemiInt: 0.45,
    exposure: 0.92,
    isNight: true,
    isRain: false,
    // Strong selective glow for headlights, taillights, streetlights, station LEDs & lit windows
    bloom: { strength: 0.65, radius: 0.55, threshold: 0.85 },
  },
  rain: {
    bgHex: 0x7a92a1,
    fogHex: 0x8ea3b0,
    fogDensity: 0.0028,
    sunHex: 0xd2e1eb,
    sunInt: 1.1,
    hemiSky: 0x8ba2b0,
    hemiGround: 0x3b4d3e,
    hemiInt: 0.95,
    exposure: 0.96,
    isNight: false,
    isRain: true,
    // Medium soft halo on bright lamps through overcast monsoon air
    bloom: { strength: 0.36, radius: 0.5, threshold: 0.9 },
  },
};

// Zero-GC pre-allocated scratch math helpers outside the render loop
const _carPos = new THREE.Vector3();
const _carTan = new THREE.Vector3();
const _desiredCamPos = new THREE.Vector3();
const _desiredLook = new THREE.Vector3();
const _currentLook = new THREE.Vector3();
const _camForward = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);
const _midPos = new THREE.Vector3();
const _horizDir = new THREE.Vector3();
const _lookDir = new THREE.Vector3();
const _leadDelta = new THREE.Vector3();
const _prevLeadPos = new THREE.Vector3();
const _trackRight = new THREE.Vector3();
const _cockpitMapForward = new THREE.Vector3();
const MAX_PASSENGER_LOOK_YAW = (120 * Math.PI) / 180;
const MAX_COCKPIT_LOOK_YAW = Math.PI;

interface AiMonorail {
  rig: MonorailRig;
  distanceM: number;
  speedMps: number;
  targetStationIdx: number;
  dwellTimer: number | null;
  doorState: 'closed' | 'opening' | 'open' | 'closing';
  doorProgress: number;
  stoppedAtStationIdx: number;
}

interface BoardingAgent {
  figure: CommuterFigure;
  carIdx: 0 | 1;
  direction: 'exit' | 'board';
  waypoints: THREE.Vector3[];
  segmentIdx: number;
  segmentT: number;
  speed: number;
  walkPhase: number;
  delay: number;
  counted: boolean;
  done: boolean;
  targetYawWhenIdle: number;
}

/**
 * Generates a realistic outdoor afternoon Chattogram sky-horizon-ground reflection scene
 * for PMREMGenerator so clearcoat paint, curved glass windshields, and brushed stainless
 * steel show warm sun highlights above and soft green/asphalt bounce below.
 */
function buildSkyEnvironmentScene(): THREE.Scene {
  const envScene = new THREE.Scene();
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#244a68');
  grad.addColorStop(0.32, '#648ca0');
  grad.addColorStop(0.47, '#d8c2a2');
  grad.addColorStop(0.52, '#9a9b7e');
  grad.addColorStop(0.75, '#4c664a');
  grad.addColorStop(1.0, '#2b342e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  // Soft sunlit glare lobe + subtle wispy afternoon clouds
  const sunGrad = ctx.createRadialGradient(340, 108, 3, 340, 108, 76);
  sunGrad.addColorStop(0, 'rgba(255, 226, 184, 0.78)');
  sunGrad.addColorStop(0.4, 'rgba(245, 194, 145, 0.34)');
  sunGrad.addColorStop(1, 'rgba(245, 194, 145, 0)');
  ctx.fillStyle = sunGrad;
  ctx.fillRect(0, 0, 512, 180);

  ctx.fillStyle = 'rgba(245, 232, 210, 0.28)';
  ctx.beginPath();
  ctx.ellipse(140, 112, 70, 14, 0, 0, Math.PI * 2);
  ctx.ellipse(250, 116, 52, 11, 0, 0, Math.PI * 2);
  ctx.ellipse(420, 106, 62, 12, 0, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  const geo = new THREE.SphereGeometry(40, 24, 16);
  const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide });
  const dome = new THREE.Mesh(geo, mat);
  envScene.add(dome);
  envScene.userData.disposeTemp = () => {
    geo.dispose();
    mat.dispose();
    tex.dispose();
  };
  return envScene;
}

function createSkyBackgroundTexture(mode: WeatherMode): THREE.CanvasTexture {
  const palettes: Record<WeatherMode, [string, string, string]> = {
    afternoon: ['#244a68', '#7294a1', '#d7b58d'],
    cloudy: ['#647985', '#a2afb3', '#cbc9bd'],
    'morning-fog': ['#a8c3d0', '#c8d6d4', '#f1e6d3'],
    sunset: ['#694f67', '#d88e70', '#f4bd86'],
    night: ['#071526', '#163653', '#26394a'],
    rain: ['#586b77', '#82939b', '#aeb8b7'],
  };
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not create the sky background canvas.');
  const palette = palettes[mode];
  const gradient = context.createLinearGradient(0, 0, 0, canvas.height);
  gradient.addColorStop(0, palette[0]);
  gradient.addColorStop(0.52, palette[1]);
  gradient.addColorStop(1, palette[2]);
  context.fillStyle = gradient;
  context.fillRect(0, 0, canvas.width, canvas.height);

  if (mode !== 'night') {
    const cloudOpacity = mode === 'cloudy' || mode === 'rain' ? 0.52 : 0.3;
    context.save();
    context.filter = 'blur(18px)';
    for (let index = 0; index < 19; index += 1) {
      const x = (index * 173 + 41) % canvas.width;
      const y = 95 + ((index * 67) % 145);
      const width = 50 + (index % 5) * 18;
      context.fillStyle = `rgba(78, 91, 96, ${cloudOpacity * 0.22})`;
      context.beginPath();
      context.ellipse(x, y + 7, width * 0.92, 17 + (index % 3) * 5, 0, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = `rgba(247, 241, 228, ${cloudOpacity})`;
      for (const offset of [-0.48, 0, 0.48]) {
        context.beginPath();
        context.ellipse(
          x + width * offset,
          y,
          width * (offset === 0 ? 0.62 : 0.52),
          13 + (index % 3) * 5,
          0,
          0,
          Math.PI * 2
        );
        context.fill();
      }
    }
    context.restore();

    if (mode === 'afternoon' || mode === 'sunset' || mode === 'morning-fog') {
      const sun = context.createRadialGradient(710, 232, 4, 710, 232, 145);
      sun.addColorStop(0, 'rgba(255, 221, 176, 0.5)');
      sun.addColorStop(1, 'rgba(255, 213, 166, 0)');
      context.fillStyle = sun;
      context.fillRect(560, 55, 300, 300);
    }
  } else {
    context.fillStyle = 'rgba(225, 236, 248, 0.55)';
    for (let index = 0; index < 70; index += 1) {
      const x = (index * 131 + 19) % canvas.width;
      const y = (index * 71 + 23) % 210;
      context.fillRect(x, y, 1.4, 1.4);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  return texture;
}

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class MonorailEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private ambientLight: THREE.AmbientLight;
  private speedLines: THREE.LineSegments;
  private speedLineMat: THREE.LineBasicMaterial;
  private speedLineGeo: THREE.BufferGeometry;
  private windshieldDrops: THREE.Points;
  private windshieldDropGeo: THREE.BufferGeometry;
  private windshieldDropMat: THREE.PointsMaterial;
  private currentFov = 58;
  private fog: THREE.FogExp2;
  private pmrem: THREE.PMREMGenerator;
  private envTex: THREE.Texture;
  private skyBackground: THREE.CanvasTexture;
  private isSoftwareGl: boolean;
  private isMobileDevice: boolean;
  private lastPixelRatio = 1;
  private composer: EffectComposer | null = null;
  private composerTarget: THREE.WebGLRenderTarget | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private outputPass: OutputPass | null = null;

  private world: ChattogramWorld | null = null;
  private rig: MonorailRig | null = null;
  private cockpitMapCenter = new THREE.Vector2();
  private cockpitMapFetchCenter = new THREE.Vector2(Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY);
  private cockpitMapLastFetchMs = Number.NEGATIVE_INFINITY;
  private cockpitMapFeatures: ReturnType<ChattogramWorld['getMapFeaturesNear']> = {
    roads: [],
    buildings: [],
  };
  private cockpitMapRoute: [number, number][] = [];
  private cockpitMapRouteId: LineId | null = null;
  private aiTrains: AiMonorail[] = [];
  private aiStationPsdTargets: number[] = [];
  private audio = new TransitAudioEngine();

  private lineId: LineId = 'line1';
  private phase: AppPhase = 'title';
  private mode: GameMode = 'driver';
  private cameraMode: CameraMode = 'cockpit';
  private weather: WeatherMode = 'afternoon';
  private toggles: FeatureToggles;
  private livery: TrainLivery;
  private upgrades = { accelMultiplier: 1.0, brakeMultiplier: 1.0 };

  private physics: TrainPhysicsState;
  private doors: DoorSystemState;
  private currentStationIdx = 0;
  private nextStationIdx = 1;
  private stopsCompleted = 0;
  private scoredStationIndices = new Set<number>();

  private headlightsOn = true;
  private wipersOn = false;
  private tripElapsedSec = 0;
  private legStartSec = 0;
  private legViolationsBase = 0;
  private legComfortBase = 0;
  private announcementText = '';
  private announcementBangla = '';
  private passengerBoarded = false;
  private passengerTappedIn = false;
  private passengerArrived = false;
  private trainingStep = 0;
  private finalReport: StopScoreReport | null = null;
  private lastHudEmit = 0;
  private fpsFrames = 0;
  private fpsAccumSec = 0;
  private lastRenderTime = 0;
  private smoothedFps = 60;
  private autoDpr: number;
  private autoLowSec = 0;
  private autoHighSec = 0;
  private autoCooldownSec = 2.0;
  private activeQuality: Exclude<GraphicsQuality, 'auto'> = 'high';

  // Boarding / alighting animated 3D passengers & live count
  private passengerCount = 18;
  private exitedCount = 0;
  private boardedCount = 0;
  private boardingStatus: 'idle' | 'boarding' | 'alighting' | 'complete' = 'idle';
  private boardingAgents: BoardingAgent[] = [];
  private ambientCabinPassengers: CommuterFigure[] = [];
  private lastBoardingStationIdx = -1;

  // Passenger Mode journey state machine & dual-cab forward/reverse shuttle support
  private passengerStage: PassengerStage = 'booking';
  private passengerScenario: 'waiting' | 'approaching' | null = null;
  private passengerActiveTicket: PassengerTicket | null = null;
  private passengerTravelDir: 1 | -1 = 1;
  private passengerArrivalTimer: number | null = null;
  private passengerBoardCountdown: number | null = null;
  private passengerStopTimer: number | null = null;
  private lastCountdownSecEmitted: number | null = null;
  private approachAnnouncedStations = new Set<number>();
  private passengerStopCompletedStations = new Set<number>();
  private pendingStationAdvance = false;
  private platformFocusStationIdx = 0;

  // Captain Mode auto exterior camera when doors open
  private captainDoorExtActive = false;
  private captainDoorStationIdx = 0;
  private captainPrevCamMode: CameraMode = 'cockpit';
  private snapNextPlatformCam = false;

  // Input & 360° Free-Look Camera state
  private keys = new Set<string>();
  private throttleHeld = false;
  private brakeHeld = false;
  private reverseHeld = false;
  private prevForwardActive = false;
  private prevReverseActive = false;
  private tapPulseSec = 0;
  private brakeHoldLatched = true;
  private closeDoorsWarningTimer = 0;
  private orbitControls: OrbitControls;
  private hasPrevLeadPos = false;
  private lookYaw = 0; // Unbounded 360° horizontal look inside cockpit/passenger
  private lookPitch = 0; // Clamped -60° to +70° (-1.047 to +1.222 rad)
  private targetLookYaw = 0;
  private targetLookPitch = 0;
  private zoomFovOffset = 0; // Subtle scroll-wheel zoom inside interior views
  private isDragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private pointerDownX = 0;
  private pointerDownY = 0;
  private cockpitScreenRaycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();

  private callbacks: EngineCallbacks;
  private frameId = 0;
  private lastTime = 0;
  private elapsed = 0;
  private disposed = false;

  constructor(
    container: HTMLElement,
    initial: {
      lineId: LineId;
      toggles: FeatureToggles;
      livery: TrainLivery;
      weather: WeatherMode;
      callbacks: EngineCallbacks;
    }
  ) {
    this.container = container;
    this.lineId = initial.lineId;
    this.toggles = initial.toggles;
    this.livery = initial.livery;
    this.weather = initial.weather;
    this.callbacks = initial.callbacks;

    this.isSoftwareGl = detectSoftwareGl();
    this.isMobileDevice =
      /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (typeof window.matchMedia === 'function' &&
        window.matchMedia('(pointer: coarse)').matches);
    this.autoDpr = this.isMobileDevice
      ? Math.min(window.devicePixelRatio || 1, 1.1)
      : Math.min(window.devicePixelRatio || 1, 1.25);
    this.activeQuality = this.resolveInitialQuality(this.toggles.graphicsQuality);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && this.activeQuality !== 'low',
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.88;
    this.lastPixelRatio = this.getTargetPixelRatio();
    this.renderer.setPixelRatio(this.lastPixelRatio);
    this.renderer.shadowMap.enabled =
      !this.isSoftwareGl && this.toggles.dynamicShadows && this.activeQuality !== 'low';
    this.renderer.shadowMap.type = THREE.VSMShadowMap;
    this.renderer.setSize(container.clientWidth || 1280, container.clientHeight || 720);
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    const wp = WEATHER_PRESETS[this.weather];
    this.skyBackground = createSkyBackgroundTexture(this.weather);
    this.scene.background = this.skyBackground;
    this.fog = new THREE.FogExp2(wp.fogHex, wp.fogDensity);
    this.scene.fog = this.fog;

    // Generate outdoor Chattogram PMREM reflection map ONCE at startup & free temp scene assets
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.pmrem.compileEquirectangularShader();
    const skyEnvScene = buildSkyEnvironmentScene();
    this.envTex = this.pmrem.fromScene(skyEnvScene, 0.02).texture;
    this.scene.environment = this.envTex;
    if (typeof skyEnvScene.userData.disposeTemp === 'function') {
      skyEnvScene.userData.disposeTemp();
    }

    this.camera = new THREE.PerspectiveCamera(
      58,
      Math.max(1, container.clientWidth || window.innerWidth) /
        Math.max(1, container.clientHeight || window.innerHeight),
      0.1,
      1150
    );
    this.scene.add(this.camera);

    // Lightweight HDR post-processing pipeline (auto-disabled on software WebGL)
    if (!this.isSoftwareGl) {
      const initW = Math.max(1, container.clientWidth || window.innerWidth);
      const initH = Math.max(1, container.clientHeight || window.innerHeight);
      const bloomScale = this.isMobileDevice ? 0.35 : 0.5;
      this.composerTarget = new THREE.WebGLRenderTarget(initW, initH, {
        type: THREE.HalfFloatType,
        samples: 0,
      });
      this.composer = new EffectComposer(this.renderer, this.composerTarget);
      this.composer.setPixelRatio(this.lastPixelRatio);
      this.composer.setSize(initW, initH);

      const renderPass = new RenderPass(this.scene, this.camera);
      this.composer.addPass(renderPass);

      const bw = Math.max(1, Math.floor(initW * bloomScale));
      const bh = Math.max(1, Math.floor(initH * bloomScale));
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(bw, bh),
        wp.bloom.strength,
        wp.bloom.radius,
        wp.bloom.threshold
      );
      this.composer.addPass(this.bloomPass);
      this.bloomPass.setSize(bw, bh);

      // OutputPass applies renderer.toneMapping (ACESFilmicToneMapping), toneMappingExposure & sRGB conversion
      this.outputPass = new OutputPass();
      this.composer.addPass(this.outputPass);
    }

    // Smooth 360° OrbitControls for exterior Chase & Orbit modes
    this.orbitControls = new OrbitControls(this.camera, this.renderer.domElement);
    this.orbitControls.enableDamping = true;
    this.orbitControls.dampingFactor = 0.08;
    this.orbitControls.enablePan = false;
    this.orbitControls.minDistance = 7;
    this.orbitControls.maxDistance = 68;
    this.orbitControls.maxPolarAngle = Math.PI * 0.49;
    this.orbitControls.enabled = false;

    // Peripheral windshield motion streaks (attached to camera, fade in above 45 km/h)
    const streakCount = 72;
    const streakPos = new Float32Array(streakCount * 6);
    for (let i = 0; i < streakCount; i++) {
      const angle = (i / streakCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.2;
      const radius = 0.85 + Math.random() * 0.95;
      const sx = Math.cos(angle) * radius * 1.45;
      const sy = Math.sin(angle) * radius * 0.85;
      const sz = -0.8 - Math.random() * 14;
      streakPos[i * 6] = sx;
      streakPos[i * 6 + 1] = sy;
      streakPos[i * 6 + 2] = sz;
      streakPos[i * 6 + 3] = sx;
      streakPos[i * 6 + 4] = sy;
      streakPos[i * 6 + 5] = sz - (0.65 + Math.random() * 1.2);
    }
    this.speedLineGeo = new THREE.BufferGeometry();
    this.speedLineGeo.setAttribute('position', new THREE.BufferAttribute(streakPos, 3));
    this.speedLineMat = new THREE.LineBasicMaterial({
      color: 0xeaf8fb,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.speedLines = new THREE.LineSegments(this.speedLineGeo, this.speedLineMat);
    this.speedLines.frustumCulled = false;
    this.camera.add(this.speedLines);

    const dropCount = 48;
    const dropPositions = new Float32Array(dropCount * 3);
    for (let index = 0; index < dropCount; index += 1) {
      dropPositions[index * 3] = (Math.random() - 0.5) * 2.5;
      dropPositions[index * 3 + 1] = (Math.random() - 0.5) * 1.5;
      dropPositions[index * 3 + 2] = -1.25;
    }
    this.windshieldDropGeo = new THREE.BufferGeometry();
    this.windshieldDropGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(dropPositions, 3)
    );
    this.windshieldDropMat = new THREE.PointsMaterial({
      color: 0xc8e7f3,
      size: 3,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.windshieldDrops = new THREE.Points(
      this.windshieldDropGeo,
      this.windshieldDropMat
    );
    this.windshieldDrops.frustumCulled = false;
    this.windshieldDrops.visible = false;
    this.camera.add(this.windshieldDrops);

    // Warm sun key light + cool sky/green ground HemisphereLight fill + subtle AmbientLight
    this.ambientLight = new THREE.AmbientLight(0xdcebf5, 0.24);
    this.scene.add(this.ambientLight);

    this.sunLight = new THREE.DirectionalLight(wp.sunHex, wp.sunInt);
    this.sunLight.position.set(120, 75, 90);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.radius = 4;
    this.sunLight.shadow.blurSamples = 4;
    this.sunLight.shadow.camera.near = 20;
    this.sunLight.shadow.camera.far = 380;
    this.sunLight.shadow.camera.left = -52;
    this.sunLight.shadow.camera.right = 52;
    this.sunLight.shadow.camera.top = 52;
    this.sunLight.shadow.camera.bottom = -52;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.hemiLight = new THREE.HemisphereLight(wp.hemiSky, wp.hemiGround, wp.hemiInt);
    this.scene.add(this.hemiLight);

    this.physics = createInitialPhysicsState(0);
    this.doors = createInitialDoorState();

    this.loadLine(this.lineId);
    this.applyWeather(this.weather);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.lastTime = performance.now();
    this.tick();
  }

  public loadLine(lineId: LineId): void {
    this.lineId = lineId;
    if (this.world) {
      this.scene.remove(this.world.root);
      this.world.dispose();
    }
    if (this.rig) {
      for (const c of this.rig.cars) this.scene.remove(c);
      for (const b of this.rig.bellows) this.scene.remove(b);
      this.rig.dispose();
    }
    this.disposeAiTrains();

    const line = LINES[lineId];
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.world = buildChattogramWorld(line, maxAniso);
    this.scene.add(this.world.root);
    this.world.setStopMarkersVisible(this.toggles.stoppingZoneMarker);
    this.world.setNightMode(WEATHER_PRESETS[this.weather].isNight);
    this.world.setWetness(WEATHER_PRESETS[this.weather].isRain);
    this.world.setCloudiness(
      this.weather === 'cloudy' ||
      this.weather === 'morning-fog' ||
      this.weather === 'rain'
    );

    this.rig = buildMonorailRig(this.livery, {
      lineCode: line.code,
      destination: line.destination,
      lineHex: line.colorHex,
      stations: line.stations,
    });
    for (const c of this.rig.cars) this.scene.add(c);
    for (const b of this.rig.bellows) this.scene.add(b);
    this.rig.setHeadlights(this.headlightsOn);

    // Spawn 3 autonomous opposing AI monorail trains on the parallel inbound track
    this.aiStationPsdTargets = new Array(this.world.stations.length).fill(0);
    const totalLen = this.world.totalLengthM;
    const inboundLivery: TrainLivery = this.livery;
    const aiInitialSpecs: {
      distanceM: number;
      speedMps: number;
      targetStationIdx: number;
      dwellTimer: number | null;
      doorState: 'closed' | 'opening' | 'open' | 'closing';
      doorProgress: number;
      stoppedAtStationIdx: number;
    }[] = [
      // Train 0 docked inside Station 0 (Bahaddarhat) on Platform 2 side with doors open so dual-track station looks alive right away
      {
        distanceM: this.aiStopDistForStation(0),
        speedMps: 0,
        targetStationIdx: 0,
        dwellTimer: 10.5,
        doorState: 'open',
        doorProgress: 1,
        stoppedAtStationIdx: 0,
      },
      // Train 1 cruising inbound toward Bahaddarhat / Chawkbazar (visible passing Captain shortly after departure!)
      {
        distanceM: Math.min(totalLen - 80, Math.max(180, totalLen * 0.24)),
        speedMps: 14.5,
        targetStationIdx: this.findNextInboundStationIdx(Math.min(totalLen - 80, Math.max(180, totalLen * 0.24))),
        dwellTimer: null,
        doorState: 'closed',
        doorProgress: 0,
        stoppedAtStationIdx: -1,
      },
      // Train 2 cruising inbound along the middle-upper corridor
      {
        distanceM: Math.min(totalLen - 80, Math.max(360, totalLen * 0.62)),
        speedMps: 14.5,
        targetStationIdx: this.findNextInboundStationIdx(Math.min(totalLen - 80, Math.max(360, totalLen * 0.62))),
        dwellTimer: null,
        doorState: 'closed',
        doorProgress: 0,
        stoppedAtStationIdx: -1,
      },
    ];

    for (const spec of aiInitialSpecs) {
      const aiRig = buildMonorailRig(
        inboundLivery,
        {
          lineCode: line.code,
          destination: line.stations[0]?.name ?? 'Terminus',
          lineHex: line.colorHex,
          stations: line.stations,
        },
        { isAi: true }
      );
      aiRig.cockpitGroup.visible = false;
      for (const car of aiRig.cars) {
        this.scene.add(car);
      }
      for (const b of aiRig.bellows) this.scene.add(b);
      aiRig.setHeadlights(true);
      aiRig.setDoorOpen(spec.doorProgress);
      this.positionRigOnTrack(aiRig, spec.distanceM, -TRACK_OFFSET, true);
      if (spec.stoppedAtStationIdx >= 0) {
        this.world.setInboundDoorProgressForStation(spec.stoppedAtStationIdx, spec.doorProgress);
      }
      this.aiTrains.push({
        rig: aiRig,
        ...spec,
      });
    }

    this.applyGraphicsProfile();

    // Populate properly seated bench passengers & center-aisle standing passengers inside Car 1
    this.ambientCabinPassengers = [];
    const seatAttire = [0x1f6b7a, 0xc84b4b, 0x2c6e49, 0xd49a3a, 0x5c4b8a, 0x2a6f97];
    const seatedSpots: { x: number; y: number; z: number; yaw: number }[] = [
      { x: -SEAT_CENTER_X, y: SEAT_TOP_Y, z: -1.72, yaw: Math.PI / 2 },
      { x: -SEAT_CENTER_X, y: SEAT_TOP_Y, z: 0.0, yaw: Math.PI / 2 },
      { x: -SEAT_CENTER_X, y: SEAT_TOP_Y, z: 1.72, yaw: Math.PI / 2 },
      { x: SEAT_CENTER_X, y: SEAT_TOP_Y, z: -1.72, yaw: -Math.PI / 2 },
      { x: SEAT_CENTER_X, y: SEAT_TOP_Y, z: 1.72, yaw: -Math.PI / 2 },
    ];
    seatedSpots.forEach((sp, idx) => {
      const fig = createCommuterFigure(
        seatAttire[idx % seatAttire.length],
        idx % 2 === 0 ? 0x25303b : 0x3b352d,
        0xc68e67,
        true
      );
      fig.root.position.set(sp.x, sp.y, sp.z);
      fig.root.rotation.y = sp.yaw;
      this.rig!.cars[1].add(fig.root);
      this.ambientCabinPassengers.push(fig);
    });

    const maxAisleX = AISLE_HALF_WIDTH - 0.36; // strictly inside clear center aisle floor
    const standingSpots: { x: number; z: number; yaw: number }[] = [
      { x: -maxAisleX, z: 5.05, yaw: Math.PI * 0.85 },
      { x: maxAisleX, z: -5.05, yaw: Math.PI * 0.15 },
    ];
    standingSpots.forEach((sp, idx) => {
      const fig = createCommuterFigure(
        seatAttire[(idx + 3) % seatAttire.length],
        idx % 2 === 0 ? 0x2c3640 : 0x332d25,
        0xc68e67,
        false
      );
      fig.root.position.set(sp.x, FLOOR_TOP_Y, sp.z);
      fig.root.rotation.y = sp.yaw;
      this.rig!.cars[1].add(fig.root);
      this.ambientCabinPassengers.push(fig);
    });

    this.resetTripState();
  }

  private aiStopDistForStation(stationIdx: number): number {
    if (!this.world) return 20;
    const st = this.world.stations[stationIdx];
    if (!st) return 20;
    return Math.max(12, st.distanceM - 3 * CAR_SPACING);
  }

  private findNextInboundStationIdx(currentDistM: number): number {
    if (!this.world) return 0;
    for (let i = this.world.stations.length - 1; i >= 0; i--) {
      if (this.aiStopDistForStation(i) < currentDistM - 6) {
        return i;
      }
    }
    return this.world.stations.length - 1;
  }

  private disposeAiTrains(): void {
    for (const ai of this.aiTrains) {
      for (const c of ai.rig.cars) this.scene.remove(c);
      for (const b of ai.rig.bellows) this.scene.remove(b);
      ai.rig.dispose();
    }
    this.aiTrains = [];
  }

  public resetTripState(): void {
    if (!this.world) return;
    const startStation = this.world.stations[0];
    this.physics = createInitialPhysicsState(startStation.distanceM);
    this.physics.brake = 1.0;
    this.brakeHoldLatched = true;
    this.tapPulseSec = 0;
    this.closeDoorsWarningTimer = 0;
    this.reverseHeld = false;
    this.prevForwardActive = false;
    this.prevReverseActive = false;
    this.doors = createInitialDoorState();
    this.currentStationIdx = 0;
    this.nextStationIdx = 1;
    this.stopsCompleted = 0;
    this.scoredStationIndices.clear();
    this.tripElapsedSec = 0;
    this.legStartSec = 0;
    this.legViolationsBase = 0;
    this.legComfortBase = 0;
    this.trainingStep = 0;
    this.finalReport = null;
    this.passengerBoarded = this.mode !== 'passenger';
    this.passengerArrived = false;
    this.passengerCount = 18;
    this.exitedCount = 0;
    this.boardedCount = 0;
    this.boardingStatus = 'idle';
    this.lastBoardingStationIdx = -1;
    this.passengerStopTimer = null;
    this.lastCountdownSecEmitted = null;
    this.approachAnnouncedStations.clear();
    this.passengerStopCompletedStations.clear();
    this.pendingStationAdvance = false;
    this.passengerStage = 'booking';
    this.passengerScenario = null;
    this.passengerActiveTicket = null;
    this.passengerTravelDir = 1;
    this.passengerArrivalTimer = null;
    this.passengerBoardCountdown = null;
    this.platformFocusStationIdx = 0;
    this.captainDoorExtActive = false;
    this.clearBoardingAgents();
    this.hasPrevLeadPos = false;
    this.resetView();
    this.announcementText = `Departing ${startStation.def.name}. Next stop: ${this.world.stations[1].def.name}.`;
    this.announcementBangla = `${startStation.def.bangla} থেকে যাত্রা শুরু · পরবর্তী স্টেশন ${this.world.stations[1].def.bangla}`;

    this.positionTrainOnSpline(this.toTrackDist(this.physics.distanceM));
    this.updateCameraVisibility();
    this.syncOrbitControlsMode();
    this.updateCamera(0.016);
    this.emitHud(true);
  }

  private toSimDist(trackDist: number): number {
    if (!this.world) return trackDist;
    return this.passengerTravelDir === 1
      ? trackDist
      : this.world.totalLengthM - trackDist;
  }

  private toTrackDist(simDist: number): number {
    if (!this.world) return simDist;
    return this.passengerTravelDir === 1
      ? simDist
      : this.world.totalLengthM - simDist;
  }

  public startPassengerBooking(initialFromIdx = 0): void {
    if (!this.world) return;
    const clampedIdx = Math.min(Math.max(0, initialFromIdx), this.world.stations.length - 1);
    const st = this.world.stations[clampedIdx];
    this.mode = 'passenger';
    this.cameraMode = 'passenger';
    this.passengerStage = 'booking';
    this.passengerScenario = null;
    this.passengerActiveTicket = null;
    this.passengerBoarded = false;
    this.passengerArrived = false;
    this.passengerArrivalTimer = null;
    this.passengerBoardCountdown = null;
    this.passengerStopTimer = null;
    this.pendingStationAdvance = false;
    this.passengerStopCompletedStations.clear();
    this.approachAnnouncedStations.clear();
    this.lastCountdownSecEmitted = null;
    this.finalReport = null;
    this.passengerTravelDir = 1;
    this.currentStationIdx = clampedIdx;
    this.nextStationIdx = Math.min(this.world.stations.length - 1, clampedIdx + 1);
    this.platformFocusStationIdx = clampedIdx;
    this.physics = createInitialPhysicsState(st.distanceM);
    this.physics.brake = 1;
    this.doors = createInitialDoorState();
    this.rig?.setDoorOpen(0);
    for (let i = 0; i < this.world.stations.length; i++) {
      this.world.setDoorProgressForStation(i, 0);
    }
    this.clearBoardingAgents();
    this.announcementText = '';
    this.announcementBangla = '';
    this.positionTrainOnSpline(st.distanceM);
    this.updateCameraVisibility();
    this.syncOrbitControlsMode();
    this.updateCamera(0.016);
    this.emitHud(true);
  }

  public confirmPassengerTicket(ticket: PassengerTicket): void {
    if (!this.world) return;
    this.passengerActiveTicket = ticket;
    this.passengerTappedIn = true;
    this.passengerTravelDir = ticket.toIdx >= ticket.fromIdx ? 1 : -1;
    this.currentStationIdx = ticket.fromIdx;
    this.nextStationIdx = ticket.fromIdx + this.passengerTravelDir;
    this.platformFocusStationIdx = ticket.fromIdx;
    this.passengerStage = 'confirmed';
    this.passengerBoarded = false;
    this.passengerArrived = false;
    this.finalReport = null;
    this.audio.playSmartCardBeep();
    this.emitHud(true);
  }

  public enterPassengerPlatform(forceScenario?: 'waiting' | 'approaching'): void {
    if (!this.world || !this.passengerActiveTicket) return;
    const ticket = this.passengerActiveTicket;
    const fromSt = this.world.stations[ticket.fromIdx];
    const dir = ticket.toIdx >= ticket.fromIdx ? 1 : -1;
    this.passengerTravelDir = dir;
    this.currentStationIdx = ticket.fromIdx;
    this.nextStationIdx = ticket.fromIdx;
    this.platformFocusStationIdx = ticket.fromIdx;
    this.passengerBoarded = false;
    this.passengerArrived = false;
    this.passengerBoardCountdown = null;
    this.passengerStopTimer = null;
    this.pendingStationAdvance = false;
    this.passengerStopCompletedStations.clear();
    this.approachAnnouncedStations.clear();
    this.lastBoardingStationIdx = -1;
    this.clearBoardingAgents();

    const scenario: 'waiting' | 'approaching' =
      forceScenario ?? (Math.random() < 0.5 ? 'waiting' : 'approaching');
    this.passengerScenario = scenario;

    const targetSim = this.toSimDist(fromSt.distanceM);

    if (scenario === 'waiting') {
      // Scenario A: Train is already stopped at the platform with doors & PSDs open!
      this.physics = createInitialPhysicsState(targetSim);
      this.physics.brake = 1;
      this.physics.throttle = 0;
      this.doors = { state: 'open', progress: 1, lastActionWarning: false };
      this.rig?.setDoorOpen(1);
      for (let i = 0; i < this.world.stations.length; i++) {
        this.world.setDoorProgressForStation(i, i === ticket.fromIdx ? 1 : 0);
      }
      this.passengerArrivalTimer = null;
      this.passengerStage = 'platform_ready';
      this.announcementText = `Train at ${fromSt.def.name} Platform · Ready to board for ${ticket.toName}.`;
      this.announcementBangla = `${fromSt.def.bangla} প্ল্যাটফর্মে ট্রেন প্রস্তুত · গন্তব্য: ${ticket.toBangla}`;
      this.positionTrainOnSpline(fromSt.distanceM);
      this.startBoardingSequence(ticket.fromIdx);
    } else {
      // Scenario B: Platform starts clear — train approaches smoothly from upstream over ~8s
      const startTrackDist =
        dir === 1
          ? Math.max(8, fromSt.distanceM - 135)
          : Math.min(this.world.totalLengthM - 8, fromSt.distanceM + 135);
      const startSim = this.toSimDist(startTrackDist);
      this.physics = createInitialPhysicsState(startSim);
      this.physics.speedMps = 13.5; // Glide smoothly into station view immediately
      this.physics.throttle = 0;
      this.physics.brake = 0;
      this.doors = createInitialDoorState();
      this.rig?.setDoorOpen(0);
      for (let i = 0; i < this.world.stations.length; i++) {
        this.world.setDoorProgressForStation(i, 0);
      }
      this.passengerArrivalTimer = 8.0;
      this.passengerStage = 'platform_waiting';
      this.announcementText = `Next train arriving at ${fromSt.def.name} Platform shortly.`;
      this.announcementBangla = `পরবর্তী ট্রেন শীঘ্রই ${fromSt.def.bangla} প্ল্যাটফর্মে আসছে।`;
      this.audio.playStationChime();
      this.positionTrainOnSpline(startTrackDist);
    }

    this.snapNextPlatformCam = true;
    this.updateCameraVisibility();
    this.syncOrbitControlsMode();
    this.updateCamera(0.016);
    this.emitHud(true);
  }

  public exitPassengerTrain(): void {
    if (!this.world || !this.passengerActiveTicket) return;
    const toIdx = this.passengerActiveTicket.toIdx;
    this.platformFocusStationIdx = toIdx;
    this.passengerBoarded = false;
    this.passengerStage = 'trip_complete';
    this.passengerBoardCountdown = null;
    this.passengerStopTimer = null;
    this.lastCountdownSecEmitted = null;
    this.lookYaw = 0;
    this.lookPitch = 0;
    this.targetLookYaw = 0;
    this.targetLookPitch = 0;
    this.cameraMode = 'passenger';
    this.snapNextPlatformCam = true;
    this.updateCameraVisibility();
    this.updateCamera(0.016);
    this.emitHud(true);
  }

  private clearBoardingAgents(): void {
    if (!this.rig) return;
    for (const a of this.boardingAgents) {
      this.rig.cars[a.carIdx].remove(a.figure.root);
    }
    this.boardingAgents = [];
  }

  private startBoardingSequence(stationIdx: number): void {
    if (!this.rig || this.lastBoardingStationIdx === stationIdx) return;
    this.lastBoardingStationIdx = stationIdx;
    this.clearBoardingAgents();
    this.exitedCount = 0;
    this.boardedCount = 0;
    this.boardingStatus = 'alighting';

    const attire = [0x2f7d99, 0xd94848, 0x3b7a57, 0xe29d38, 0x7352a0, 0xf2f4f5, 0x1d4e89];
    const pants = [0x222c35, 0x373f47, 0x3a3228, 0x1f2d3a];

    // Alighting passengers walking OUT of Car 1 & Car 0 through the real physical gap onto the platform
    const exitSpecs: { carIdx: 0 | 1; doorZ: number; startX: number; endX: number; endZ: number; delay: number }[] = [
      { carIdx: 1, doorZ: DOOR_OFFSETS_Z[0], startX: -0.35, endX: 4.1, endZ: DOOR_OFFSETS_Z[0] - 0.8, delay: 0.15 },
      { carIdx: 1, doorZ: DOOR_OFFSETS_Z[1], startX: 0.25, endX: 4.4, endZ: DOOR_OFFSETS_Z[1] + 0.7, delay: 0.45 },
      { carIdx: 0, doorZ: DOOR_OFFSETS_Z[1], startX: -0.2, endX: 4.2, endZ: DOOR_OFFSETS_Z[1] + 0.5, delay: 0.3 },
    ];
    exitSpecs.forEach((sp, i) => {
      const fig = createCommuterFigure(attire[i % attire.length], pants[i % pants.length]);
      const startPt = new THREE.Vector3(sp.startX, FLOOR_TOP_Y, sp.doorZ + (i % 2 === 0 ? 0.35 : -0.35));
      fig.root.position.copy(startPt);
      fig.root.rotation.y = Math.PI / 2;
      this.rig!.cars[sp.carIdx].add(fig.root);
      this.boardingAgents.push({
        figure: fig,
        carIdx: sp.carIdx,
        direction: 'exit',
        waypoints: [
          startPt,
          new THREE.Vector3(1.15, FLOOR_TOP_Y, sp.doorZ),
          new THREE.Vector3(1.95, 0.74, sp.doorZ),
          new THREE.Vector3(sp.endX, 0.72, sp.endZ),
        ],
        segmentIdx: 0,
        segmentT: 0,
        speed: 1.45 + (i % 2) * 0.22,
        walkPhase: i * 1.4,
        delay: sp.delay,
        counted: false,
        done: false,
        targetYawWhenIdle: Math.PI * 0.8,
      });
    });

    // Boarding passengers walking FROM the platform THROUGH the open PSD & train doorway into the clear center aisle
    const boardSpecs: { carIdx: 0 | 1; doorZ: number; startX: number; endX: number; endZ: number; delay: number }[] = [
      { carIdx: 1, doorZ: DOOR_OFFSETS_Z[0], startX: 4.3, endX: -0.42, endZ: DOOR_OFFSETS_Z[0] + 1.05, delay: 1.0 },
      { carIdx: 1, doorZ: DOOR_OFFSETS_Z[1], startX: 4.6, endX: 0.15, endZ: DOOR_OFFSETS_Z[1] - 1.15, delay: 1.35 },
      { carIdx: 1, doorZ: DOOR_OFFSETS_Z[0], startX: 5.1, endX: 0.42, endZ: DOOR_OFFSETS_Z[0] + 0.85, delay: 1.95 },
      { carIdx: 0, doorZ: DOOR_OFFSETS_Z[1], startX: 4.5, endX: -0.3, endZ: DOOR_OFFSETS_Z[1] - 0.95, delay: 1.2 },
      { carIdx: 0, doorZ: DOOR_OFFSETS_Z[0], startX: 4.8, endX: 0.1, endZ: DOOR_OFFSETS_Z[0] + 0.85, delay: 1.55 },
    ];
    boardSpecs.forEach((sp, i) => {
      const fig = createCommuterFigure(attire[(i + 3) % attire.length], pants[(i + 1) % pants.length]);
      const startPt = new THREE.Vector3(sp.startX, 0.72, sp.doorZ + (i % 2 === 0 ? 0.25 : -0.25));
      fig.root.position.copy(startPt);
      fig.root.rotation.y = -Math.PI / 2;
      this.rig!.cars[sp.carIdx].add(fig.root);
      this.boardingAgents.push({
        figure: fig,
        carIdx: sp.carIdx,
        direction: 'board',
        waypoints: [
          startPt,
          new THREE.Vector3(2.0, 0.74, sp.doorZ),
          new THREE.Vector3(1.15, FLOOR_TOP_Y, sp.doorZ),
          new THREE.Vector3(sp.endX, FLOOR_TOP_Y, sp.endZ),
        ],
        segmentIdx: 0,
        segmentT: 0,
        speed: 1.38 + (i % 3) * 0.16,
        walkPhase: i * 1.9,
        delay: sp.delay,
        counted: false,
        done: false,
        targetYawWhenIdle: sp.endX < 0 ? Math.PI / 2 : -Math.PI / 2,
      });
    });
  }

  private updateBoardingAgents(dt: number): void {
    if (this.boardingAgents.length === 0) return;
    let activeExiting = 0;
    let activeBoarding = 0;
    let countChanged = false;

    for (const a of this.boardingAgents) {
      if (a.done) continue;
      if (a.delay > 0) {
        a.delay -= dt;
        if (a.direction === 'exit') activeExiting++;
        else activeBoarding++;
        continue;
      }

      const p0 = a.waypoints[a.segmentIdx];
      const p1 = a.waypoints[a.segmentIdx + 1];
      if (!p0 || !p1) {
        a.done = true;
        // Relax limbs when settled
        a.figure.leftArm.rotation.x = 0;
        a.figure.rightArm.rotation.x = 0;
        a.figure.leftLeg.rotation.x = 0;
        a.figure.rightLeg.rotation.x = 0;
        a.figure.body.position.y = 0;
        a.figure.root.rotation.y = a.targetYawWhenIdle;
        continue;
      }

      const segLen = Math.max(0.05, p0.distanceTo(p1));
      a.segmentT += (a.speed * dt) / segLen;
      if (a.segmentT >= 1) {
        a.segmentIdx++;
        a.segmentT = 0;
        if (a.segmentIdx >= a.waypoints.length - 1) {
          a.figure.root.position.copy(p1);
          a.done = true;
          a.figure.leftArm.rotation.x = 0;
          a.figure.rightArm.rotation.x = 0;
          a.figure.leftLeg.rotation.x = 0;
          a.figure.rightLeg.rotation.x = 0;
          a.figure.body.position.y = 0;
          a.figure.root.rotation.y = a.targetYawWhenIdle;
          continue;
        }
      }

      const c0 = a.waypoints[a.segmentIdx];
      const c1 = a.waypoints[a.segmentIdx + 1];
      a.figure.root.position.lerpVectors(c0, c1, a.segmentT);

      // Face walking direction
      const dx = c1.x - c0.x;
      const dz = c1.z - c0.z;
      a.figure.root.rotation.y = Math.atan2(dx, dz);

      // Smooth stride bob, leg swing & opposite arm swing
      a.walkPhase += dt * 7.8;
      const swing = Math.sin(a.walkPhase) * 0.42;
      a.figure.leftLeg.rotation.x = swing;
      a.figure.rightLeg.rotation.x = -swing;
      a.figure.leftArm.rotation.x = -swing * 0.72;
      a.figure.rightArm.rotation.x = swing * 0.72;
      a.figure.body.position.y = Math.abs(Math.sin(a.walkPhase)) * 0.045;

      // Update live passenger count + Exited/Boarded counters as agent crosses doorway threshold (x = 1.65)
      if (!a.counted) {
        if (a.direction === 'exit' && a.figure.root.position.x >= 1.65) {
          a.counted = true;
          this.exitedCount += 1;
          this.passengerCount = Math.max(0, this.passengerCount - 1);
          countChanged = true;
        } else if (a.direction === 'board' && a.figure.root.position.x <= 1.65) {
          a.counted = true;
          this.boardedCount += 1;
          this.passengerCount += 1;
          countChanged = true;
        }
      }

      if (a.direction === 'exit') activeExiting++;
      else activeBoarding++;
    }

    const nextStatus =
      activeExiting > 0 ? 'alighting' : activeBoarding > 0 ? 'boarding' : 'complete';
    if (nextStatus !== this.boardingStatus || countChanged) {
      this.boardingStatus = nextStatus;
      this.emitHud(true);
    }
  }

  public resetView(): void {
    this.lookYaw = 0;
    this.lookPitch = 0;
    this.targetLookYaw = 0;
    this.targetLookPitch = 0;
    this.zoomFovOffset = 0;
    if (this.rig && (this.cameraMode === 'chase' || this.cameraMode === 'orbit')) {
      this.placeExteriorCameraInstant();
    }
  }

  private placeExteriorCameraInstant(): void {
    if (!this.rig) return;
    const lead = this.rig.cars[0];
    _camForward.set(0, 0, -1).applyQuaternion(lead.quaternion).normalize();
    _camRight.crossVectors(_camForward, _worldUp).normalize();
    if (this.cameraMode === 'chase') {
      _desiredCamPos
        .copy(lead.position)
        .addScaledVector(_camForward, -16)
        .addScaledVector(_worldUp, 5.4)
        .addScaledVector(_camRight, 11.5);
    } else {
      // Hero front 3/4 exterior angle right down the viaduct showcasing gleaming curved nose & arch
      _desiredCamPos
        .copy(lead.position)
        .addScaledVector(_camForward, 14.5)
        .addScaledVector(_worldUp, 3.25)
        .addScaledVector(_camRight, 4.8);
    }
    this.camera.position.copy(_desiredCamPos);
    this.orbitControls.target
      .copy(lead.position)
      .addScaledVector(_camForward, 3.8)
      .addScaledVector(_worldUp, 2.05);
    this.orbitControls.update();
    _prevLeadPos.copy(lead.position);
    this.hasPrevLeadPos = true;
  }

  private syncOrbitControlsMode(): void {
    const extActive =
      this.phase === 'playing' &&
      (this.cameraMode === 'chase' || this.cameraMode === 'orbit');
    this.orbitControls.enabled = extActive;
    if (extActive) {
      this.placeExteriorCameraInstant();
    }
  }

  public setPhase(phase: AppPhase, userGesture = true): void {
    this.phase = phase;
    if (phase === 'playing') {
      if (userGesture) {
        this.audio.unlock();
      }
      this.keys.clear();
      this.throttleHeld = false;
      this.brakeHeld = false;
      this.reverseHeld = false;
      this.prevForwardActive = false;
      this.prevReverseActive = false;
    }
    this.updateCameraVisibility();
    this.syncOrbitControlsMode();
    this.updateCamera(0.016);
    this.emitHud(true);
  }

  public setMode(mode: GameMode): void {
    this.mode = mode;
    this.cameraMode = mode === 'passenger' ? 'passenger' : 'cockpit';
    this.passengerBoarded = mode !== 'passenger';
    this.passengerArrived = false;
    this.resetTripState();
    if (mode === 'passenger') {
      this.startPassengerBooking(0);
    }
  }

  public setCameraMode(cam: CameraMode): void {
    this.captainDoorExtActive = false;
    this.cameraMode = cam;
    this.lookYaw = 0;
    this.lookPitch = 0;
    this.targetLookYaw = 0;
    this.targetLookPitch = 0;
    this.zoomFovOffset = 0;
    this.updateCameraVisibility();
    this.syncOrbitControlsMode();
    this.updateCamera(0.016);
    this.emitHud(true);
  }

  public cycleCamera(): void {
    const order: CameraMode[] = ['cockpit', 'chase', 'passenger', 'orbit'];
    const idx = order.indexOf(this.cameraMode);
    this.setCameraMode(order[(idx + 1) % order.length]);
  }

  public setThrottle(val: number): void {
    this.physics.throttle = Math.min(Math.max(val, 0), 1);
    if (val > 0.05) {
      this.physics.emergencyBrake = false;
    }
  }

  public setBrake(val: number): void {
    this.physics.brake = Math.min(Math.max(val, 0), 1);
    if (val < 0.99) {
      this.physics.emergencyBrake = false;
    }
  }

  public setThrottleHeld(held: boolean): void {
    if (held && !this.throttleHeld && areDoorsBlockingMotion(this.doors)) {
      this.triggerCloseDoorsWarning();
    }
    this.throttleHeld = held;
    this.emitHud(true);
  }

  public setBrakeHeld(held: boolean): void {
    this.brakeHeld = held;
    if (held) {
      this.brakeHoldLatched = true;
      this.tapPulseSec = 0;
    }
    this.emitHud(true);
  }

  public setReverseHeld(held: boolean): void {
    if (held && !this.reverseHeld && areDoorsBlockingMotion(this.doors)) {
      this.triggerCloseDoorsWarning();
    }
    this.reverseHeld = held;
    this.emitHud(true);
  }

  private triggerCloseDoorsWarning(): void {
    this.closeDoorsWarningTimer = 2.8;
    this.audio.playErrorBuzz();
    this.emitHud(true);
  }

  public triggerEmergencyBrake(): void {
    this.physics.emergencyBrake = !this.physics.emergencyBrake;
    if (this.physics.emergencyBrake) {
      this.physics.throttle = 0;
      this.physics.brake = 1;
      this.brakeHoldLatched = true;
      this.tapPulseSec = 0;
      this.throttleHeld = false;
      this.brakeHeld = false;
      this.reverseHeld = false;
      this.audio.playHorn();
    }
    this.emitHud(true);
  }

  public toggleDoorsAction(): void {
    const prev = this.doors.state;
    this.doors = toggleDoors(
      this.doors,
      this.physics.speedMps,
      this.toggles.doorSyncSafetyLock
    );
    if (this.doors.lastActionWarning) {
      this.audio.playErrorBuzz();
      this.emitHud(true);
      return;
    }
    if (this.doors.state !== prev) {
      this.audio.playDoorChime(this.doors.state === 'opening');
      if (this.doors.state === 'opening') {
        if (this.mode !== 'passenger') {
          this.checkStationStopEvaluation();
        }
        // Trigger real passenger boarding & alighting whenever doors open near any station (including start station 0!)
        let nearIdx = -1;
        if (this.world) {
          for (let i = 0; i < this.world.stations.length; i++) {
            if (Math.abs(this.physics.distanceM - this.world.stations[i].distanceM) < 16) {
              nearIdx = i;
              break;
            }
          }
          if (nearIdx >= 0) {
            this.startBoardingSequence(nearIdx);
            // Bilingual arrival announcement in BOTH Captain and Passenger modes when doors open at station
            if (this.world && this.mode !== 'passenger') {
              const arrivedSt = this.world.stations[nearIdx];
              const upcomingSt = this.world.stations[Math.min(this.world.stations.length - 1, nearIdx + 1)];
              this.announcementText = `Now arriving at ${arrivedSt.def.name} Station`;
              this.announcementBangla = `এখন ${arrivedSt.def.bangla} স্টেশনে পৌঁছেছে`;
              if (upcomingSt && upcomingSt !== arrivedSt) {
                this.announcementText += ` · Next stop: ${upcomingSt.def.name}`;
                this.announcementBangla += ` · পরবর্তী স্টেশন: ${upcomingSt.def.bangla}`;
              }
              this.audio.announceStation(
                this.announcementText,
                this.announcementBangla,
                this.toggles.bilingualAnnouncements
              );
            }
            // Captain Mode auto exterior camera facing open train doorways & PSDs
            if (this.mode !== 'passenger' && !this.captainDoorExtActive) {
              this.captainPrevCamMode = this.cameraMode;
              this.captainDoorStationIdx = nearIdx;
              this.captainDoorExtActive = true;
              this.snapNextPlatformCam = true;
              this.orbitControls.enabled = false;
              this.updateCameraVisibility();
              this.updateCamera(0.016);
            }
          }
        }
      } else if (this.doors.state === 'closing') {
        this.boardingStatus = 'idle';
        this.lastBoardingStationIdx = -1;
        this.passengerStopTimer = null;
        this.lastCountdownSecEmitted = null;
        if (this.captainDoorExtActive) {
          this.captainDoorExtActive = false;
          this.cameraMode = this.captainPrevCamMode === 'cockpit' ? 'cockpit' : this.captainPrevCamMode;
          this.updateCameraVisibility();
          this.syncOrbitControlsMode();
          this.updateCamera(0.016);
        }
      }
    }
    this.emitHud(true);
  }

  public triggerHorn(): void {
    this.audio.playHorn();
  }

  public toggleHeadlights(): void {
    this.headlightsOn = !this.headlightsOn;
    this.rig?.setHeadlights(this.headlightsOn);
    this.emitHud(true);
  }

  public toggleWipers(): void {
    this.wipersOn = !this.wipersOn;
    this.emitHud(true);
  }

  public setMuted(mute: boolean): void {
    this.audio.setMuted(mute);
  }

  public setAnnouncementsMuted(mute: boolean): void {
    this.audio.setAnnouncementsMuted(mute);
  }

  public setLivery(livery: TrainLivery): void {
    this.livery = livery;
    this.rig?.applyLivery(livery);
  }

  public setUpgrades(upgrades: { accelMultiplier: number; brakeMultiplier: number }): void {
    this.upgrades = upgrades;
  }

  public setToggles(toggles: FeatureToggles): void {
    const gfxChanged = toggles.graphicsQuality !== this.toggles.graphicsQuality;
    this.toggles = toggles;
    this.world?.setStopMarkersVisible(toggles.stoppingZoneMarker);
    if (gfxChanged) {
      this.activeQuality = this.resolveInitialQuality(toggles.graphicsQuality);
      this.autoLowSec = 0;
      this.autoHighSec = 0;
      this.autoCooldownSec = 1.5;
    }
    this.applyGraphicsProfile();
    this.emitHud(true);
  }

  private resolveInitialQuality(q: GraphicsQuality): Exclude<GraphicsQuality, 'auto'> {
    if (q !== 'auto') return q;
    if (this.isSoftwareGl) return 'low';
    return this.isMobileDevice ? 'medium' : 'high';
  }

  private applyGraphicsProfile(): void {
    const q = this.activeQuality;
    const allowShadows =
      !this.isSoftwareGl &&
      this.toggles.dynamicShadows &&
      (q === 'high' || (q === 'medium' && !this.isMobileDevice));
    this.renderer.shadowMap.enabled = allowShadows;
    this.sunLight.castShadow = allowShadows;
    const nextShadowSize = q === 'high' ? 1024 : 512;
    if (this.sunLight.shadow.mapSize.x !== nextShadowSize) {
      this.sunLight.shadow.mapSize.set(nextShadowSize, nextShadowSize);
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
    }

    if (this.world) {
      if (q === 'low') {
        this.world.setGraphicsConfig({
          cloudCount: 18,
          commuterScale: 0.45,
          maxNpcDist: 85,
          maxPsdDist: 100,
          maxNpcsPerStation: 2,
          cityDensity: 0.2,
        });
      } else if (q === 'medium') {
        this.world.setGraphicsConfig({
          cloudCount: 30,
          commuterScale: 0.75,
          maxNpcDist: 130,
          maxPsdDist: 155,
          maxNpcsPerStation: 4,
          cityDensity: 0.52,
        });
      } else {
        this.world.setGraphicsConfig({
          cloudCount: 48,
          commuterScale: 1.0,
          maxNpcDist: 190,
          maxPsdDist: 210,
          maxNpcsPerStation: 6,
          cityDensity: 1,
        });
      }
    }

    this.syncBloomParams();
    this.resize();
  }

  public setPassengerTapped(tapped: boolean): void {
    this.passengerTappedIn = tapped;
    if (tapped) {
      this.audio.playSmartCardBeep();
    }
    this.emitHud(true);
  }

  public boardAsPassenger(): void {
    if (!this.world) return;
    this.passengerBoarded = true;
    this.passengerStage = 'boarding_countdown';
    this.passengerBoardCountdown = 3.0;
    this.lastCountdownSecEmitted = 3;
    this.cameraMode = 'passenger';
    this.lookYaw = 0;
    this.lookPitch = 0;
    this.targetLookYaw = 0;
    this.targetLookPitch = 0;
    this.updateCameraVisibility();
    this.syncOrbitControlsMode();
    this.audio.playDoorChime(true);

    const ticket = this.passengerActiveTicket;
    if (ticket) {
      this.currentStationIdx = ticket.fromIdx;
      this.nextStationIdx = ticket.fromIdx + this.passengerTravelDir;
      const fromSt = this.world.stations[ticket.fromIdx];
      const nextSt = this.world.stations[this.nextStationIdx];
      if (fromSt && nextSt) {
        this.announcementText = `Welcome aboard. Doors closing shortly. Next stop: ${nextSt.def.name}.`;
        this.announcementBangla = `স্বাগতম। দরজা শীঘ্রই বন্ধ হবে · পরবর্তী স্টেশন: ${nextSt.def.bangla}`;
        this.audio.announceStation(
          this.announcementText,
          this.announcementBangla,
          this.toggles.bilingualAnnouncements
        );
      }
    }
    this.updateCamera(0.016);
    this.emitHud(true);
  }

  public applyWeather(mode: WeatherMode): void {
    this.weather = mode;
    const p = WEATHER_PRESETS[mode];
    const oldBackground = this.skyBackground;
    this.skyBackground = createSkyBackgroundTexture(mode);
    this.scene.background = this.skyBackground;
    oldBackground.dispose();
    this.fog.color.setHex(p.fogHex);
    this.fog.density = p.fogDensity;
    this.sunLight.color.setHex(p.sunHex);
    this.sunLight.intensity = p.sunInt;
    this.hemiLight.color.setHex(p.hemiSky);
    this.hemiLight.groundColor.setHex(p.hemiGround);
    this.hemiLight.intensity = p.hemiInt;
    this.renderer.toneMappingExposure = p.exposure;
    this.world?.setNightMode(p.isNight);
    this.world?.setWetness(p.isRain);
    this.world?.setCloudiness(
      mode === 'cloudy' || mode === 'morning-fog' || mode === 'rain'
    );
    if (p.isNight) {
      this.headlightsOn = true;
      this.rig?.setHeadlights(true);
    }
    if (p.isRain) {
      this.wipersOn = true;
    }
    this.syncBloomParams();
    this.emitHud(true);
  }

  private getTargetPixelRatio(): number {
    if (this.isSoftwareGl) return 1;
    const devDpr = window.devicePixelRatio || 1;
    if (this.toggles.graphicsQuality === 'low') return 1;
    if (this.toggles.graphicsQuality === 'medium') return Math.min(devDpr, 1.25);
    if (this.toggles.graphicsQuality === 'high') {
      return Math.min(devDpr, this.isMobileDevice ? 1.25 : 1.5);
    }
    // Auto mode dynamically adjusts between 0.75 and cap based on smoothed FPS
    const cap = this.isMobileDevice ? 1.25 : 1.5;
    return Math.max(0.75, Math.min(devDpr, Math.min(cap, this.autoDpr)));
  }

  private syncBloomParams(): void {
    if (!this.bloomPass) return;
    const b = WEATHER_PRESETS[this.weather].bloom;
    const bloomAllowed =
      this.toggles.bloom &&
      !this.isSoftwareGl &&
      this.activeQuality !== 'low' &&
      !(this.activeQuality === 'medium' && this.weather === 'afternoon');
    this.bloomPass.strength = bloomAllowed ? b.strength : 0;
    this.bloomPass.radius = b.radius;
    this.bloomPass.threshold = b.threshold;
  }

  private shouldUseBloom(): boolean {
    return (
      !this.isSoftwareGl &&
      this.toggles.bloom &&
      this.activeQuality !== 'low' &&
      this.composer !== null &&
      this.bloomPass !== null &&
      this.bloomPass.strength > 0.001
    );
  }

  private updateCameraVisibility(): void {
    if (!this.rig) return;
    const showCockpit =
      this.phase === 'playing' &&
      this.cameraMode === 'cockpit' &&
      !this.captainDoorExtActive;
    this.rig.setCockpitView(showCockpit);
  }

  private checkStationStopEvaluation(): void {
    if (!this.world) return;
    const st = this.world.stations[this.nextStationIdx];
    if (!st) return;

    const align = evaluateStopAlignment(this.physics.distanceM, st.distanceM);
    if (!align.inStationZone || this.scoredStationIndices.has(this.nextStationIdx)) {
      return;
    }

    this.scoredStationIndices.add(this.nextStationIdx);
    this.stopsCompleted++;

    const legDistM =
      st.distanceM - (this.world.stations[this.nextStationIdx - 1]?.distanceM ?? 0);
    const targetSec = Math.max(25, Math.round(legDistM / 12.5));
    const elapsedLeg = this.tripElapsedSec - this.legStartSec;
    const report = computeStopReport({
      stationName: st.def.name,
      stationBangla: st.def.bangla,
      stopOffsetM: align.offsetM,
      elapsedSec: elapsedLeg,
      targetSec,
      speedViolationSec: this.physics.speedViolationSec - this.legViolationsBase,
      comfortPenalty: this.physics.comfortPenalty - this.legComfortBase,
      peakActive: this.toggles.peakHourMultiplier,
      badgeUnlocked:
        this.nextStationIdx === this.world.stations.length - 1
          ? st.def.id === 'airport'
            ? 'badge-airport'
            : st.def.id === 'firingi_l3'
              ? 'badge-firingi'
              : 'badge-tigerpass'
          : null,
    });

    this.legStartSec = this.tripElapsedSec;
    this.legViolationsBase = this.physics.speedViolationSec;
    this.legComfortBase = this.physics.comfortPenalty;
    this.currentStationIdx = this.nextStationIdx;

    const isFinal = this.nextStationIdx >= this.world.stations.length - 1;
    if (isFinal) {
      this.finalReport = report;
      this.passengerArrived = true;
      this.callbacks.onStopComplete(report, true);
    } else {
      this.nextStationIdx++;
      const upcoming = this.world.stations[this.nextStationIdx];
      this.announcementText = `This is ${st.def.name}. Next stop: ${upcoming.def.name}.`;
      this.announcementBangla = `এই স্টেশন ${st.def.bangla} · পরবর্তী স্টেশন ${upcoming.def.bangla}`;
      this.audio.announceStation(
        this.announcementText,
        this.announcementBangla,
        this.toggles.bilingualAnnouncements
      );
      this.callbacks.onStopComplete(report, false);
    }
  }

  private positionRigOnTrack(
    rig: MonorailRig,
    leadDistanceM: number,
    offsetRight: number,
    inbound: boolean
  ): void {
    if (!this.world) return;
    const { curve, totalLengthM } = this.world;
    const leadDistance = Math.max(4, Math.min(totalLengthM - 4, leadDistanceM));

    for (let i = 0; i < rig.cars.length; i++) {
      const worldOffset = (inbound ? 1 : -1) * i * rig.carSpacing;
      curve.getPointAtWorldOffset(leadDistance, worldOffset, _carPos);
      curve.getTangentAtWorldOffset(leadDistance, worldOffset, _carTan);
      _trackRight.crossVectors(_carTan, _worldUp).normalize();

      const car = rig.cars[i];
      car.position.copy(_carPos).addScaledVector(_trackRight, offsetRight);
      // Horizontal tangent ONLY — strictly upright monorail (pitch = 0, roll = 0 ALWAYS)
      const yaw = inbound
        ? Math.atan2(-_carTan.x, -_carTan.z) + Math.PI
        : Math.atan2(_carTan.x, _carTan.z) + Math.PI;
      car.rotation.set(0, yaw, 0);

      if (i > 0) {
        const prevCar = rig.cars[i - 1];
        _midPos.addVectors(prevCar.position, car.position).multiplyScalar(0.5);
        _midPos.y += 2.1;
        const b = rig.bellows[i - 1];
        b.position.copy(_midPos);
        b.rotation.set(0, yaw, 0);
      }
    }
  }

  private positionTrainOnSpline(leadDistanceM: number): void {
    if (!this.rig) return;
    // Player train always travels along the Outbound beam (+right * TRACK_OFFSET -> station local x = -2.65)
    this.positionRigOnTrack(this.rig, leadDistanceM, TRACK_OFFSET, false);
  }

  private stepAiTrains(dt: number): void {
    if (!this.world || this.aiTrains.length === 0) return;
    const totalLen = this.world.totalLengthM;
    const stationCount = this.world.stations.length;
    if (this.aiStationPsdTargets.length !== stationCount) {
      this.aiStationPsdTargets = new Array(stationCount).fill(0);
    } else {
      this.aiStationPsdTargets.fill(0);
    }

    const cruiseMps = 14.5;
    const accelRate = 1.65;
    const decelRate = 2.4;
    const doorSpeed = 0.72; // ~1.4s open/close

    for (const ai of this.aiTrains) {
      if (ai.dwellTimer !== null) {
        ai.speedMps = 0;
        if (ai.doorState === 'opening' || ai.doorState === 'open') {
          ai.doorProgress = Math.min(1, ai.doorProgress + dt * doorSpeed);
          if (ai.doorProgress >= 1) ai.doorState = 'open';
          ai.dwellTimer -= dt;
          if (ai.dwellTimer <= 0) {
            ai.dwellTimer = null;
            ai.doorState = 'closing';
          }
        }
      } else if (ai.doorState === 'closing') {
        ai.speedMps = 0;
        ai.doorProgress = Math.max(0, ai.doorProgress - dt * doorSpeed);
        if (ai.doorProgress <= 0) {
          ai.doorState = 'closed';
          ai.stoppedAtStationIdx = -1;
          ai.targetStationIdx -= 1;
          if (ai.targetStationIdx < 0) {
            // Smoothly wrap completed inbound train back to the far end of the corridor
            ai.distanceM = Math.max(120, totalLen - 65);
            ai.targetStationIdx = this.findNextInboundStationIdx(ai.distanceM);
            ai.speedMps = 10.5;
          }
        }
      } else {
        const stopDist = this.aiStopDistForStation(ai.targetStationIdx);
        const distRem = ai.distanceM - stopDist;
        if (distRem <= 0.9) {
          ai.distanceM = stopDist;
          ai.speedMps = 0;
          ai.dwellTimer = 10.5;
          ai.doorState = 'opening';
          ai.stoppedAtStationIdx = ai.targetStationIdx;
        } else {
          const brakeTarget =
            distRem < 95 ? Math.max(1.1, Math.sqrt(2 * 1.15 * distRem)) : cruiseMps;
          if (ai.speedMps < brakeTarget) {
            ai.speedMps = Math.min(brakeTarget, ai.speedMps + accelRate * dt);
          } else {
            ai.speedMps = Math.max(brakeTarget, ai.speedMps - decelRate * dt);
          }
          ai.distanceM -= ai.speedMps * dt;
          if (ai.distanceM < 12) {
            ai.distanceM = Math.max(120, totalLen - 65);
            ai.targetStationIdx = this.findNextInboundStationIdx(ai.distanceM);
            ai.speedMps = 10.5;
          }
        }
      }

      ai.rig.setDoorOpen(ai.doorProgress);
      if (ai.stoppedAtStationIdx >= 0 && ai.doorProgress > this.aiStationPsdTargets[ai.stoppedAtStationIdx]) {
        this.aiStationPsdTargets[ai.stoppedAtStationIdx] = ai.doorProgress;
      }
      this.positionRigOnTrack(ai.rig, ai.distanceM, -TRACK_OFFSET, true);
    }

    for (let i = 0; i < stationCount; i++) {
      this.world.setInboundDoorProgressForStation(i, this.aiStationPsdTargets[i]);
    }
  }

  private updateCamera(dt: number): void {
    if (!this.rig || !this.world) return;
    // Enforce flat level horizon (zero camera roll) in every mode
    this.camera.up.set(0, 1, 0);
    const lead = this.rig.cars[0];
    const cabin = this.rig.cars[1];
    const damp = 1 - Math.exp(-7.5 * dt);
    const lookDamp = 1 - Math.exp(-14.0 * dt);
    this.lookYaw += (this.targetLookYaw - this.lookYaw) * lookDamp;
    this.lookPitch += (this.targetLookPitch - this.lookPitch) * lookDamp;

    if (this.phase === 'title') {
      // Sweeping cinematic showcase highlighting the wide dual-platform steel-truss station, twin tracks & opposing trains
      const angle = this.elapsed * 0.14 + 0.62;
      const dist = 38;
      _desiredCamPos.set(
        lead.position.x + Math.sin(angle) * dist,
        lead.position.y + 11.2 + Math.sin(this.elapsed * 0.22) * 1.4,
        lead.position.z - Math.cos(angle) * dist + 6
      );
      _desiredLook.set(lead.position.x, lead.position.y + 2.4, lead.position.z + 4);
      this.camera.position.lerp(_desiredCamPos, Math.min(1, damp * 1.2));
      _currentLook.lerp(_desiredLook, Math.min(1, damp * 1.4));
      this.camera.lookAt(_currentLook);
      return;
    }

    // Captain Mode auto exterior Platform 1 camera while station doors are open (unobstructed view of open doors, PSDs & dual tracks)
    if (this.captainDoorExtActive) {
      const st = this.world.stations[this.captainDoorStationIdx] ?? this.world.stations[0];
      _desiredCamPos.set(-7.35, 2.52, -29.0);
      st.group.localToWorld(_desiredCamPos);
      _desiredLook.set(-1.35, 2.35, -2.5);
      st.group.localToWorld(_desiredLook);
      if (this.snapNextPlatformCam) {
        this.camera.position.copy(_desiredCamPos);
        _currentLook.copy(_desiredLook);
        this.snapNextPlatformCam = false;
      } else {
        this.camera.position.lerp(_desiredCamPos, Math.min(1, damp * 1.6));
        _currentLook.lerp(_desiredLook, Math.min(1, damp * 1.8));
      }
      this.camera.lookAt(_currentLook);
      this.speedLines.visible = false;
      return;
    }

    _camForward.set(0, 0, -1).applyQuaternion(lead.quaternion).normalize();
    _camRight.crossVectors(_camForward, _worldUp).normalize();

    // Widen the cockpit view to keep the forward track clear, with subtle scroll zoom indoors.
    const speedKmh = mpsToKmh(this.physics.speedMps);
    const speedRatio = Math.min(1, Math.max(0, speedKmh / 90));
    const zoomOff =
      this.cameraMode === 'cockpit' || this.cameraMode === 'passenger' ? this.zoomFovOffset : 0;
    const baseFov = this.cameraMode === 'cockpit' ? 66 : 58;
    const speedFov = this.cameraMode === 'cockpit' ? 12 : 16;
    const targetFov = Math.max(36, Math.min(88, baseFov + speedRatio * speedFov + zoomOff));
    const fovBlend = 1 - Math.exp(-6.5 * dt);
    const nextFov = this.currentFov + (targetFov - this.currentFov) * fovBlend;
    if (Math.abs(nextFov - this.currentFov) > 0.05) {
      this.currentFov = nextFov;
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }

    // Optional gentle slow cabin motion (off by default, no brake boost, ZERO roll/tilt!)
    let shakeX = 0;
    let shakeY = 0;
    if (this.toggles.cameraShake && (this.cameraMode === 'cockpit' || this.cameraMode === 'passenger')) {
      const shakeAmp = 0.0025 * speedRatio * speedRatio;
      shakeX = Math.sin(this.elapsed * 1.4) * shakeAmp;
      shakeY = Math.cos(this.elapsed * 2.1) * shakeAmp * 0.7;
    }

    // Update edge-of-windshield translucent motion streaks above 45 km/h (fade when looking sideways)
    const facingForward = Math.abs(Math.sin(this.lookYaw * 0.5)) < 0.42;
    const streakAlpha =
      speedKmh > 45 &&
      facingForward &&
      (this.cameraMode === 'cockpit' || this.cameraMode === 'passenger')
        ? Math.min(0.45, ((speedKmh - 45) / 45) * 0.45)
        : 0;
    this.speedLineMat.opacity = streakAlpha;
    this.speedLines.visible = streakAlpha > 0.01;
    if (this.speedLines.visible) {
      const attr = this.speedLineGeo.getAttribute('position') as THREE.BufferAttribute;
      const moveZ = this.physics.speedMps * 1.45 * dt;
      const count = attr.count / 2;
      for (let i = 0; i < count; i++) {
        let z0 = attr.getZ(i * 2) + moveZ;
        let z1 = attr.getZ(i * 2 + 1) + moveZ;
        if (z0 > -0.6) {
          const resetOff = -14.5 - Math.random() * 2.5;
          const len = 0.75 + speedRatio * 1.65;
          z0 = resetOff;
          z1 = resetOff - len;
        }
        attr.setZ(i * 2, z0);
        attr.setZ(i * 2 + 1, z1);
      }
      attr.needsUpdate = true;
    }

    const showWindshieldDrops =
      this.phase === 'playing' &&
      this.cameraMode === 'cockpit' &&
      WEATHER_PRESETS[this.weather].isRain &&
      this.toggles.rainWeatherEffects;
    const visibleDropCount = this.activeQuality === 'low' ? 12 : 48;
    this.windshieldDrops.visible = showWindshieldDrops;
    this.windshieldDropGeo.setDrawRange(0, visibleDropCount);
    if (showWindshieldDrops) {
      const attr = this.windshieldDropGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let index = 0; index < visibleDropCount; index += 1) {
        let y = attr.getY(index) - dt * (this.wipersOn ? 0.12 : 0.025);
        if (y < -0.8) {
          y = 0.8 + Math.random() * 0.3;
          attr.setX(index, (Math.random() - 0.5) * 2.5);
        }
        attr.setY(index, y);
      }
      attr.needsUpdate = true;
    }

    if (this.cameraMode === 'cockpit') {
      _desiredCamPos
        .copy(lead.position)
        .addScaledVector(_worldUp, 2.98 + shakeY)
        .addScaledVector(_camRight, shakeX)
        .addScaledVector(_camForward, 5.05);

      const basePitch = -0.042;
      const pitch = Math.max(-1.047, Math.min(1.222, basePitch + this.lookPitch));
      const yaw = this.lookYaw;
      _horizDir
        .set(0, 0, 0)
        .addScaledVector(_camForward, Math.cos(yaw))
        .addScaledVector(_camRight, Math.sin(yaw));
      _lookDir
        .set(0, 0, 0)
        .addScaledVector(_horizDir, Math.cos(pitch))
        .addScaledVector(_worldUp, Math.sin(pitch));

      _desiredLook.copy(_desiredCamPos).addScaledVector(_lookDir, 24);
      this.camera.position.copy(_desiredCamPos);
      this.camera.lookAt(_desiredLook);
      return;
    }

    if (this.cameraMode === 'passenger') {
      // Inside Car 1 aisle/window seat with TRUE 360° free-look (drag to view both windows, open doorways, seats, rails & LED route strip!)
      _camForward.set(0, 0, -1).applyQuaternion(cabin.quaternion).normalize();
      _camRight.crossVectors(_camForward, _worldUp).normalize();
      if (!this.passengerBoarded) {
        // Platform 1 interior view framing BOTH parallel tracks, opposing AI train, steel-truss skylight canopy, hanging bilingual signs, WAY OUT, LED arrival board & half-height PSDs
        const st =
          this.world.stations[this.platformFocusStationIdx] ??
          this.world.stations[this.currentStationIdx] ??
          this.world.stations[0];
        _desiredCamPos.set(-7.35, 2.52, -29.0);
        st.group.localToWorld(_desiredCamPos);
        if (this.passengerStage === 'platform_waiting' && this.doors.progress < 0.1) {
          // Watch the approaching monorail glide cleanly into Platform 1
          _desiredLook.copy(lead.position).addScaledVector(_worldUp, 1.95);
        } else {
          _desiredLook.set(-1.15, 2.55, -2.0);
          st.group.localToWorld(_desiredLook);
        }
        if (this.snapNextPlatformCam) {
          this.camera.position.copy(_desiredCamPos);
          _currentLook.copy(_desiredLook);
          this.snapNextPlatformCam = false;
        } else {
          this.camera.position.lerp(_desiredCamPos, Math.min(1, damp * 1.4));
          _currentLook.lerp(_desiredLook, Math.min(1, damp * 1.6));
        }
        this.camera.lookAt(_currentLook);
      } else {
        _desiredCamPos
          .copy(cabin.position)
          .addScaledVector(_worldUp, 2.3 + shakeY * 0.6)
          .addScaledVector(_camRight, -0.15 + shakeX * 0.5)
          .addScaledVector(_camForward, 0.35);

        // Default scenic yaw faces outward right (toward open doorway, platform & Karnaphuli River)
        const baseYaw = 1.05;
        const basePitch = -0.02;
        const yaw = baseYaw + this.lookYaw;
        const pitch = Math.max(-1.047, Math.min(1.222, basePitch + this.lookPitch));
        _horizDir
          .set(0, 0, 0)
          .addScaledVector(_camForward, Math.cos(yaw))
          .addScaledVector(_camRight, Math.sin(yaw));
        _lookDir
          .set(0, 0, 0)
          .addScaledVector(_horizDir, Math.cos(pitch))
          .addScaledVector(_worldUp, Math.sin(pitch));

        _desiredLook.copy(_desiredCamPos).addScaledVector(_lookDir, 20);
        this.camera.position.copy(_desiredCamPos);
        this.camera.lookAt(_desiredLook);
      }
      return;
    }

    // Exterior Chase & Free Orbit modes use smooth OrbitControls locked to the moving lead car
    if (this.hasPrevLeadPos) {
      _leadDelta.subVectors(lead.position, _prevLeadPos);
      this.camera.position.add(_leadDelta);
      this.orbitControls.target.add(_leadDelta);
    } else {
      this.placeExteriorCameraInstant();
    }
    _prevLeadPos.copy(lead.position);
    this.hasPrevLeadPos = true;
    this.orbitControls.update();
  }

  private emitHud(force = false): void {
    if (!this.world) return;
    const now = performance.now();
    if (!force && now - this.lastHudEmit < 105) return; // Throttled ~9.5Hz React HUD updates
    this.lastHudEmit = now;

    const line = LINES[this.lineId];
    const trackDist = this.toTrackDist(this.physics.distanceM);
    const u = Math.min(1, Math.max(0, trackDist / this.world.totalLengthM));
    const speedLimitKmh = getSpeedLimitAtT(line, u);
    const nextSt = this.world.stations[this.nextStationIdx] ?? this.world.stations[this.world.stations.length - 1];
    const nextSimDist = this.toSimDist(nextSt.distanceM);
    const align = evaluateStopAlignment(this.physics.distanceM, nextSimDist);
    const speedKmh = mpsToKmh(this.physics.speedMps);
    const distanceToNextM = nextSimDist - this.physics.distanceM;
    const nextStationDef =
      line.stations[this.nextStationIdx] ?? line.stations[line.stations.length - 1];
    const lead = this.rig?.cars[0];
    if (this.cockpitMapRouteId !== this.lineId) {
      this.cockpitMapRouteId = this.lineId;
      this.cockpitMapRoute = getOsmRoute(this.lineId);
    }
    if (lead && this.world) {
      this.cockpitMapCenter.set(lead.position.x, lead.position.z);
      if (
        now - this.cockpitMapLastFetchMs > 700 ||
        this.cockpitMapFetchCenter.distanceToSquared(this.cockpitMapCenter) > 3_600
      ) {
        this.cockpitMapFeatures = this.world.getMapFeaturesNear(
          this.cockpitMapCenter,
          260,
          220,
          180
        );
        this.cockpitMapFetchCenter.copy(this.cockpitMapCenter);
        this.cockpitMapLastFetchMs = now;
      }
      _cockpitMapForward.set(0, 0, -1).applyQuaternion(lead.quaternion);
      _cockpitMapForward.multiplyScalar(this.physics.direction).normalize();
    }
    this.rig?.updateCockpit({
      speedKmh,
      speedLimitKmh,
      throttle: this.physics.throttle,
      brake: this.physics.brake,
      airPressureBar: this.physics.emergencyBrake ? 0 : (1 - this.physics.brake) * 8,
      progress01: Math.min(1, Math.max(0, trackDist / Math.max(this.world.totalLengthM, 1))),
      direction: this.physics.direction,
      doorState: this.doors.state,
      headlightsOn: this.headlightsOn,
      wipersOn: this.wipersOn,
      emergencyBrake: this.physics.emergencyBrake,
      lineCode: line.code,
      lineHex: line.colorHex,
      nextStation: nextStationDef.name,
      nextStationBangla: nextStationDef.bangla,
      stations: line.stations.map(({ name, t }) => ({ name, t })),
      mapRoads: this.cockpitMapFeatures.roads,
      mapBuildings: this.cockpitMapFeatures.buildings,
      mapRoute: this.cockpitMapRoute,
      mapCenter: [this.cockpitMapCenter.x, this.cockpitMapCenter.y],
      mapHeading: [_cockpitMapForward.x, _cockpitMapForward.z],
    });
    const reduceSpeedWarning =
      this.mode !== 'passenger' &&
      (speedKmh > speedLimitKmh + 2 || (distanceToNextM > 8 && distanceToNextM < 165 && speedKmh > 35));
    const countdownSec =
      this.passengerStopTimer !== null ? Math.ceil(Math.max(0, this.passengerStopTimer)) : null;
    const arrivalCountdownSec =
      this.passengerArrivalTimer !== null ? Math.ceil(Math.max(0, this.passengerArrivalTimer)) : null;
    const boardCountdownSec =
      this.passengerBoardCountdown !== null ? Math.ceil(Math.max(0, this.passengerBoardCountdown)) : null;

    this.callbacks.onHudUpdate({
      speedKmh,
      speedLimitKmh,
      throttle: this.physics.throttle,
      brake: this.physics.brake,
      emergencyBrake: this.physics.emergencyBrake,
      distanceAlongM: trackDist,
      totalLengthM: this.world.totalLengthM,
      currentStationIndex: this.currentStationIdx,
      nextStationIndex: this.nextStationIdx,
      distanceToNextM,
      atStation: align.inStationZone && this.physics.speedMps < 0.35,
      alignedPerfectly: align.isPerfect && this.physics.speedMps < 0.35,
      stopOffsetM: align.offsetM,
      doorState: this.doors.state,
      doorProgress: this.doors.progress,
      doorLockedWarning: this.doors.lastActionWarning,
      headlightsOn: this.headlightsOn,
      wipersOn: this.wipersOn,
      cameraMode: this.cameraMode,
      tripElapsedSec: this.tripElapsedSec,
      scheduleTargetSec: Math.round(this.world.totalLengthM / 13.5),
      speedViolations: Math.round(this.physics.speedViolationSec),
      comfortPenalty: Math.round(this.physics.comfortPenalty),
      announcementText: this.announcementText,
      announcementBangla: this.announcementBangla,
      trainingStep: this.trainingStep,
      passengerBoarded: this.passengerBoarded,
      passengerTappedIn: this.passengerTappedIn,
      passengerArrived: this.passengerArrived,
      tripComplete: this.finalReport !== null,
      finalReport: this.finalReport,
      peakActive: this.toggles.peakHourMultiplier,
      stopsCompleted: this.stopsCompleted,
      totalStops:
        this.mode === 'passenger' && this.passengerActiveTicket
          ? this.passengerActiveTicket.stops
          : this.world.stations.length - 1,
      passengerCount: this.passengerCount,
      boardingStatus: this.boardingStatus,
      doorCloseCountdownSec: countdownSec,
      exitedCount: this.exitedCount,
      boardedCount: this.boardedCount,
      reduceSpeedWarning,
      passengerStage: this.passengerStage,
      passengerScenario: this.passengerScenario,
      passengerArrivalCountdownSec: arrivalCountdownSec,
      passengerBoardCountdownSec: boardCountdownSec,
      passengerActiveTicket: this.passengerActiveTicket,
      passengerTravelDir: this.passengerTravelDir,
      reversing: this.physics.direction === -1 && (this.physics.speedMps > 0.05 || this.reverseHeld || this.keys.has('KeyR')),
      brakeEngaged: this.brakeHoldLatched && (this.physics.brake > 0.25 || this.physics.emergencyBrake),
      closeDoorsWarning: this.closeDoorsWarningTimer > 0,
    });
  }

  private stepSimulation(dt: number): void {
    if (!this.world || !this.rig) return;
    const line = LINES[this.lineId];

    // Gentle train cruise on Title screen showcase
    if (this.phase === 'title') {
      const titleDist = 140 + ((this.elapsed * 14) % (this.world.totalLengthM - 280));
      this.positionTrainOnSpline(titleDist);
      this.stepAiTrains(dt);
      this.world.updateWorld(
        dt,
        this.elapsed,
        WEATHER_PRESETS[this.weather].isRain,
        this.rig.cars[0].position,
        this.camera.position,
        titleDist
      );
      this.updateCamera(dt);
      this.audio.updateContinuous({
        speedKmh: 0,
        throttle: 0,
        brake: 0,
        emergencyBrake: false,
        isRaining: false,
        paused: true,
      });
      return;
    }

    if (this.phase !== 'playing') {
      this.audio.updateContinuous({
        speedKmh: 0,
        throttle: 0,
        brake: 0,
        emergencyBrake: false,
        isRaining: false,
        paused: true,
      });
      return;
    }

    this.tripElapsedSec += dt;

    // Keyboard throttle / brake / reverse input
    const wantAccel = this.keys.has('KeyW') || this.keys.has('ArrowUp');
    const wantBrake = this.keys.has('KeyS') || this.keys.has('ArrowDown');
    const wantReverse = this.keys.has('KeyR');
    if (this.closeDoorsWarningTimer > 0) {
      this.closeDoorsWarningTimer = Math.max(0, this.closeDoorsWarningTimer - dt);
    }

    // Handle Passenger Mode non-driving stages cleanly
    if (this.mode === 'passenger') {
      const ticket = this.passengerActiveTicket;
      const trackDist = this.toTrackDist(this.physics.distanceM);

      if (
        this.passengerStage === 'booking' ||
        this.passengerStage === 'confirmed' ||
        this.passengerStage === 'platform_ready' ||
        this.passengerStage === 'arrived_destination' ||
        this.passengerStage === 'trip_complete'
      ) {
        this.doors = stepDoorState(this.doors, dt);
        this.rig.setDoorOpen(this.doors.progress);
        for (let i = 0; i < this.world.stations.length; i++) {
          const dist = Math.abs(trackDist - this.world.stations[i].distanceM);
          this.world.setDoorProgressForStation(i, dist < 16 ? this.doors.progress : 0);
        }
        if ((this.doors.state === 'opening' || this.doors.state === 'open') && this.doors.progress > 0.3) {
          this.updateBoardingAgents(dt);
        }
        const lp = this.rig.cars[0].position;
        this.stepAiTrains(dt);
        this.sunLight.position.set(lp.x + 120, 75, lp.z + 90);
        this.sunLight.target.position.set(lp.x, 0, lp.z);
        this.world.updateWorld(
          dt,
          this.elapsed,
          WEATHER_PRESETS[this.weather].isRain && this.toggles.rainWeatherEffects,
          lp,
          this.camera.position,
          trackDist
        );
        this.updateCamera(dt);
        this.audio.updateContinuous({
          speedKmh: 0,
          throttle: 0,
          brake: 1,
          emergencyBrake: false,
          isRaining: WEATHER_PRESETS[this.weather].isRain,
          paused: false,
          dt,
        });
        this.emitHud(false);
        return;
      }

      if (this.passengerStage === 'platform_waiting' && ticket) {
        const fromSt = this.world.stations[ticket.fromIdx];
        const targetSim = this.toSimDist(fromSt.distanceM);
        const distRem = targetSim - this.physics.distanceM;
        const ap = computeAutoPilotControls(
          this.physics.distanceM,
          this.physics.speedMps,
          targetSim,
          55
        );
        this.physics.throttle = ap.throttle;
        this.physics.brake = ap.brake;
        this.physics.emergencyBrake = false;
        this.physics = stepTrainPhysics(this.physics, dt, {
          totalLengthM: this.world.totalLengthM,
          maxSpeedKmh: line.maxSpeedKmh,
          speedLimitKmh: 55,
          doorsBlockingMotion: false,
          trackCurvature: 0,
          upgrades: this.upgrades,
        });

        // Sync arrival countdown directly to live approaching train distance & speed
        if (distRem > 4) {
          this.passengerArrivalTimer = Math.max(1, distRem / Math.max(7.5, this.physics.speedMps));
        } else {
          this.passengerArrivalTimer = 0;
        }
        const ceilSec = Math.ceil(this.passengerArrivalTimer);
        if (ceilSec !== this.lastCountdownSecEmitted) {
          this.lastCountdownSecEmitted = ceilSec;
          this.emitHud(true);
        }

        // Arrived smoothly at From platform!
        if (Math.abs(distRem) < 2.2 && this.physics.speedMps < 0.25) {
          this.physics.speedMps = 0;
          this.physics.distanceM = targetSim;
          this.passengerArrivalTimer = null;
          this.lastCountdownSecEmitted = null;
          this.passengerStage = 'platform_ready';
          this.doors = { state: 'opening', progress: this.doors.progress, lastActionWarning: false };
          this.audio.playDoorChime(true);
          this.audio.playStationChime();
          this.startBoardingSequence(ticket.fromIdx);
          this.announcementText = `Train arrived at ${fromSt.def.name} Platform · Ready to board for ${ticket.toName}.`;
          this.announcementBangla = `${fromSt.def.bangla} প্ল্যাটফর্মে ট্রেন পৌঁছেছে · গন্তব্য: ${ticket.toBangla}`;
          this.emitHud(true);
        }

        this.doors = stepDoorState(this.doors, dt);
        this.rig.setDoorOpen(this.doors.progress);
        const curTrackDist = this.toTrackDist(this.physics.distanceM);
        for (let i = 0; i < this.world.stations.length; i++) {
          const d = Math.abs(curTrackDist - this.world.stations[i].distanceM);
          this.world.setDoorProgressForStation(i, d < 16 ? this.doors.progress : 0);
        }
        this.positionTrainOnSpline(curTrackDist);
        this.stepAiTrains(dt);
        const lp = this.rig.cars[0].position;
        this.sunLight.position.set(lp.x + 120, 75, lp.z + 90);
        this.sunLight.target.position.set(lp.x, 0, lp.z);
        this.world.updateWorld(
          dt,
          this.elapsed,
          WEATHER_PRESETS[this.weather].isRain && this.toggles.rainWeatherEffects,
          lp,
          this.camera.position,
          curTrackDist
        );
        this.updateCamera(dt);
        this.audio.updateContinuous({
          speedKmh: mpsToKmh(this.physics.speedMps),
          throttle: this.physics.throttle,
          brake: this.physics.brake,
          emergencyBrake: false,
          isRaining: WEATHER_PRESETS[this.weather].isRain,
          paused: false,
          dt,
        });
        this.emitHud(false);
        return;
      }

      if (this.passengerStage === 'boarding_countdown') {
        if (this.passengerBoardCountdown !== null) {
          this.passengerBoardCountdown = Math.max(0, this.passengerBoardCountdown - dt);
          const ceilSec = Math.ceil(this.passengerBoardCountdown);
          if (ceilSec !== this.lastCountdownSecEmitted) {
            this.lastCountdownSecEmitted = ceilSec;
            this.emitHud(true);
          }
          if (this.passengerBoardCountdown <= 0) {
            this.passengerBoardCountdown = null;
            this.lastCountdownSecEmitted = null;
            this.passengerStage = 'riding';
            this.doors = { state: 'closing', progress: this.doors.progress, lastActionWarning: false };
            this.boardingStatus = 'idle';
            this.audio.playDoorChime(false);
            if (ticket) {
              const nextSt = this.world.stations[this.nextStationIdx];
              if (nextSt) {
                this.announcementText = `Departing ${ticket.fromName}. Next stop: ${nextSt.def.name}.`;
                this.announcementBangla = `${ticket.fromBangla} থেকে যাত্রা শুরু · পরবর্তী স্টেশন: ${nextSt.def.bangla}`;
              }
            }
            this.emitHud(true);
          }
        }
        this.doors = stepDoorState(this.doors, dt);
        this.rig.setDoorOpen(this.doors.progress);
        for (let i = 0; i < this.world.stations.length; i++) {
          const d = Math.abs(trackDist - this.world.stations[i].distanceM);
          this.world.setDoorProgressForStation(i, d < 16 ? this.doors.progress : 0);
        }
        const lp = this.rig.cars[0].position;
        this.stepAiTrains(dt);
        this.sunLight.position.set(lp.x + 120, 75, lp.z + 90);
        this.sunLight.target.position.set(lp.x, 0, lp.z);
        this.world.updateWorld(
          dt,
          this.elapsed,
          WEATHER_PRESETS[this.weather].isRain && this.toggles.rainWeatherEffects,
          lp,
          this.camera.position,
          trackDist
        );
        this.updateCamera(dt);
        this.emitHud(false);
        return;
      }

      // Active Passenger Mode 'riding' stage — supports BOTH forward (toIdx > fromIdx) AND reverse (toIdx < fromIdx)
      if (this.passengerStage === 'riding' && ticket) {
        const curTrackDist = this.toTrackDist(this.physics.distanceM);
        const uPass = Math.min(1, Math.max(0, curTrackDist / this.world.totalLengthM));
        const speedLimitPass = getSpeedLimitAtT(line, uPass);
        const targetSt = this.world.stations[this.nextStationIdx];

        if (targetSt) {
          const targetSim = this.toSimDist(targetSt.distanceM);
          const distRem = targetSim - this.physics.distanceM;
          const isFinalDestination = this.nextStationIdx === ticket.toIdx;

          // Bilingual approach announcement within 140m
          if (
            distRem > 18 &&
            distRem < 140 &&
            !this.approachAnnouncedStations.has(this.nextStationIdx)
          ) {
            this.approachAnnouncedStations.add(this.nextStationIdx);
            if (isFinalDestination) {
              this.announcementText = `Approaching your destination: ${targetSt.def.name} Station.`;
              this.announcementBangla = `আপনার গন্তব্য ${targetSt.def.bangla} স্টেশনে পৌঁছাতে যাচ্ছি।`;
            } else {
              this.announcementText = `Next stop: ${targetSt.def.name} Station.`;
              this.announcementBangla = `পরবর্তী স্টেশন: ${targetSt.def.bangla}`;
            }
            this.audio.announceStation(
              this.announcementText,
              this.announcementBangla,
              this.toggles.bilingualAnnouncements
            );
            this.emitHud(true);
          }

          if (this.pendingStationAdvance) {
            this.physics.throttle = 0;
            this.physics.brake = 1.0;
            this.physics.emergencyBrake = false;
          } else {
            const ap = computeAutoPilotControls(
              this.physics.distanceM,
              this.physics.speedMps,
              targetSim,
              speedLimitPass
            );
            this.physics.throttle = ap.throttle;
            this.physics.brake = ap.brake;
            this.physics.emergencyBrake = false;
          }

          if (
            Math.abs(distRem) < 2.2 &&
            this.physics.speedMps < 0.25 &&
            !this.passengerStopCompletedStations.has(this.nextStationIdx)
          ) {
            this.physics.speedMps = 0;
            this.physics.distanceM = targetSim;

            if (isFinalDestination) {
              // Ticketed destination reached! Open train doors & PSDs and hold open for Exit Train button
              this.passengerStopCompletedStations.add(this.nextStationIdx);
              this.currentStationIdx = ticket.toIdx;
              this.passengerArrived = true;
              this.passengerStage = 'arrived_destination';
              this.doors = { state: 'opening', progress: this.doors.progress, lastActionWarning: false };
              this.audio.playDoorChime(true);
              this.startBoardingSequence(ticket.toIdx);
              this.announcementText = `We have arrived at ${targetSt.def.name} Station. Please exit safely.`;
              this.announcementBangla = `আমরা ${targetSt.def.bangla} স্টেশনে পৌঁছে গেছি। অনুগ্রহ করে সাবধানে নামুন।`;
              this.audio.announceStation(
                this.announcementText,
                this.announcementBangla,
                this.toggles.bilingualAnnouncements
              );
              this.stopsCompleted = ticket.stops;
              this.emitHud(true);
            } else if (
              this.doors.state === 'closed' &&
              this.passengerStopTimer === null &&
              !this.pendingStationAdvance
            ) {
              // Intermediate station stop (10.5 seconds)
              this.doors = { state: 'opening', progress: this.doors.progress, lastActionWarning: false };
              this.audio.playDoorChime(true);
              this.startBoardingSequence(this.nextStationIdx);
              this.passengerStopTimer = 10.5;
              this.lastCountdownSecEmitted = 11;
              this.announcementText = `Now arriving at ${targetSt.def.name} Station. Doors open for 10 seconds.`;
              this.announcementBangla = `এখন ${targetSt.def.bangla} স্টেশনে পৌঁছেছে। দরজা ১০ সেকেন্ড খোলা থাকবে।`;
              this.audio.announceStation(
                this.announcementText,
                this.announcementBangla,
                this.toggles.bilingualAnnouncements
              );
              this.emitHud(true);
            } else if (
              this.passengerStopTimer !== null &&
              (this.doors.state === 'opening' || this.doors.state === 'open')
            ) {
              this.passengerStopTimer = Math.max(0, this.passengerStopTimer - dt);
              const ceilSec = Math.ceil(this.passengerStopTimer);
              if (ceilSec !== this.lastCountdownSecEmitted) {
                this.lastCountdownSecEmitted = ceilSec;
                this.emitHud(true);
              }
              if (this.passengerStopTimer <= 0) {
                this.passengerStopTimer = null;
                this.lastCountdownSecEmitted = null;
                this.passengerStopCompletedStations.add(this.nextStationIdx);
                this.pendingStationAdvance = true;
                this.doors = { state: 'closing', progress: this.doors.progress, lastActionWarning: false };
                this.boardingStatus = 'idle';
                this.audio.playDoorChime(false);
                this.emitHud(true);
              }
            }
          }
        }

        this.physics = stepTrainPhysics(this.physics, dt, {
          totalLengthM: this.world.totalLengthM,
          maxSpeedKmh: line.maxSpeedKmh,
          speedLimitKmh: speedLimitPass,
          doorsBlockingMotion: areDoorsBlockingMotion(this.doors),
          trackCurvature: 0,
          upgrades: this.upgrades,
        });

        if (this.pendingStationAdvance && this.doors.state === 'closed') {
          this.pendingStationAdvance = false;
          this.lastBoardingStationIdx = -1;
          this.currentStationIdx = this.nextStationIdx;
          this.nextStationIdx = this.currentStationIdx + this.passengerTravelDir;
          this.stopsCompleted = Math.abs(this.currentStationIdx - ticket.fromIdx);
          const upcoming = this.world.stations[this.nextStationIdx];
          if (upcoming) {
            this.announcementText = `Departing ${this.world.stations[this.currentStationIdx].def.name}. Next stop: ${upcoming.def.name}.`;
            this.announcementBangla = `${this.world.stations[this.currentStationIdx].def.bangla} থেকে যাত্রা শুরু · পরবর্তী স্টেশন: ${upcoming.def.bangla}`;
          }
          this.emitHud(true);
        }

        this.doors = stepDoorState(this.doors, dt);
        this.rig.setDoorOpen(this.doors.progress);
        const newTrackDist = this.toTrackDist(this.physics.distanceM);
        for (let i = 0; i < this.world.stations.length; i++) {
          const d = Math.abs(newTrackDist - this.world.stations[i].distanceM);
          this.world.setDoorProgressForStation(i, d < 16 ? this.doors.progress : 0);
        }
        if ((this.doors.state === 'opening' || this.doors.state === 'open') && this.doors.progress > 0.3) {
          this.updateBoardingAgents(dt);
        } else if (this.doors.state === 'closed' && this.boardingAgents.length > 0 && this.physics.speedMps > 0.6) {
          this.clearBoardingAgents();
        }
        this.positionTrainOnSpline(newTrackDist);
        this.stepAiTrains(dt);
        const lp = this.rig.cars[0].position;
        this.sunLight.position.set(lp.x + 120, 75, lp.z + 90);
        this.sunLight.target.position.set(lp.x, 0, lp.z);
        this.world.updateWorld(
          dt,
          this.elapsed,
          WEATHER_PRESETS[this.weather].isRain && this.toggles.rainWeatherEffects,
          lp,
          this.camera.position,
          newTrackDist
        );
        this.updateCamera(dt);
        this.audio.updateContinuous({
          speedKmh: mpsToKmh(this.physics.speedMps),
          throttle: this.physics.throttle,
          brake: this.physics.brake,
          emergencyBrake: false,
          isRaining: WEATHER_PRESETS[this.weather].isRain,
          paused: false,
          dt,
        });
        this.emitHud(false);
        return;
      }
    }

    // Captain & Training Mode logic (untouched!)
    const useAutoPilot = this.toggles.autoPilot;

    const u = this.physics.distanceM / this.world.totalLengthM;
    const speedLimitKmh = getSpeedLimitAtT(line, u);
    const nextSt = this.world.stations[this.nextStationIdx];

    // Bilingual approach announcement inside Captain mode when approaching within 140m
    if (nextSt && !this.finalReport) {
      const approachDist = nextSt.distanceM - this.physics.distanceM;
      if (
        approachDist > 18 &&
        approachDist < 140 &&
        !this.approachAnnouncedStations.has(this.nextStationIdx)
      ) {
        this.approachAnnouncedStations.add(this.nextStationIdx);
        const curSt = this.world.stations[this.currentStationIdx] ?? this.world.stations[0];
        this.announcementText = `Next stop: ${nextSt.def.name} Station (from ${curSt.def.name})`;
        this.announcementBangla = `পরবর্তী স্টেশন: ${nextSt.def.bangla}`;
        this.audio.announceStation(
          this.announcementText,
          this.announcementBangla,
          this.toggles.bilingualAnnouncements
        );
        this.emitHud(true);
      }
    }

    if (useAutoPilot && nextSt && !this.finalReport) {
      const distRem = nextSt.distanceM - this.physics.distanceM;

      if (this.pendingStationAdvance) {
        this.physics.throttle = 0;
        this.physics.brake = 1.0;
        this.physics.emergencyBrake = false;
      } else {
        const ap = computeAutoPilotControls(
          this.physics.distanceM,
          this.physics.speedMps,
          nextSt.distanceM,
          speedLimitKmh
        );
        this.physics.throttle = ap.throttle;
        this.physics.brake = ap.brake;
        this.physics.emergencyBrake = false;
      }

      if (
        Math.abs(distRem) < 2.2 &&
        this.physics.speedMps < 0.2 &&
        !this.passengerStopCompletedStations.has(this.nextStationIdx)
      ) {
        if (this.doors.state === 'closed' && !this.scoredStationIndices.has(this.nextStationIdx)) {
          this.toggleDoorsAction();
        }
      }
    } else {
      const doorsBlocking = areDoorsBlockingMotion(this.doors);
      const forwardActive = wantAccel || this.throttleHeld;
      const brakeActive = wantBrake || this.brakeHeld;
      const reverseActive = wantReverse || this.reverseHeld;

      // Show Bangla warning when attempting to move with doors open
      if (
        doorsBlocking &&
        ((forwardActive && !this.prevForwardActive) || (reverseActive && !this.prevReverseActive))
      ) {
        this.triggerCloseDoorsWarning();
      }

      // Short tap on FORWARD releases brake & pulses throttle so even a brief click moves the train
      if (forwardActive && !this.prevForwardActive && !doorsBlocking && !brakeActive) {
        this.physics.emergencyBrake = false;
        this.brakeHoldLatched = false;
        this.tapPulseSec = 0.6;
        if (this.physics.direction === 1 || this.physics.speedMps <= 0.25) {
          this.physics.direction = 1;
          this.physics.brake = 0;
          this.physics.throttle = Math.max(this.physics.throttle, 0.55);
        }
      }

      if (this.tapPulseSec > 0) {
        this.tapPulseSec = Math.max(0, this.tapPulseSec - dt);
      }

      if (brakeActive) {
        // Hold BRAKE: stop cleanly and stay stopped until FORWARD or REVERSE
        this.brakeHoldLatched = true;
        this.tapPulseSec = 0;
        this.physics.throttle = 0;
        this.physics.brake = Math.min(1, Math.max(0.65, this.physics.brake + dt * 3.2));
      } else if (forwardActive && !reverseActive) {
        if (doorsBlocking) {
          this.physics.throttle = 0;
          this.physics.brake = 1;
        } else {
          this.physics.emergencyBrake = false;
          this.brakeHoldLatched = false;
          if (this.physics.direction === -1 && this.physics.speedMps > 0.25) {
            // Stop reversing first before accelerating forward
            this.physics.throttle = 0;
            this.physics.brake = 1;
          } else {
            this.physics.direction = 1;
            this.physics.brake = 0;
            this.physics.throttle = Math.min(1, Math.max(0.5, this.physics.throttle + dt * 0.9));
          }
        }
      } else if (reverseActive && !forwardActive) {
        if (doorsBlocking) {
          this.physics.throttle = 0;
          this.physics.brake = 1;
        } else {
          const canReverse = this.physics.direction === -1 || this.physics.speedMps <= 0.25;
          if (canReverse) {
            this.physics.emergencyBrake = false;
            this.brakeHoldLatched = false;
            this.tapPulseSec = 0;
            this.physics.direction = -1;
            this.physics.brake = 0;
            this.physics.throttle = Math.min(1, Math.max(0.45, this.physics.throttle + dt * 1.15));
          }
        }
      } else if (this.tapPulseSec > 0 && !doorsBlocking && this.physics.direction === 1) {
        // Finish short-tap pulse smoothly
        this.physics.brake = 0;
        this.physics.throttle = Math.max(this.physics.throttle, 0.55);
      } else {
        // Released: coast freely unless BRAKE was explicitly latched
        this.physics.throttle = 0;
        this.physics.brake = this.brakeHoldLatched ? 1.0 : 0;
        if (this.physics.speedMps <= 0.05 && !this.brakeHoldLatched) {
          this.physics.direction = 1;
        }
      }

      this.prevForwardActive = forwardActive;
      this.prevReverseActive = reverseActive;
    }

    const lineStartM = this.world.stations[0]?.distanceM ?? 0;
    this.physics = stepTrainPhysics(this.physics, dt, {
      totalLengthM: this.world.totalLengthM,
      minDistanceM: lineStartM,
      maxSpeedKmh: line.maxSpeedKmh,
      speedLimitKmh,
      doorsBlockingMotion: areDoorsBlockingMotion(this.doors),
      trackCurvature: 0,
      upgrades: this.upgrades,
    });

    // Synchronized train & PSD door animation
    this.doors = stepDoorState(this.doors, dt);
    this.rig.setDoorOpen(this.doors.progress);
    for (let i = 0; i < this.world.stations.length; i++) {
      const dist = Math.abs(this.physics.distanceM - this.world.stations[i].distanceM);
      this.world.setDoorProgressForStation(i, dist < 16 ? this.doors.progress : 0);
    }

    // Real 3D passenger boarding & alighting animation while doors are cleanly parted
    if ((this.doors.state === 'opening' || this.doors.state === 'open') && this.doors.progress > 0.3) {
      this.updateBoardingAgents(dt);
    } else if (this.doors.state === 'closed' && this.boardingAgents.length > 0 && this.physics.speedMps > 0.6) {
      this.clearBoardingAgents();
    }

    // Training Mode step advancement
    if (this.mode === 'training') {
      const spdKmh = mpsToKmh(this.physics.speedMps);
      if (this.trainingStep === 0 && spdKmh > 12) this.trainingStep = 1;
      else if (this.trainingStep === 1 && nextSt && nextSt.distanceM - this.physics.distanceM < 130)
        this.trainingStep = 2;
      else if (this.trainingStep === 2 && spdKmh < 32) this.trainingStep = 3;
      else if (
        this.trainingStep === 3 &&
        nextSt &&
        Math.abs(nextSt.distanceM - this.physics.distanceM) < 4.5 &&
        spdKmh < 1
      )
        this.trainingStep = 4;
      else if (this.trainingStep === 4 && this.doors.state === 'open') this.trainingStep = 5;
    }

    // Update cockpit rain wiper (redundant hidden 3D MFD canvas redraw eliminated for max FPS)
    if (this.wipersOn || WEATHER_PRESETS[this.weather].isRain) {
      this.rig.wiperGroup.rotation.z = Math.sin(this.elapsed * 3.8) * 0.72 - 0.1;
    } else {
      this.rig.wiperGroup.rotation.z = -1.52;
    }

    // Update train placement, opposing AI trains, keep shadow frustum centered around active train
    this.positionTrainOnSpline(this.physics.distanceM);
    this.stepAiTrains(dt);
    const lp = this.rig.cars[0].position;
    this.sunLight.position.set(lp.x + 120, 75, lp.z + 90);
    this.sunLight.target.position.set(lp.x, 0, lp.z);

    this.world.updateWorld(
      dt,
      this.elapsed,
      WEATHER_PRESETS[this.weather].isRain && this.toggles.rainWeatherEffects,
      lp,
      this.camera.position,
      this.physics.distanceM
    );
    this.updateCamera(dt);

    this.audio.updateContinuous({
      speedKmh: mpsToKmh(this.physics.speedMps),
      throttle: this.physics.throttle,
      brake: this.physics.brake,
      emergencyBrake: this.physics.emergencyBrake,
      isRaining: WEATHER_PRESETS[this.weather].isRain,
      paused: false,
      dt,
    });

    this.emitHud(false);
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();

    // Cap rendering at ~60 FPS on high-refresh displays (15.5ms keeps 60Hz monitors smooth without skipping)
    if (!this.isSoftwareGl && this.lastRenderTime > 0 && now - this.lastRenderTime < 15.5) {
      this.frameId = requestAnimationFrame(this.tick);
      return;
    }

    const rawDt = (now - (this.lastRenderTime || this.lastTime)) / 1000;
    this.lastRenderTime = now;
    this.lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    this.elapsed += dt;

    // Rolling FPS, Auto DPR hysteresis & ?debug=1 stats meter (zero React re-renders)
    this.fpsFrames++;
    this.fpsAccumSec += rawDt;
    if (this.fpsAccumSec >= 0.5) {
      const sampleSec = this.fpsAccumSec;
      const fps = Math.round(this.fpsFrames / sampleSec);
      this.smoothedFps = this.smoothedFps * 0.65 + fps * 0.35;

      // Auto Graphics quality dynamic pixel ratio scaling with hysteresis & cooldown
      if (this.toggles.graphicsQuality === 'auto' && !this.isSoftwareGl && this.phase === 'playing') {
        if (this.autoCooldownSec > 0) {
          this.autoCooldownSec = Math.max(0, this.autoCooldownSec - sampleSec);
        } else {
          const cap = this.isMobileDevice ? 1.25 : 1.5;
          if (this.smoothedFps < 45) {
            this.autoLowSec += sampleSec;
            this.autoHighSec = 0;
            if (this.autoLowSec >= 2.5 && this.autoDpr > 0.76) {
              this.autoDpr = Math.max(0.75, Math.round((this.autoDpr - 0.15) * 100) / 100);
              this.autoLowSec = 0;
              this.autoCooldownSec = 3.5;
              this.resize();
            }
          } else if (this.smoothedFps >= 54) {
            this.autoHighSec += sampleSec;
            this.autoLowSec = 0;
            if (this.autoHighSec >= 5.0 && this.autoDpr < cap - 0.02) {
              this.autoDpr = Math.min(cap, Math.round((this.autoDpr + 0.1) * 100) / 100);
              this.autoHighSec = 0;
              this.autoCooldownSec = 5.0;
              this.resize();
            }
          } else {
            this.autoLowSec = Math.max(0, this.autoLowSec - sampleSec * 0.5);
            this.autoHighSec = Math.max(0, this.autoHighSec - sampleSec * 0.5);
          }
        }
      }

      if (this.callbacks.onFpsUpdate) {
        this.callbacks.onFpsUpdate(fps);
      }
      if (this.callbacks.onDebugUpdate) {
        const info = this.renderer.info;
        this.callbacks.onDebugUpdate({
          fps,
          calls: info.render.calls,
          triangles: info.render.triangles,
          geometries: info.memory.geometries,
          pixelRatio: this.lastPixelRatio,
          quality:
            this.toggles.graphicsQuality === 'auto'
              ? `auto(${this.activeQuality})`
              : this.toggles.graphicsQuality,
        });
      }
      this.fpsFrames = 0;
      this.fpsAccumSec = 0;
    }

    const targetDpr = this.getTargetPixelRatio();
    if (Math.abs(targetDpr - this.lastPixelRatio) > 0.01) {
      this.resize();
    }

    this.stepSimulation(dt);
    if (this.rig) {
      const targetLever =
        this.physics.emergencyBrake
          ? 0.62
          : this.physics.brake * 0.52 - this.physics.throttle * 0.52;
      this.rig.cockpitLever.rotation.x +=
        (targetLever - this.rig.cockpitLever.rotation.x) * (1 - Math.exp(-12 * dt));
    }
    if (this.shouldUseBloom() && this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    this.audio.unlock();
    this.keys.add(e.code);

    if (this.phase === 'playing' && !e.repeat) {
      if (e.code === 'KeyE') {
        e.preventDefault();
        this.toggleDoorsAction();
      } else if (e.code === 'KeyH') {
        e.preventDefault();
        this.triggerHorn();
      } else if (e.code === 'KeyL') {
        e.preventDefault();
        this.toggleHeadlights();
      } else if (e.code === 'KeyC') {
        e.preventDefault();
        this.cycleCamera();
      } else if (e.code === 'KeyV') {
        e.preventDefault();
        this.resetView();
      } else if (e.code === 'KeyR') {
        e.preventDefault();
        if (areDoorsBlockingMotion(this.doors)) {
          this.triggerCloseDoorsWarning();
        }
      } else if (e.code === 'Space') {
        e.preventDefault();
        this.triggerEmergencyBrake();
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private onBlur = (): void => {
    this.keys.clear();
    this.throttleHeld = false;
    this.brakeHeld = false;
    this.reverseHeld = false;
    this.prevForwardActive = false;
    this.prevReverseActive = false;
  };

  private onPointerDown = (e: PointerEvent): void => {
    this.audio.unlock();
    if (this.phase !== 'playing') return;
    if (this.cameraMode !== 'cockpit' && this.cameraMode !== 'passenger') return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    this.isDragging = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.pointerDownX = e.clientX;
    this.pointerDownY = e.clientY;
    this.renderer.domElement.setPointerCapture(e.pointerId);
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.isDragging) return;
    if (this.cameraMode !== 'cockpit' && this.cameraMode !== 'passenger') return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    const maxLookYaw =
      this.cameraMode === 'cockpit'
        ? MAX_COCKPIT_LOOK_YAW
        : MAX_PASSENGER_LOOK_YAW;
    this.targetLookYaw = Math.max(
      -maxLookYaw,
      Math.min(maxLookYaw, this.targetLookYaw + dx * 0.006)
    );
    this.targetLookPitch = Math.max(-1.047, Math.min(1.222, this.targetLookPitch - dy * 0.005));
  };

  private onPointerUp = (e: PointerEvent): void => {
    const isTap =
      this.isDragging &&
      Math.hypot(e.clientX - this.pointerDownX, e.clientY - this.pointerDownY) < 8;
    this.isDragging = false;
    if (!isTap || this.phase !== 'playing' || this.cameraMode !== 'cockpit') return;

    const canvas = this.renderer.domElement;
    const bounds = canvas.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0 || !this.rig?.cockpitMapScreen.visible) return;
    this.pointerNdc.set(
      ((e.clientX - bounds.left) / bounds.width) * 2 - 1,
      -((e.clientY - bounds.top) / bounds.height) * 2 + 1
    );
    this.cockpitScreenRaycaster.setFromCamera(this.pointerNdc, this.camera);
    const [hit] = this.cockpitScreenRaycaster.intersectObject(this.rig.cockpitMapScreen, false);
    if (hit?.uv && hit.uv.x >= 354 / 1024 && hit.uv.x <= 670 / 1024) {
      this.callbacks.onOpenMap?.();
    }
  };

  private onPointerCancel = (): void => {
    this.isDragging = false;
  };

  private onWheel = (e: WheelEvent): void => {
    if (this.phase !== 'playing') return;
    if (this.cameraMode !== 'cockpit' && this.cameraMode !== 'passenger') return;
    this.zoomFovOffset = Math.max(-18, Math.min(14, this.zoomFovOffset + e.deltaY * 0.02));
  };

  public resize(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    if (w <= 0 || h <= 0) return;
    const dpr = this.getTargetPixelRatio();
    this.lastPixelRatio = dpr;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setPixelRatio(dpr);
      this.composer.setSize(w, h);
    }
    if (this.bloomPass) {
      const bloomScale = this.isMobileDevice ? 0.35 : 0.5;
      const bw = Math.max(1, Math.floor(w * bloomScale));
      const bh = Math.max(1, Math.floor(h * bloomScale));
      this.bloomPass.resolution.set(bw, bh);
      this.bloomPass.setSize(bw, bh);
    }
  }

  private onResize = (): void => {
    this.resize();
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    window.addEventListener('resize', this.onResize);
    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerCancel);
    el.addEventListener('wheel', this.onWheel, { passive: true });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('resize', this.onResize);
    const el = this.renderer.domElement;
    el.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerCancel);
    el.removeEventListener('wheel', this.onWheel);

    this.orbitControls.dispose();
    this.audio.dispose();
    this.speedLineGeo.dispose();
    this.speedLineMat.dispose();
    this.windshieldDropGeo.dispose();
    this.windshieldDropMat.dispose();
    this.world?.dispose();
    this.rig?.dispose();
    this.disposeAiTrains();
    this.bloomPass?.dispose();
    this.outputPass?.dispose();
    this.composer?.dispose();
    this.composerTarget?.dispose();
    this.bloomPass = null;
    this.outputPass = null;
    this.composer = null;
    this.composerTarget = null;
    this.envTex.dispose();
    this.skyBackground.dispose();
    this.pmrem.dispose();
    this.renderer.dispose();
    if (el.parentNode) el.parentNode.removeChild(el);
  }
}
