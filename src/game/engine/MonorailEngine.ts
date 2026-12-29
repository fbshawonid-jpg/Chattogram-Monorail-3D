import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  buildMonorailRig,
  AISLE_HALF_WIDTH,
  DOOR_OFFSETS_Z,
  FLOOR_TOP_Y,
  SEAT_CENTER_X,
  SEAT_TOP_Y,
  type MonorailRig,
} from '../models/monorail';
import {
  buildChattogramWorld,
  createCommuterFigure,
  type ChattogramWorld,
  type CommuterFigure,
} from '../world/chattogramWorld';
import { LINES, getSpeedLimitAtT } from '../data/routes';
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
import { drawCockpitDashboard } from '../textures/proceduralTextures';
import { TransitAudioEngine } from '../systems/audio';
import type {
  AppPhase,
  CameraMode,
  FeatureToggles,
  GameMode,
  HudSnapshot,
  LineId,
  StopScoreReport,
  TrainLivery,
  WeatherMode,
} from '../systems/types';

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onStopComplete: (report: StopScoreReport, isFinalStop: boolean) => void;
  onPassengerTapPrompt?: () => void;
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
  }
> = {
  afternoon: {
    bgHex: 0xaad6ec,
    fogHex: 0xc2e2f0,
    fogDensity: 0.00145,
    sunHex: 0xfff1d2,
    sunInt: 2.35,
    hemiSky: 0x9bd2f5,
    hemiGround: 0x5c7f4e,
    hemiInt: 1.05,
    exposure: 1.12,
    isNight: false,
    isRain: false,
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
  grad.addColorStop(0.0, '#2a6aa6');
  grad.addColorStop(0.32, '#78bce0');
  grad.addColorStop(0.49, '#f2e8d4');
  grad.addColorStop(0.52, '#a7b89c');
  grad.addColorStop(0.75, '#4c664a');
  grad.addColorStop(1.0, '#2b342e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  // Soft sunlit glare lobe + subtle wispy afternoon clouds
  const sunGrad = ctx.createRadialGradient(340, 72, 4, 340, 72, 68);
  sunGrad.addColorStop(0, 'rgba(255, 248, 224, 0.95)');
  sunGrad.addColorStop(0.4, 'rgba(255, 232, 185, 0.45)');
  sunGrad.addColorStop(1, 'rgba(255, 232, 185, 0)');
  ctx.fillStyle = sunGrad;
  ctx.fillRect(0, 0, 512, 180);

  ctx.fillStyle = 'rgba(255, 252, 245, 0.35)';
  ctx.beginPath();
  ctx.ellipse(140, 88, 70, 14, 0, 0, Math.PI * 2);
  ctx.ellipse(250, 96, 52, 11, 0, 0, Math.PI * 2);
  ctx.ellipse(420, 82, 62, 12, 0, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(40, 24, 16),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide })
  );
  envScene.add(dome);
  return envScene;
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
  private currentFov = 58;
  private fog: THREE.FogExp2;
  private pmrem: THREE.PMREMGenerator;
  private envTex: THREE.Texture;
  private isSoftwareGl: boolean;

  private world: ChattogramWorld | null = null;
  private rig: MonorailRig | null = null;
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
  private lastDashDraw = 0;
  private lastHudEmit = 0;

  // Boarding / alighting animated 3D passengers & live count
  private passengerCount = 18;
  private exitedCount = 0;
  private boardedCount = 0;
  private boardingStatus: 'idle' | 'boarding' | 'alighting' | 'complete' = 'idle';
  private boardingAgents: BoardingAgent[] = [];
  private ambientCabinPassengers: CommuterFigure[] = [];
  private lastBoardingStationIdx = -1;

  // Passenger Mode automatic 12-second stop cycle & bilingual approach announcements
  private passengerStopTimer: number | null = null;
  private lastCountdownSecEmitted: number | null = null;
  private approachAnnouncedStations = new Set<number>();
  private passengerStopCompletedStations = new Set<number>();
  private pendingStationAdvance = false;

  // Captain Mode auto exterior camera when doors open
  private captainDoorExtActive = false;
  private captainDoorStationIdx = 0;
  private captainPrevCamMode: CameraMode = 'cockpit';

  // Input & 360° Free-Look Camera state
  private keys = new Set<string>();
  private orbitControls: OrbitControls;
  private hasPrevLeadPos = false;
  private lookYaw = 0; // Unbounded 360° horizontal look inside cockpit/passenger
  private lookPitch = 0; // Clamped -60° to +70° (-1.047 to +1.222 rad)
  private zoomFovOffset = 0; // Subtle scroll-wheel zoom inside interior views
  private isDragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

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

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2)
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && this.toggles.dynamicShadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || 1280, container.clientHeight || 720);
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    const wp = WEATHER_PRESETS[this.weather];
    this.scene.background = new THREE.Color(wp.bgHex);
    this.fog = new THREE.FogExp2(wp.fogHex, wp.fogDensity);
    this.scene.fog = this.fog;

    // Realistic outdoor Chattogram sky-horizon-ground PMREM reflections
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.pmrem.compileEquirectangularShader();
    const skyEnvScene = buildSkyEnvironmentScene();
    this.envTex = this.pmrem.fromScene(skyEnvScene, 0.02).texture;
    this.scene.environment = this.envTex;

    this.camera = new THREE.PerspectiveCamera(
      58,
      Math.max(1, container.clientWidth || window.innerWidth) /
        Math.max(1, container.clientHeight || window.innerHeight),
      0.1,
      1500
    );
    this.scene.add(this.camera);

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

    // Warm sun key light + cool sky/green ground HemisphereLight fill + subtle AmbientLight
    this.ambientLight = new THREE.AmbientLight(0xdcebf5, 0.35);
    this.scene.add(this.ambientLight);

    this.sunLight = new THREE.DirectionalLight(wp.sunHex, wp.sunInt);
    this.sunLight.position.set(160, 210, 120);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 520;
    this.sunLight.shadow.camera.left = -95;
    this.sunLight.shadow.camera.right = 95;
    this.sunLight.shadow.camera.top = 95;
    this.sunLight.shadow.camera.bottom = -95;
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

    const line = LINES[lineId];
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.world = buildChattogramWorld(line, maxAniso);
    this.scene.add(this.world.root);
    this.world.setStopMarkersVisible(this.toggles.stoppingZoneMarker);
    this.world.setNightMode(WEATHER_PRESETS[this.weather].isNight);

    this.rig = buildMonorailRig(this.livery, {
      lineCode: line.code,
      destination: line.destination,
      lineHex: line.colorHex,
      stations: line.stations,
    });
    for (const c of this.rig.cars) this.scene.add(c);
    for (const b of this.rig.bellows) this.scene.add(b);
    this.rig.setHeadlights(this.headlightsOn);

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

  public resetTripState(): void {
    if (!this.world) return;
    const startStation = this.world.stations[0];
    this.physics = createInitialPhysicsState(startStation.distanceM);
    this.physics.brake = 0.35;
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
    this.captainDoorExtActive = false;
    this.clearBoardingAgents();
    this.hasPrevLeadPos = false;
    this.resetView();
    this.announcementText = `Departing ${startStation.def.name}. Next stop: ${this.world.stations[1].def.name}.`;
    this.announcementBangla = `${startStation.def.bangla} থেকে যাত্রা শুরু · পরবর্তী স্টেশন ${this.world.stations[1].def.bangla}`;

    this.positionTrainOnSpline(this.physics.distanceM);
    this.updateCameraVisibility();
    this.syncOrbitControlsMode();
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
  }

  public setCameraMode(cam: CameraMode): void {
    this.captainDoorExtActive = false;
    this.cameraMode = cam;
    this.lookYaw = 0;
    this.lookPitch = 0;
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

  public triggerEmergencyBrake(): void {
    this.physics.emergencyBrake = !this.physics.emergencyBrake;
    if (this.physics.emergencyBrake) {
      this.physics.throttle = 0;
      this.physics.brake = 1;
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
            // Captain Mode auto exterior camera facing open train doorways & PSDs
            if (this.mode !== 'passenger' && !this.captainDoorExtActive) {
              this.captainPrevCamMode = this.cameraMode;
              this.captainDoorStationIdx = nearIdx;
              this.captainDoorExtActive = true;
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

  public setLivery(livery: TrainLivery): void {
    this.livery = livery;
    this.rig?.applyLivery(livery);
  }

  public setUpgrades(upgrades: { accelMultiplier: number; brakeMultiplier: number }): void {
    this.upgrades = upgrades;
  }

  public setToggles(toggles: FeatureToggles): void {
    this.toggles = toggles;
    this.world?.setStopMarkersVisible(toggles.stoppingZoneMarker);
    if (!this.isSoftwareGl) {
      this.renderer.shadowMap.enabled = toggles.dynamicShadows;
    }
    this.emitHud(true);
  }

  public setPassengerTapped(tapped: boolean): void {
    this.passengerTappedIn = tapped;
    if (tapped) {
      this.audio.playSmartCardBeep();
    }
    this.emitHud(true);
  }

  public boardAsPassenger(): void {
    this.passengerBoarded = true;
    this.cameraMode = 'passenger';
    this.updateCameraVisibility();
    this.audio.playDoorChime(false);
    if (this.doors.state === 'open') {
      this.doors = { state: 'closing', progress: this.doors.progress, lastActionWarning: false };
    }
    if (this.world) {
      const origin = this.world.stations[0];
      const next = this.world.stations[1];
      if (origin && next) {
        this.announcementText = `Departing ${origin.def.name}. Next stop: ${next.def.name}.`;
        this.announcementBangla = `${origin.def.bangla} থেকে যাত্রা শুরু · পরবর্তী স্টেশন ${next.def.bangla}`;
        this.audio.announceStation(
          this.announcementText,
          this.announcementBangla,
          this.toggles.bilingualAnnouncements
        );
      }
    }
    this.emitHud(true);
  }

  public applyWeather(mode: WeatherMode): void {
    this.weather = mode;
    const p = WEATHER_PRESETS[mode];
    this.scene.background = new THREE.Color(p.bgHex);
    this.fog.color.setHex(p.fogHex);
    this.fog.density = p.fogDensity;
    this.sunLight.color.setHex(p.sunHex);
    this.sunLight.intensity = p.sunInt;
    this.hemiLight.color.setHex(p.hemiSky);
    this.hemiLight.groundColor.setHex(p.hemiGround);
    this.hemiLight.intensity = p.hemiInt;
    this.renderer.toneMappingExposure = p.exposure;
    this.world?.setNightMode(p.isNight);
    if (p.isNight) {
      this.headlightsOn = true;
      this.rig?.setHeadlights(true);
    }
    if (p.isRain) {
      this.wipersOn = true;
    }
    this.emitHud(true);
  }

  private updateCameraVisibility(): void {
    if (!this.rig) return;
    const showCockpit =
      this.phase === 'playing' &&
      this.cameraMode === 'cockpit' &&
      !this.captainDoorExtActive;
    this.rig.setCockpitView(showCockpit);
    if (showCockpit) {
      this.lastDashDraw = 0;
    }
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

  private positionTrainOnSpline(leadDistanceM: number): void {
    if (!this.world || !this.rig) return;
    const { curve, totalLengthM } = this.world;

    for (let i = 0; i < this.rig.cars.length; i++) {
      const carDist = Math.max(
        4,
        Math.min(totalLengthM - 4, leadDistanceM - i * this.rig.carSpacing)
      );
      const u = carDist / totalLengthM;
      curve.getPointAt(u, _carPos);
      curve.getTangentAt(u, _carTan).normalize();

      const car = this.rig.cars[i];
      car.position.copy(_carPos);
      // Horizontal tangent ONLY — strictly upright monorail (pitch = 0, roll = 0 ALWAYS)
      const yaw = Math.atan2(_carTan.x, _carTan.z) + Math.PI;
      car.rotation.set(0, yaw, 0);

      if (i > 0) {
        const prevCar = this.rig.cars[i - 1];
        _midPos.addVectors(prevCar.position, car.position).multiplyScalar(0.5);
        _midPos.y += 2.1;
        const b = this.rig.bellows[i - 1];
        b.position.copy(_midPos);
        b.rotation.set(0, yaw, 0);
      }
    }
  }

  private updateCamera(dt: number): void {
    if (!this.rig || !this.world) return;
    // Enforce flat level horizon (zero camera roll) in every mode
    this.camera.up.set(0, 1, 0);
    const lead = this.rig.cars[0];
    const cabin = this.rig.cars[1];
    const damp = 1 - Math.exp(-7.5 * dt);

    if (this.phase === 'title') {
      // Sweeping cinematic live-world showcase around the monorail over sunny Chattogram
      const angle = this.elapsed * 0.16 + 0.55;
      const dist = 30;
      _desiredCamPos.set(
        lead.position.x + Math.sin(angle) * dist,
        lead.position.y + 8.5 + Math.sin(this.elapsed * 0.25) * 1.4,
        lead.position.z - Math.cos(angle) * dist + 4
      );
      _desiredLook.set(lead.position.x, lead.position.y + 2.5, lead.position.z + 8);
      this.camera.position.lerp(_desiredCamPos, Math.min(1, damp * 1.2));
      _currentLook.lerp(_desiredLook, Math.min(1, damp * 1.4));
      this.camera.lookAt(_currentLook);
      return;
    }

    // Captain Mode auto exterior platform-side camera while station doors are open (unobstructed view along open doors & PSDs)
    if (this.captainDoorExtActive) {
      const st = this.world.stations[this.captainDoorStationIdx] ?? this.world.stations[0];
      _desiredCamPos.set(-3.35, 2.42, -21.0);
      st.group.localToWorld(_desiredCamPos);
      _desiredLook.set(-1.35, 1.92, -8.5);
      st.group.localToWorld(_desiredLook);
      this.camera.position.lerp(_desiredCamPos, Math.min(1, damp * 1.6));
      _currentLook.lerp(_desiredLook, Math.min(1, damp * 1.8));
      this.camera.lookAt(_currentLook);
      this.speedLines.visible = false;
      return;
    }

    _camForward.set(0, 0, -1).applyQuaternion(lead.quaternion).normalize();
    _camRight.crossVectors(_camForward, _worldUp).normalize();

    // Dynamic FOV widening (58° at standstill -> 74° at 90+ km/h) + subtle scroll zoom in interior views
    const speedKmh = mpsToKmh(this.physics.speedMps);
    const speedRatio = Math.min(1, Math.max(0, speedKmh / 90));
    const zoomOff =
      this.cameraMode === 'cockpit' || this.cameraMode === 'passenger' ? this.zoomFovOffset : 0;
    const targetFov = Math.max(36, Math.min(88, 58 + speedRatio * 16 + zoomOff));
    const fovBlend = 1 - Math.exp(-6.5 * dt);
    const nextFov = this.currentFov + (targetFov - this.currentFov) * fovBlend;
    if (Math.abs(nextFov - this.currentFov) > 0.05) {
      this.currentFov = nextFov;
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }

    // Subtle high-frequency camera rumble scaling with speed^2 and braking (ZERO roll/tilt!)
    const brakeBoost = this.physics.brake > 0.35 ? 1.55 : 1.0;
    const shakeAmp =
      (this.cameraMode === 'cockpit' || this.cameraMode === 'passenger' ? 0.016 : 0.022) *
      speedRatio *
      speedRatio *
      brakeBoost;
    const shakeX =
      (Math.sin(this.elapsed * 37.0) + 0.5 * Math.cos(this.elapsed * 61.0)) * shakeAmp;
    const shakeY =
      (Math.cos(this.elapsed * 43.0) + 0.4 * Math.sin(this.elapsed * 73.0)) * shakeAmp * 0.85;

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

    if (this.cameraMode === 'cockpit') {
      _desiredCamPos
        .copy(lead.position)
        .addScaledVector(_worldUp, 2.72 + shakeY)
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
        // Platform view right beside the open PSD & Car 1 doorway
        const st = this.world.stations[this.currentStationIdx];
        _desiredCamPos.set(-4.35, 2.45, -13.2);
        st.group.localToWorld(_desiredCamPos);
        _desiredLook.copy(cabin.position).addScaledVector(_worldUp, 2.05);
        this.camera.position.lerp(_desiredCamPos, damp);
        _currentLook.lerp(_desiredLook, damp);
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
    if (!force && now - this.lastHudEmit < 95) return; // <= 10Hz React updates
    this.lastHudEmit = now;

    const line = LINES[this.lineId];
    const u = Math.min(1, Math.max(0, this.physics.distanceM / this.world.totalLengthM));
    const speedLimitKmh = getSpeedLimitAtT(line, u);
    const nextSt = this.world.stations[this.nextStationIdx] ?? this.world.stations[this.world.stations.length - 1];
    const align = evaluateStopAlignment(this.physics.distanceM, nextSt.distanceM);
    const speedKmh = mpsToKmh(this.physics.speedMps);
    const distanceToNextM = nextSt.distanceM - this.physics.distanceM;
    const reduceSpeedWarning =
      this.mode !== 'passenger' &&
      (speedKmh > speedLimitKmh + 2 || (distanceToNextM > 8 && distanceToNextM < 165 && speedKmh > 35));
    const countdownSec =
      this.passengerStopTimer !== null ? Math.ceil(Math.max(0, this.passengerStopTimer)) : null;

    this.callbacks.onHudUpdate({
      speedKmh,
      speedLimitKmh,
      throttle: this.physics.throttle,
      brake: this.physics.brake,
      emergencyBrake: this.physics.emergencyBrake,
      distanceAlongM: this.physics.distanceM,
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
      totalStops: this.world.stations.length - 1,
      passengerCount: this.passengerCount,
      boardingStatus: this.boardingStatus,
      doorCloseCountdownSec: countdownSec,
      exitedCount: this.exitedCount,
      boardedCount: this.boardedCount,
      reduceSpeedWarning,
    });
  }

  private stepSimulation(dt: number): void {
    if (!this.world || !this.rig) return;
    const line = LINES[this.lineId];

    // Gentle train cruise on Title screen showcase
    if (this.phase === 'title') {
      const titleDist = 140 + ((this.elapsed * 14) % (this.world.totalLengthM - 280));
      this.positionTrainOnSpline(titleDist);
      this.world.updateWorld(dt, this.elapsed, WEATHER_PRESETS[this.weather].isRain, this.rig.cars[0].position);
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

    // Keyboard throttle / brake input (smooth ramp)
    const wantAccel = this.keys.has('KeyW') || this.keys.has('ArrowUp');
    const wantBrake = this.keys.has('KeyS') || this.keys.has('ArrowDown');
    const useAutoPilot =
      this.toggles.autoPilot || (this.mode === 'passenger' && this.passengerBoarded);

    const u = this.physics.distanceM / this.world.totalLengthM;
    const speedLimitKmh = getSpeedLimitAtT(line, u);
    const nextSt = this.world.stations[this.nextStationIdx];

    if (useAutoPilot && nextSt && !this.finalReport) {
      // Bilingual approach announcement inside Passenger Mode when approaching within 140m
      const distRem = nextSt.distanceM - this.physics.distanceM;
      if (
        this.mode === 'passenger' &&
        distRem > 18 &&
        distRem < 140 &&
        !this.approachAnnouncedStations.has(this.nextStationIdx)
      ) {
        this.approachAnnouncedStations.add(this.nextStationIdx);
        const curSt = this.world.stations[this.currentStationIdx] ?? this.world.stations[0];
        this.announcementText = `Approaching ${nextSt.def.name}. From ${curSt.def.name} to ${line.destination}.`;
        this.announcementBangla = `পরবর্তী স্টেশন ${nextSt.def.bangla} · গন্তব্য ${line.destination}`;
        this.audio.announceStation(
          this.announcementText,
          this.announcementBangla,
          this.toggles.bilingualAnnouncements
        );
        this.emitHud(true);
      }

      if (this.pendingStationAdvance) {
        // Hold brakes firmly while doors finish closing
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

      // Automatic stop cycle: stop -> open doors -> hold 12s countdown -> close doors -> depart!
      if (
        Math.abs(distRem) < 2.2 &&
        this.physics.speedMps < 0.2 &&
        !this.passengerStopCompletedStations.has(this.nextStationIdx)
      ) {
        if (this.mode === 'passenger') {
          if (this.doors.state === 'closed' && this.passengerStopTimer === null && !this.pendingStationAdvance) {
            this.toggleDoorsAction();
            this.passengerStopTimer = 12.0;
            this.lastCountdownSecEmitted = 12;
            const curSt = this.world.stations[this.currentStationIdx] ?? this.world.stations[0];
            this.announcementText = `Now arriving at ${nextSt.def.name} (from ${curSt.def.name}). Final destination: ${line.destination}.`;
            this.announcementBangla = `এখন ${nextSt.def.bangla} স্টেশনে পৌঁছেছে। দরজা ১২ সেকেন্ড খোলা থাকবে।`;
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
        } else if (this.doors.state === 'closed' && !this.scoredStationIndices.has(this.nextStationIdx)) {
          this.toggleDoorsAction();
        }
      }
    } else if (this.mode !== 'passenger') {
      if (wantAccel) {
        this.physics.emergencyBrake = false;
        this.physics.throttle = Math.min(1, this.physics.throttle + dt * 1.15);
        this.physics.brake = Math.max(0, this.physics.brake - dt * 2.2);
      } else if (wantBrake) {
        this.physics.throttle = Math.max(0, this.physics.throttle - dt * 2.0);
        this.physics.brake = Math.min(1, this.physics.brake + dt * 1.5);
      }
    }

    this.physics = stepTrainPhysics(this.physics, dt, {
      totalLengthM: this.world.totalLengthM,
      maxSpeedKmh: line.maxSpeedKmh,
      speedLimitKmh,
      doorsBlockingMotion: areDoorsBlockingMotion(this.doors),
      trackCurvature: 0,
      upgrades: this.upgrades,
    });

    // Advance Passenger Mode to next leg once doors fully close after the 12-second stop
    if (this.pendingStationAdvance && this.doors.state === 'closed') {
      this.pendingStationAdvance = false;
      this.lastBoardingStationIdx = -1;
      this.checkStationStopEvaluation();
      this.emitHud(true);
    }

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

    // Update physical cockpit throttle lever & animated rain wiper
    this.rig.cockpitLever.rotation.x = -(this.physics.throttle - this.physics.brake) * 0.55;
    if (this.wipersOn || WEATHER_PRESETS[this.weather].isRain) {
      this.rig.wiperGroup.rotation.z = Math.sin(this.elapsed * 3.8) * 0.72 - 0.1;
    } else {
      this.rig.wiperGroup.rotation.z = -1.32;
    }

    // Update cockpit MFD canvas texture at ~12Hz when in cockpit
    const now = performance.now();
    if (this.cameraMode === 'cockpit' && now - this.lastDashDraw > 80) {
      this.lastDashDraw = now;
      drawCockpitDashboard(
        this.rig.cockpitDashCtx,
        mpsToKmh(this.physics.speedMps),
        speedLimitKmh,
        this.physics.throttle,
        this.physics.brake,
        u,
        this.doors.progress > 0.05,
        line.colorHex,
        nextSt?.def.name ?? line.destination,
        line.stations
      );
      this.rig.cockpitDashTexture.needsUpdate = true;
    }

    // Update train placement, keep shadow frustum centered around active train
    this.positionTrainOnSpline(this.physics.distanceM);
    const lp = this.rig.cars[0].position;
    this.sunLight.position.set(lp.x + 120, 180, lp.z + 90);
    this.sunLight.target.position.set(lp.x, 0, lp.z);

    this.world.updateWorld(dt, this.elapsed, WEATHER_PRESETS[this.weather].isRain && this.toggles.rainWeatherEffects, lp);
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
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    this.elapsed += dt;

    this.stepSimulation(dt);
    this.renderer.render(this.scene, this.camera);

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
      } else if (e.code === 'KeyR') {
        e.preventDefault();
        this.resetView();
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
  };

  private onPointerDown = (e: PointerEvent): void => {
    this.audio.unlock();
    if (this.phase !== 'playing') return;
    if (this.cameraMode !== 'cockpit' && this.cameraMode !== 'passenger') return;
    this.isDragging = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.isDragging) return;
    if (this.cameraMode !== 'cockpit' && this.cameraMode !== 'passenger') return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    // Unbounded smooth 360° yaw & clamped vertical pitch (-60° to +70°)
    this.lookYaw += dx * 0.006;
    this.lookPitch = Math.max(-1.047, Math.min(1.222, this.lookPitch - dy * 0.005));
  };

  private onPointerUp = (): void => {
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
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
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
    el.removeEventListener('wheel', this.onWheel);

    this.orbitControls.dispose();
    this.audio.dispose();
    this.speedLineGeo.dispose();
    this.speedLineMat.dispose();
    this.world?.dispose();
    this.rig?.dispose();
    this.envTex.dispose();
    this.pmrem.dispose();
    this.renderer.dispose();
    if (el.parentNode) el.parentNode.removeChild(el);
  }
}
