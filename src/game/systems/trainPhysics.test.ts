import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import {
  createInitialPhysicsState,
  stepTrainPhysics,
  evaluateStopAlignment,
  computeAutoPilotControls,
  mpsToKmh,
  kmhToMps,
} from './trainPhysics';
import {
  createInitialDoorState,
  toggleDoors,
  stepDoorState,
  areDoorsBlockingMotion,
} from './doorManager';
import {
  createDefaultEconomy,
  topUpSmartCard,
  tapInSmartCard,
  purchaseLivery,
  purchaseUpgrade,
  tradeCollectible,
  buyPass,
} from './economy';
import { computeStopReport } from './scoring';
import { calculateFare, calculatePassengerFare, LINES, getSpeedLimitAtT } from '../data/routes';
import { StationAlignedRouteCurve } from '../world/chattogramWorld';
import { roundPolyline } from '../world/roundPolyline';
import {
  advanceTrafficDistance,
  createRouteSectionLookup,
  getLeftLanePosition,
  isTrafficMoveClear,
} from '../world/streetLife';
import * as THREE from 'three';

test('street traffic uses the left lane and wraps safely on OSM road paths', () => {
  const center = new THREE.Vector2(0, 0);
  const tangent = new THREE.Vector2(0, 1);
  const forward = getLeftLanePosition(center, tangent, 8, 1);
  const reverse = getLeftLanePosition(center, tangent, 8, -1);
  assert.ok(forward.x > 0);
  assert.ok(reverse.x < 0);
  assert.ok(forward.distanceTo(reverse) >= 3);
  assert.equal(advanceTrafficDistance(98, 5, 100), 3);
});

test('street traffic rejects moves that would overlap a vehicle ahead', () => {
  const blocker = new THREE.Vector2(0, 0);
  assert.equal(isTrafficMoveClear(new THREE.Vector2(8, 0), [blocker], 7), true);
  assert.equal(isTrafficMoveClear(new THREE.Vector2(6, 0), [blocker], 7), false);
});

test('OSM traffic sections use station-aligned route progress', () => {
  for (const line of Object.values(LINES)) {
    const sectionAt = createRouteSectionLookup(line);
    for (const station of line.stations) {
      const point = new THREE.Vector2(
        (station.mapPosition[0] - 91.8) * 111_320 * Math.cos((22.35 * Math.PI) / 180),
        -(station.mapPosition[1] - 22.35) * 111_320
      );
      assert.equal(sectionAt(point), Math.floor(station.t * 10));
    }
  }
});

test('monorail accelerates under throttle and obeys max speed cap', () => {
  let state = createInitialPhysicsState(0);
  state.throttle = 1;
  state.brake = 0;

  for (let i = 0; i < 600; i++) {
    state = stepTrainPhysics(state, 0.05, {
      totalLengthM: 2000,
      maxSpeedKmh: 80,
      speedLimitKmh: 80,
      doorsBlockingMotion: false,
    });
  }

  assert.ok(state.distanceM > 200, 'train should travel forward substantially');
  assert.ok(mpsToKmh(state.speedMps) <= 80.01, 'speed should not exceed max cap');
});

test('emergency brake decelerates faster than service brake', () => {
  let sService = createInitialPhysicsState(100);
  sService.speedMps = kmhToMps(60);
  sService.throttle = 0;
  sService.brake = 0.8;

  let sEmergency = { ...sService, emergencyBrake: true };

  for (let i = 0; i < 40; i++) {
    sService = stepTrainPhysics(sService, 0.05, {
      totalLengthM: 2000,
      maxSpeedKmh: 80,
      speedLimitKmh: 80,
      doorsBlockingMotion: false,
    });
    sEmergency = stepTrainPhysics(sEmergency, 0.05, {
      totalLengthM: 2000,
      maxSpeedKmh: 80,
      speedLimitKmh: 80,
      doorsBlockingMotion: false,
    });
  }

  assert.ok(sEmergency.speedMps < sService.speedMps, 'emergency brake stops faster');
  assert.ok(sEmergency.comfortPenalty > 0, 'emergency braking reduces ride comfort');
});

test('stop alignment validator enforces ±1.5m perfect marker window', () => {
  const perfect = evaluateStopAlignment(501.2, 500);
  assert.equal(perfect.isPerfect, true);
  assert.equal(perfect.label, 'Perfect Stop');

  const good = evaluateStopAlignment(496.5, 500);
  assert.equal(good.isPerfect, false);
  assert.equal(good.inStationZone, true);
  assert.equal(good.label, 'Good Stop');

  const miss = evaluateStopAlignment(470, 500);
  assert.equal(miss.inStationZone, false);
});

test('doors safety lock prevents opening while moving and blocks motion when open', () => {
  const initial = createInitialDoorState();
  const blocked = toggleDoors(initial, 5.0, true);
  assert.equal(blocked.state, 'closed');
  assert.equal(blocked.lastActionWarning, true);

  let opening = toggleDoors(initial, 0.0, true);
  assert.equal(opening.state, 'opening');
  assert.equal(areDoorsBlockingMotion(opening), true);

  for (let i = 0; i < 40; i++) {
    opening = stepDoorState(opening, 0.05);
  }
  assert.equal(opening.state, 'open');
  assert.equal(opening.progress, 1);

  let train = createInitialPhysicsState(100);
  train.throttle = 1;
  train.brake = 0;
  train = stepTrainPhysics(train, 0.05, {
    totalLengthM: 2000,
    maxSpeedKmh: 80,
    speedLimitKmh: 80,
    doorsBlockingMotion: areDoorsBlockingMotion(opening),
  });
  assert.equal(train.speedMps, 0);
});

test('autopilot reaches target station accurately', () => {
  let state = createInitialPhysicsState(0);
  const targetM = 300;
  for (let i = 0; i < 1600; i++) {
    const ap = computeAutoPilotControls(state.distanceM, state.speedMps, targetM, 65);
    state.throttle = ap.throttle;
    state.brake = ap.brake;
    state = stepTrainPhysics(state, 0.05, {
      totalLengthM: 1000,
      maxSpeedKmh: 80,
      speedLimitKmh: 65,
      doorsBlockingMotion: false,
    });
    if (Math.abs(targetM - state.distanceM) < 1.2 && state.speedMps < 0.15) break;
  }
  assert.ok(Math.abs(targetM - state.distanceM) <= 1.8, `expected near 300m, got ${state.distanceM}`);
});

test('economy smart card top-up, pass, livery, upgrade, and trading work properly', () => {
  let eco = createDefaultEconomy();
  eco = topUpSmartCard(eco, 100);
  assert.equal(eco.walletBdt, 300);
  assert.equal(eco.smartCardBalance, 350);

  const tapRes = tapInSmartCard(eco, 'bahaddarhat', 30);
  assert.equal(tapRes.ok, true);
  assert.equal(tapRes.charged, 30);
  eco = tapRes.next;
  assert.equal(eco.smartCardBalance, 320);

  const passRes = buyPass(eco, 'day');
  assert.equal(passRes.ok, true);
  assert.equal(passRes.cost, 90);
  eco = passRes.next;

  const livRes = purchaseLivery(eco, 'port-blue');
  assert.equal(livRes.ok, true);
  eco = livRes.next;
  assert.equal(eco.equippedLiveryId, 'port-blue');

  const tradeBuy = tradeCollectible(eco, 'badge-tigerpass', 'buy', 50);
  assert.equal(tradeBuy.ok, true);
  eco = tradeBuy.next;
  assert.equal(eco.collectibles['badge-tigerpass'], 1);

  const upgFail = purchaseUpgrade(eco, 'brake-2'); // costs 480, wallet is 0
  assert.equal(upgFail.ok, false);
});

test('scoring computes S grade for accurate comfortable on-time stop', () => {
  const report = computeStopReport({
    stationName: 'Chawkbazar',
    stationBangla: 'চকবাজার',
    stopOffsetM: 0.4,
    elapsedSec: 40,
    targetSec: 45,
    speedViolationSec: 0,
    comfortPenalty: 0,
    peakActive: true,
  });
  assert.equal(report.grade, 'S');
  assert.equal(report.peakMultiplier, 1.5);
  assert.ok(report.satisfaction >= 95);
});

test('routes provide valid bilingual stations, fares, and speed limits', () => {
  assert.equal(LINES.line1.stations.length, 6);
  assert.ok(calculateFare('line1', 0, 3) > calculateFare('line1', 0, 1));
  assert.equal(calculatePassengerFare(0, 0), 0);
  assert.equal(calculatePassengerFare(0, 1), 30);
  assert.equal(calculatePassengerFare(0, 3), 50);
  assert.equal(calculatePassengerFare(4, 1), 50);
  const approachLimit = getSpeedLimitAtT(LINES.line1, LINES.line1.stations[1].t);
  assert.equal(approachLimit, LINES.line1.stations[1].approachSpeedKmh);
});

test('every route station has an OSM map position on its geographic route', () => {
  for (const line of Object.values(LINES)) {
    assert.ok(line.mapRoute.length >= line.stations.length);
    for (const station of line.stations) {
      const [longitude, latitude] = station.mapPosition;
      assert.ok(longitude >= 91.6 && longitude <= 92.0);
      assert.ok(latitude >= 22.2 && latitude <= 22.5);
      assert.ok(
        line.mapRoute.some(([routeLongitude, routeLatitude]) =>
          routeLongitude === longitude && routeLatitude === latitude
        ),
        `${line.code} route should pass through ${station.name}`
      );
    }
  }
});

test('OSM route curves place every station at its existing stop distance', () => {
  for (const line of Object.values(LINES)) {
    const legacyCurve = new THREE.CatmullRomCurve3(
      line.waypoints.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
      false,
      'catmullrom',
      0.4
    );
    const routeCurve = new StationAlignedRouteCurve(line, legacyCurve.getLength());
    assert.equal(routeCurve.getLength(), legacyCurve.getLength());

    for (const station of line.stations) {
      const [longitude, latitude] = station.mapPosition;
      const expected = new THREE.Vector3(
        (longitude - 91.8) * 111_320 * Math.cos((22.35 * Math.PI) / 180),
        9.5,
        -(latitude - 22.35) * 111_320
      );
      assert.ok(
        routeCurve.getPointAt(station.t).distanceTo(expected) < 0.05,
        `${line.code} ${station.name} should remain at t=${station.t}`
      );
      const before = routeCurve.getTangentAtWorldOffset(station.t * legacyCurve.getLength(), -0.5);
      const after = routeCurve.getTangentAtWorldOffset(station.t * legacyCurve.getLength(), 0.5);
      assert.ok(
        before.dot(after) > 0.999,
        `${line.code} ${station.name} should be on a straight approach`
      );
    }
  }
});

test('all coaches stay one physical car spacing apart in either travel direction', () => {
  for (const line of Object.values(LINES)) {
    const totalLength = new THREE.CatmullRomCurve3(
      line.waypoints.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
      false,
      'catmullrom',
      0.4
    ).getLength();
    const curve = new StationAlignedRouteCurve(line, totalLength);

    for (const station of line.stations) {
      const leadDistance = station.t * totalLength;
      for (const direction of [-1, 1]) {
        const cars = Array.from({ length: 4 }, (_, index) =>
          curve.getPointAtWorldOffset(leadDistance, direction * index * 13)
        );
        for (let index = 1; index < cars.length; index += 1) {
          assert.ok(
            Math.abs(cars[index - 1].distanceTo(cars[index]) - 13) < 0.15,
            `${line.code} ${station.name}: adjacent coaches should stay connected`
          );
        }
      }
    }
  }
});

test('sharp track corners are filleted with an approximately 80m minimum radius', () => {
  const points = roundPolyline(
    [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(200, 0),
      new THREE.Vector2(200, 200),
    ],
    80,
    4
  );
  const radii: number[] = [];
  for (let index = 1; index < points.length - 1; index += 1) {
    const a = points[index - 1];
    const b = points[index];
    const c = points[index + 1];
    const ab = a.distanceTo(b);
    const bc = b.distanceTo(c);
    const ca = c.distanceTo(a);
    const doubleArea = Math.abs(
      (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
    );
    if (doubleArea > 1e-6) radii.push((ab * bc * ca) / (2 * doubleArea));
  }
  assert.ok(radii.length > 0);
  assert.ok(Math.min(...radii) >= 79, 'rounded turn should not be tighter than about 80m');
});

test('each line OSM section download stays below 2 MB', () => {
  const manifestUrl = new URL('../../../public/data/manifest.json', import.meta.url);
  const manifest = JSON.parse(readFileSync(manifestUrl, 'utf8')) as {
    attribution: string;
    lines: Record<string, { bytes: number; sections: { id: number; bytes: number }[] }>;
  };
  const manifestBytes = statSync(manifestUrl).size;
  assert.equal(manifest.attribution, '© OpenStreetMap contributors');

  for (const [lineId, lineData] of Object.entries(manifest.lines)) {
    let actualBytes = 0;
    for (const section of lineData.sections) {
      const sectionUrl = new URL(
        `../../../public/data/sections/${lineId}/${section.id}.json`,
        import.meta.url
      );
      const bytes = statSync(sectionUrl).size;
      assert.equal(bytes, section.bytes);
      actualBytes += bytes;
    }
    assert.equal(actualBytes, lineData.bytes);
    assert.ok(actualBytes + manifestBytes < 2_000_000, `${lineId} exceeds the 2 MB download budget`);
  }
});

test('reverse caps at 15 km/h, stops at line start, and is blocked when doors open', () => {
  let state = createInitialPhysicsState(50);
  state.direction = -1;
  state.throttle = 1;
  state.brake = 0;

  // Blocked when doors open
  const blocked = stepTrainPhysics(state, 0.05, {
    totalLengthM: 1000,
    minDistanceM: 0,
    maxSpeedKmh: 80,
    speedLimitKmh: 50,
    doorsBlockingMotion: true,
  });
  assert.equal(blocked.distanceM, 50);
  assert.equal(blocked.speedMps, 0);

  // Accelerate in reverse: caps at 15 km/h
  for (let i = 0; i < 160; i++) {
    state = stepTrainPhysics(state, 0.05, {
      totalLengthM: 1000,
      minDistanceM: 0,
      maxSpeedKmh: 80,
      speedLimitKmh: 50,
      doorsBlockingMotion: false,
    });
  }
  assert.ok(state.distanceM < 50, 'train should move backward in reverse');
  assert.ok(mpsToKmh(state.speedMps) <= 15.01, `reverse speed exceeded 15 km/h: ${mpsToKmh(state.speedMps)}`);

  // Keep reversing until hitting line start: clamps strictly at minDistanceM
  for (let i = 0; i < 400; i++) {
    state = stepTrainPhysics(state, 0.05, {
      totalLengthM: 1000,
      minDistanceM: 10,
      maxSpeedKmh: 80,
      speedLimitKmh: 50,
      doorsBlockingMotion: false,
    });
  }
  assert.equal(state.distanceM, 10);
  assert.equal(state.speedMps, 0);
});
