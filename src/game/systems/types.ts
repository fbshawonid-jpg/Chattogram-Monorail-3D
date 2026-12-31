export type LineId = 'line1' | 'line2' | 'line3';

export type GameMode = 'driver' | 'passenger' | 'training';

export type AppPhase = 'title' | 'playing' | 'paused' | 'gameover';

export type CameraMode = 'cockpit' | 'chase' | 'passenger' | 'orbit';

export type WeatherMode = 'afternoon' | 'cloudy' | 'morning-fog' | 'sunset' | 'night' | 'rain';

export type TicketType = 'single' | 'day' | 'monthly';

export type DoorState = 'closed' | 'opening' | 'open' | 'closing';

export type GraphicsQuality = 'auto' | 'low' | 'medium' | 'high';

export interface StationDef {
  id: string;
  name: string;
  bangla: string;
  /** Distance along the 3D corridor spline (0..1) */
  t: number;
  /** Display kilometer marker from origin */
  km: number;
  /** Speed limit approaching this station (km/h) */
  approachSpeedKmh: number;
  /** Whether Karnaphuli River vista is prominent here */
  riverView?: boolean;
  /** Whether Airport landmark is adjacent */
  isAirport?: boolean;
  /** Whether this is an interchange hub */
  interchange?: LineId[];
  /** Legacy place-search phrase from the original station definition */
  mapQuery: string;
  /** [longitude, latitude] representative location from OpenStreetMap */
  mapPosition: [number, number];
  /** OSM feature used as the location reference, if confirmed */
  osmMatch: string | null;
  /** Short note about OSM location confidence */
  mapNote: string;
  /** Short architectural/district note */
  landmark: string;
}

export interface LineDef {
  id: LineId;
  code: string;
  name: string;
  colorHex: string;
  lengthKm: number;
  origin: string;
  destination: string;
  baseFare: number;
  maxSpeedKmh: number;
  stations: StationDef[];
  /** Legacy geometry retained to preserve the existing playable line distance. */
  waypoints: [number, number, number][];
  /** Geographic route centerline [longitude, latitude] for the network map */
  mapRoute: [number, number][];
}

export interface FeatureToggles {
  stoppingZoneMarker: boolean;
  brakingDistanceIndicator: boolean;
  speedLimitHud: boolean;
  doorSyncSafetyLock: boolean;
  bilingualAnnouncements: boolean;
  autoPilot: boolean;
  smartCardSystem: boolean;
  tripRevenueXp: boolean;
  peakHourMultiplier: boolean;
  dynamicShadows: boolean;
  rainWeatherEffects: boolean;
  bloom: boolean;
  cameraShake: boolean;
  graphicsQuality: GraphicsQuality;
}

export interface TrainLivery {
  id: string;
  name: string;
  price: number;
  bodyHex: string;
  primaryHex: string;
  accentHex: string;
  visorHex: string;
  seatHex: string;
  description: string;
}

export interface UpgradeItem {
  id: string;
  name: string;
  price: number;
  category: 'motor' | 'brake' | 'audio';
  bonusText: string;
  value: number;
}

export interface CollectibleItem {
  id: string;
  name: string;
  bangla: string;
  basePrice: number;
  rarity: 'Common' | 'Rare' | 'Commemorative';
  lineId: LineId;
}

export interface EconomyState {
  walletBdt: number;
  smartCardBalance: number;
  xp: number;
  tripsCompleted: number;
  bestScore: number;
  activeTicket: TicketType;
  hasDayPass: boolean;
  hasMonthlyPass: boolean;
  tappedIn: boolean;
  tapInStationId: string | null;
  ownedLiveries: string[];
  equippedLiveryId: string;
  ownedUpgrades: string[];
  collectibles: Record<string, number>;
}

export interface StopScoreReport {
  stationName: string;
  stationBangla: string;
  stopOffsetM: number;
  alignmentScore: number;
  onTimeScore: number;
  speedComplianceScore: number;
  comfortScore: number;
  satisfaction: number;
  grade: 'S' | 'A' | 'B' | 'C' | 'D';
  creditsEarned: number;
  xpEarned: number;
  peakMultiplier: number;
  badgeUnlocked: string | null;
}

export interface HudSnapshot {
  speedKmh: number;
  speedLimitKmh: number;
  throttle: number;
  brake: number;
  emergencyBrake: boolean;
  distanceAlongM: number;
  totalLengthM: number;
  currentStationIndex: number;
  nextStationIndex: number;
  distanceToNextM: number;
  atStation: boolean;
  alignedPerfectly: boolean;
  stopOffsetM: number;
  doorState: DoorState;
  doorProgress: number;
  doorLockedWarning: boolean;
  headlightsOn: boolean;
  wipersOn: boolean;
  cameraMode: CameraMode;
  tripElapsedSec: number;
  scheduleTargetSec: number;
  speedViolations: number;
  comfortPenalty: number;
  announcementText: string;
  announcementBangla: string;
  trainingStep: number;
  passengerBoarded: boolean;
  passengerTappedIn: boolean;
  passengerArrived: boolean;
  tripComplete: boolean;
  finalReport: StopScoreReport | null;
  peakActive: boolean;
  stopsCompleted: number;
  totalStops: number;
  passengerCount: number;
  boardingStatus: 'idle' | 'boarding' | 'alighting' | 'complete';
  doorCloseCountdownSec: number | null;
  exitedCount: number;
  boardedCount: number;
  reduceSpeedWarning: boolean;
  passengerStage: PassengerStage;
  passengerScenario: 'waiting' | 'approaching' | null;
  passengerArrivalCountdownSec: number | null;
  passengerBoardCountdownSec: number | null;
  passengerActiveTicket: PassengerTicket | null;
  passengerTravelDir: 1 | -1;
  reversing: boolean;
  brakeEngaged: boolean;
  closeDoorsWarning: boolean;
}

export type PassengerStage =
  | 'booking'
  | 'confirmed'
  | 'platform_waiting'
  | 'platform_ready'
  | 'boarding_countdown'
  | 'riding'
  | 'arrived_destination'
  | 'trip_complete';

export interface PassengerTicket {
  id: string;
  lineId: LineId;
  fromIdx: number;
  toIdx: number;
  fromName: string;
  fromBangla: string;
  toName: string;
  toBangla: string;
  farePaid: number;
  stops: number;
}

export const DEFAULT_TOGGLES: FeatureToggles = {
  stoppingZoneMarker: true,
  brakingDistanceIndicator: true,
  speedLimitHud: true,
  doorSyncSafetyLock: true,
  bilingualAnnouncements: true,
  autoPilot: false,
  smartCardSystem: true,
  tripRevenueXp: true,
  peakHourMultiplier: true,
  dynamicShadows: true,
  rainWeatherEffects: true,
  bloom: true,
  cameraShake: false,
  graphicsQuality: 'auto',
};
