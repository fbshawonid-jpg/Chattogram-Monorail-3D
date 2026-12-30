import * as THREE from 'three';

/**
 * Procedural CanvasTexture generators — zero external files / 404s.
 * Color textures use SRGBColorSpace and anisotropic filtering.
 */
export function createConcreteTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#cfc9bc';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle weathered concrete grain
  for (let i = 0; i < 2400; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const v = 188 + Math.floor((Math.random() - 0.5) * 32);
    ctx.fillStyle = `rgba(${v},${v - 4},${v - 12},0.35)`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Expansion joints
  ctx.strokeStyle = 'rgba(110,104,95,0.45)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 128);
  ctx.lineTo(256, 128);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(245,242,235,0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, 130);
  ctx.lineTo(256, 130);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 1);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createRoadAsphaltTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Asphalt base
  ctx.fillStyle = '#4f565d';
  ctx.fillRect(0, 0, 512, 512);

  // Grain
  for (let i = 0; i < 4500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const s = 68 + Math.floor((Math.random() - 0.5) * 28);
    ctx.fillStyle = `rgba(${s},${s + 4},${s + 8},0.4)`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Center median concrete curb (black & white Chattogram road stripe)
  ctx.fillStyle = '#2d3338';
  ctx.fillRect(242, 0, 28, 512);
  for (let y = 0; y < 512; y += 64) {
    ctx.fillStyle = y % 128 === 0 ? '#f0f2f2' : '#1e2226';
    ctx.fillRect(236, y, 8, 64);
    ctx.fillRect(268, y, 8, 64);
  }

  // Outer lane dashed markings
  ctx.fillStyle = 'rgba(244,247,248,0.82)';
  for (let y = 16; y < 512; y += 64) {
    ctx.fillRect(88, y, 6, 36);
    ctx.fillRect(166, y, 6, 36);
    ctx.fillRect(340, y, 6, 36);
    ctx.fillRect(418, y, 6, 36);
  }

  // Solid shoulder lines
  ctx.fillStyle = 'rgba(244,247,248,0.9)';
  ctx.fillRect(14, 0, 6, 512);
  ctx.fillRect(492, 0, 6, 512);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 1);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createBuildingFacadeTexture(
  windowLit = false,
  maxAnisotropy = 4
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#e8e4dc';
  ctx.fillRect(0, 0, 256, 512);

  // Subtle floor slab lines
  const rows = 10;
  const cols = 4;
  const cellW = 256 / cols;
  const cellH = 512 / rows;

  for (let r = 0; r < rows; r++) {
    ctx.fillStyle = 'rgba(130,125,118,0.28)';
    ctx.fillRect(0, r * cellH, 256, 5);

    for (let c = 0; c < cols; c++) {
      const wx = c * cellW + 10;
      const wy = r * cellH + 12;
      const ww = cellW - 20;
      const wh = cellH - 22;

      // Recessed balcony / window frame
      ctx.fillStyle = 'rgba(70,78,86,0.35)';
      ctx.fillRect(wx - 2, wy - 2, ww + 4, wh + 4);

      if (windowLit && Math.random() > 0.35) {
        ctx.fillStyle = Math.random() > 0.25 ? '#ffe399' : '#c7ecff';
      } else {
        ctx.fillStyle = '#405669';
      }
      ctx.fillRect(wx, wy, ww, wh);

      // Mullion cross
      ctx.fillStyle = 'rgba(232,228,220,0.45)';
      ctx.fillRect(wx + ww / 2 - 1, wy, 2, wh);
      ctx.fillRect(wx, wy + wh * 0.55, ww, 2);

      // Balcony railing bar
      ctx.fillStyle = 'rgba(195,190,182,0.75)';
      ctx.fillRect(wx - 2, wy + wh - 6, ww + 4, 6);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createStationSignTexture(
  englishName: string,
  banglaName: string,
  lineHex: string,
  maxAnisotropy = 4
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;

  // Deep teal top panel matching reference #4
  ctx.fillStyle = lineHex;
  ctx.fillRect(0, 0, 512, 92);

  // Clean crisp white lower band for Bangla script
  ctx.fillStyle = '#f4f7f8';
  ctx.fillRect(0, 92, 512, 68);

  // Thin crimson bottom accent rule
  ctx.fillStyle = '#c63a3a';
  ctx.fillRect(0, 152, 512, 8);

  // English label
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 44px Outfit, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(englishName.toUpperCase(), 256, 48);

  // Bangla label
  ctx.fillStyle = '#12262e';
  ctx.font = '600 32px sans-serif';
  ctx.fillText(banglaName, 256, 124);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/** Deep-teal hanging bilingual platform directional signboard matching reference image 1 */
export function createPlatformSignTexture(
  englishName: string,
  banglaName: string,
  platformNum: 1 | 2,
  lineHex: string,
  maxAnisotropy = 4
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 148;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = lineHex;
  ctx.fillRect(0, 0, 768, 148);

  // Subtle top/bottom highlight border
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(0, 0, 768, 6);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(0, 140, 768, 8);

  // Left: Station name (Bangla + English)
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = '700 38px sans-serif';
  ctx.fillText(banglaName, 28, 54);
  ctx.font = '700 28px Outfit, sans-serif';
  ctx.fillText(englishName.toUpperCase(), 28, 104);

  // Center vertical divider
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.fillRect(420, 24, 3, 100);

  // Right: Platform label
  const platBn = platformNum === 1 ? 'প্ল্যাটফর্ম ১' : 'প্ল্যাটফর্ম ২';
  ctx.font = '700 36px sans-serif';
  ctx.fillText(platBn, 448, 54);
  ctx.font = '700 28px Outfit, sans-serif';
  ctx.fillText(`PLATFORM ${platformNum}`, 448, 104);

  // Right arrow icon
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(676, 74);
  ctx.lineTo(732, 74);
  ctx.moveTo(708, 50);
  ctx.lineTo(734, 74);
  ctx.lineTo(708, 98);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/** Crisp white hanging "বাহির | WAY OUT" exit signboard matching reference image 1 */
export function createWayOutSignTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f2f4f5';
  ctx.fillRect(0, 0, 384, 128);
  ctx.strokeStyle = '#2a353c';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 376, 120);

  ctx.fillStyle = '#182228';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 40px sans-serif';
  ctx.fillText('বাহির', 132, 48);
  ctx.font = '700 30px Outfit, sans-serif';
  ctx.fillText('WAY OUT', 132, 92);

  // Exit box arrow icon
  ctx.fillStyle = '#182228';
  ctx.fillRect(268, 22, 84, 84);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(290, 84);
  ctx.lineTo(330, 44);
  ctx.moveTo(302, 44);
  ctx.lineTo(330, 44);
  ctx.lineTo(330, 72);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/** Dark suspended LED Arrival Board with amber text matching reference image 1 */
export function createLedArrivalBoardTexture(
  platformNum: 1 | 2,
  dest1: string,
  dest2: string,
  maxAnisotropy = 4
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#15191d';
  ctx.fillRect(0, 0, 640, 192);
  ctx.strokeStyle = '#39464f';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 634, 186);

  // Subtle recessed scanline bezel
  ctx.fillStyle = '#0d1013';
  ctx.fillRect(16, 16, 608, 160);

  // Header row
  ctx.fillStyle = '#f2c14e';
  ctx.font = '700 22px JetBrains Mono, monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`PLATFORM ${platformNum}:`, 32, 44);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#73e2a7';
  ctx.fillText(platformNum === 1 ? 'OUTBOUND' : 'INBOUND', 606, 44);

  // Divider hairline
  ctx.fillStyle = '#2d3740';
  ctx.fillRect(28, 66, 584, 3);

  // LED rows
  ctx.textAlign = 'left';
  ctx.font = '700 32px JetBrains Mono, monospace';
  ctx.fillStyle = '#ffbf47';
  ctx.fillText(`1: ${dest1.toUpperCase().slice(0, 14)}`, 32, 102);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffd166';
  ctx.fillText('ARRIVING', 606, 102);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffaa33';
  ctx.fillText(`2: ${dest2.toUpperCase().slice(0, 14)}`, 32, 148);
  ctx.textAlign = 'right';
  ctx.fillText('3 MIN', 606, 148);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/** Exterior concourse facade bilingual fascia sign matching reference image 2 */
export function createConcourseFasciaTexture(
  englishName: string,
  banglaName: string,
  maxAnisotropy = 4
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#eae7e0';
  ctx.fillRect(0, 0, 768, 160);
  ctx.fillStyle = '#0E7C7B';
  ctx.fillRect(0, 0, 768, 10);
  ctx.fillRect(0, 150, 768, 10);

  ctx.fillStyle = '#152026';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 46px sans-serif';
  ctx.fillText(`${banglaName} মনোরেল স্টেশন`, 384, 58);
  ctx.font = '700 32px Outfit, sans-serif';
  ctx.fillText(`${englishName.toUpperCase()} MONORAIL STATION`, 384, 114);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(10,18,22,0.52)');
  grad.addColorStop(0.6, 'rgba(10,18,22,0.2)');
  grad.addColorStop(1, 'rgba(10,18,22,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}

export function createWaterTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#3e8ca8';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 65; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const w = 18 + Math.random() * 34;
    ctx.fillStyle =
      Math.random() > 0.4 ? 'rgba(130,204,225,0.26)' : 'rgba(30,90,118,0.25)';
    ctx.fillRect(x, y, w, 3);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 18);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createPlatformTileTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#dce0e2';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(130,140,146,0.3)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 256; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 256);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(256, i);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 16);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createTerrainGrassTexture(
  maxAnisotropy = 4,
  repeatX = 18,
  repeatY = 18
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#4e6d44';
  ctx.fillRect(0, 0, 256, 256);

  // Soft dappled foliage & tropical earth patches
  for (let i = 0; i < 420; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const r = 6 + Math.random() * 22;
    const pick = Math.random();
    ctx.fillStyle =
      pick < 0.38
        ? 'rgba(56, 86, 46, 0.24)'
        : pick < 0.72
          ? 'rgba(92, 126, 70, 0.2)'
          : 'rgba(116, 108, 78, 0.14)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine grass grain
  for (let i = 0; i < 2200; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const shade = 64 + Math.floor(Math.random() * 44);
    ctx.fillStyle = `rgba(${shade},${shade + 26},${shade - 6},0.22)`;
    ctx.fillRect(x, y, 2, 3);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createCanopyPanelTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#dfe6e9';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle brushed aluminum sheen streaks
  for (let y = 0; y < 256; y += 2) {
    const v = 220 + Math.floor((Math.random() - 0.5) * 14);
    ctx.fillStyle = `rgba(${v},${v + 4},${v + 7},0.25)`;
    ctx.fillRect(0, y, 256, 1);
  }

  // Architectural standing-seam cladding joints
  ctx.strokeStyle = 'rgba(120, 134, 142, 0.35)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 256; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 256);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(256, i);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 10);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createCabinLedStripTexture(
  stations: { name: string }[],
  lineHex: string
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#0d1a21';
  ctx.fillRect(0, 0, 512, 64);
  ctx.fillStyle = lineHex;
  ctx.fillRect(0, 0, 512, 10);

  // Horizontal route spine with station LEDs
  const startX = 40;
  const endX = 472;
  ctx.strokeStyle = lineHex;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(startX, 34);
  ctx.lineTo(endX, 34);
  ctx.stroke();

  const count = Math.max(2, stations.length);
  stations.forEach((st, idx) => {
    const x = startX + ((endX - startX) * idx) / (count - 1);
    ctx.beginPath();
    ctx.arc(x, 34, 6, 0, Math.PI * 2);
    ctx.fillStyle = idx === 0 ? '#34e3b8' : '#e6f4f5';
    ctx.fill();
    ctx.fillStyle = '#d9ecee';
    ctx.font = '600 11px Outfit, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(st.name.split(' ')[0].slice(0, 10), x, 54);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createDestinationSignTexture(
  lineCode: string,
  destination: string
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#081014';
  ctx.fillRect(0, 0, 512, 96);

  ctx.fillStyle = '#0E7C7B';
  ctx.fillRect(10, 14, 78, 68);
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 36px Outfit, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(lineCode, 49, 49);

  ctx.fillStyle = '#ffd166';
  ctx.font = '700 36px JetBrains Mono, monospace';
  ctx.textAlign = 'left';
  ctx.fillText(destination.toUpperCase().slice(0, 18), 104, 49);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCockpitDashboardTexture(): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 300;
  const ctx = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return { canvas, ctx, texture };
}

export function drawCockpitDashboard(
  ctx: CanvasRenderingContext2D,
  speedKmh: number,
  speedLimitKmh: number,
  throttle: number,
  brake: number,
  progress01: number,
  doorOpen: boolean,
  lineHex: string,
  nextStation: string,
  stations: { name: string; t: number }[] = []
): void {
  const W = 1024;
  const H = 300;
  ctx.fillStyle = '#091116';
  ctx.fillRect(0, 0, W, H);

  // Recessed outer bevels for all 3 cockpit monitors
  const panels: [number, number, number, number][] = [
    [16, 16, 316, 268],
    [354, 16, 316, 268],
    [692, 16, 316, 268],
  ];
  for (const [px, py, pw, ph] of panels) {
    ctx.fillStyle = '#0d1a22';
    ctx.fillRect(px, py, pw, ph);
    ctx.strokeStyle = '#2b4754';
    ctx.lineWidth = 4;
    ctx.strokeRect(px, py, pw, ph);
    // Subtle inner top header bar
    ctx.fillStyle = '#132732';
    ctx.fillRect(px + 2, py + 2, pw - 4, 28);
  }

  // ===== LEFT MONITOR: Circular Speedometer + Power Bar + Doors =====
  ctx.fillStyle = '#7ec9d1';
  ctx.font = '700 13px Outfit, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('SPEED & DOORS', 28, 35);

  const cx = 148;
  const cy = 152;
  const radius = 84;
  const startA = Math.PI * 0.78;
  const sweepA = Math.PI * 1.44;
  const maxDial = 100;

  // Dial backing arc
  ctx.beginPath();
  ctx.arc(cx, cy, radius, startA, startA + sweepA);
  ctx.strokeStyle = '#1b313c';
  ctx.lineWidth = 16;
  ctx.stroke();

  // Speed limit amber/red caution arc
  const limRatio = Math.min(speedLimitKmh / maxDial, 1);
  ctx.beginPath();
  ctx.arc(cx, cy, radius, startA + limRatio * sweepA, startA + sweepA);
  ctx.strokeStyle = 'rgba(230, 72, 72, 0.55)';
  ctx.lineWidth = 16;
  ctx.stroke();

  // Active speed glow arc
  const ratio = Math.min(Math.max(speedKmh, 0) / maxDial, 1);
  const overspeed = speedKmh > speedLimitKmh + 3;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, startA, startA + ratio * sweepA);
  ctx.strokeStyle = overspeed ? '#f05252' : '#26d6cd';
  ctx.lineWidth = 16;
  ctx.stroke();

  // Tick marks
  for (let s = 0; s <= 100; s += 10) {
    const a = startA + (s / maxDial) * sweepA;
    const x1 = cx + Math.cos(a) * (radius - 13);
    const y1 = cy + Math.sin(a) * (radius - 13);
    const x2 = cx + Math.cos(a) * (radius - 23);
    const y2 = cy + Math.sin(a) * (radius - 23);
    ctx.strokeStyle = s >= speedLimitKmh ? '#f87171' : '#85a9b5';
    ctx.lineWidth = s % 20 === 0 ? 3 : 1.5;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  // Needle
  const needleA = startA + ratio * sweepA;
  ctx.strokeStyle = '#ff6b57';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(needleA) * (radius - 20), cy + Math.sin(needleA) * (radius - 20));
  ctx.stroke();

  // Digital km/h readout
  ctx.fillStyle = overspeed ? '#ff8b8b' : '#f4f7f8';
  ctx.font = '700 54px JetBrains Mono, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(Math.round(speedKmh).toString(), cx, cy + 16);
  ctx.fillStyle = '#9ac0cb';
  ctx.font = '600 13px sans-serif';
  ctx.fillText('KM/H', cx, cy + 40);

  // Vertical power bar on right side of left monitor
  ctx.fillStyle = '#1b313c';
  ctx.fillRect(264, 68, 42, 138);
  const pwrH = Math.round(138 * Math.min(1, Math.max(0, throttle)));
  ctx.fillStyle = '#22c55e';
  ctx.fillRect(264, 68 + (138 - pwrH), 42, pwrH);
  ctx.strokeStyle = '#365866';
  ctx.lineWidth = 2;
  ctx.strokeRect(264, 68, 42, 138);
  ctx.fillStyle = '#9eddc0';
  ctx.font = '700 12px Outfit, sans-serif';
  ctx.fillText('PWR', 285, 224);

  // Door status indicator bar
  ctx.fillStyle = doorOpen ? '#0E7C7B' : '#1f323b';
  ctx.fillRect(32, 240, 282, 32);
  ctx.fillStyle = doorOpen ? '#ffffff' : '#96b3be';
  ctx.font = '700 14px Outfit, sans-serif';
  ctx.fillText(doorOpen ? 'DOORS OPEN · PSD SYNCED' : 'DOORS LOCKED · READY', 173, 261);

  // ===== CENTER MONITOR: Live Schematic Chattogram Route Map =====
  ctx.textAlign = 'left';
  ctx.fillStyle = '#7ec9d1';
  ctx.font = '700 13px Outfit, sans-serif';
  ctx.fillText('LIVE ROUTE MAP', 366, 35);

  ctx.fillStyle = lineHex;
  ctx.fillRect(366, 54, 292, 34);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 15px Outfit, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`NEXT: ${nextStation.toUpperCase().slice(0, 18)}`, 512, 76);

  // Schematic route line with plotted stations and train dot
  const lineStartX = 392;
  const lineEndX = 632;
  const lineY = 160;
  ctx.strokeStyle = '#24414f';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(lineStartX, lineY);
  ctx.lineTo(lineEndX, lineY);
  ctx.stroke();

  const progX = lineStartX + (lineEndX - lineStartX) * Math.min(1, Math.max(0, progress01));
  ctx.strokeStyle = lineHex;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(lineStartX, lineY);
  ctx.lineTo(progX, lineY);
  ctx.stroke();

  const plotStations =
    stations.length > 0
      ? stations
      : [
          { name: 'Origin', t: 0 },
          { name: nextStation, t: 0.5 },
          { name: 'Term.', t: 1 },
        ];

  plotStations.forEach((st, idx) => {
    const sx = lineStartX + (lineEndX - lineStartX) * Math.min(1, Math.max(0, st.t));
    const passed = progress01 >= st.t - 0.01;
    ctx.beginPath();
    ctx.arc(sx, lineY, idx === 0 || idx === plotStations.length - 1 ? 9 : 6, 0, Math.PI * 2);
    ctx.fillStyle = passed ? '#34e3b8' : '#d5e4e8';
    ctx.fill();
    ctx.strokeStyle = '#091116';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Alternate station labels above/below line to keep crisp readability
    ctx.fillStyle = '#c8dde4';
    ctx.font = '600 10px Outfit, sans-serif';
    ctx.textAlign = 'center';
    const labelY = idx % 2 === 0 ? lineY - 22 : lineY + 26;
    const shortLabel = st.name
      .replace('Shah Amanat Airport', 'Airport')
      .replace('Bashiruzzaman Sq.', 'Bashir. Sq.')
      .replace('Firingi Bazar', 'Firingi')
      .replace('Lalkhan Bazar', 'Lalkhan')
      .slice(0, 12);
    ctx.fillText(shortLabel, sx, labelY);
  });

  // Glowing train progress chevron dot
  ctx.beginPath();
  ctx.arc(progX, lineY, 12, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 224, 102, 0.35)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(progX, lineY, 6, 0, Math.PI * 2);
  ctx.fillStyle = '#fde047';
  ctx.fill();

  ctx.fillStyle = '#9bb7c0';
  ctx.font = '700 16px JetBrains Mono, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`${Math.round(progress01 * 100)}% CORRIDOR COMPLETE`, 512, 248);

  // ===== RIGHT MONITOR: Brake/Traction Telemetry + Signal & Speed Limit =====
  ctx.textAlign = 'left';
  ctx.fillStyle = '#7ec9d1';
  ctx.font = '700 13px Outfit, sans-serif';
  ctx.fillText('TRACTION & SIGNAL', 704, 35);

  // Traction bar
  ctx.fillStyle = '#9cc0cb';
  ctx.font = '600 13px sans-serif';
  ctx.fillText(`TRACTION ${Math.round(throttle * 100)}%`, 710, 74);
  ctx.fillStyle = '#1b313c';
  ctx.fillRect(710, 84, 174, 22);
  ctx.fillStyle = '#22c55e';
  ctx.fillRect(710, 84, Math.round(174 * throttle), 22);

  // Brake pressure bar
  ctx.fillStyle = '#9cc0cb';
  ctx.fillText(`SERVICE BRK ${Math.round(brake * 100)}%`, 710, 142);
  ctx.fillStyle = '#1b313c';
  ctx.fillRect(710, 152, 174, 22);
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(710, 152, Math.round(174 * brake), 22);

  // Circular speed-limit sign on right
  ctx.beginPath();
  ctx.arc(942, 128, 42, 0, Math.PI * 2);
  ctx.fillStyle = '#f4f7f8';
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#c63a3a';
  ctx.stroke();
  ctx.fillStyle = '#111b21';
  ctx.font = '700 30px JetBrains Mono, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(String(speedLimitKmh), 942, 138);

  // Live signal aspect lamp bar
  const sigColor = overspeed ? '#ef4444' : speedKmh > speedLimitKmh - 5 ? '#f59e0b' : '#22c55e';
  const sigLabel = overspeed ? 'OVERSPEED' : speedKmh > speedLimitKmh - 5 ? 'CAUTION' : 'CLEAR';
  ctx.fillStyle = '#15252e';
  ctx.fillRect(710, 212, 280, 56);
  ctx.beginPath();
  ctx.arc(746, 240, 16, 0, Math.PI * 2);
  ctx.fillStyle = sigColor;
  ctx.fill();
  ctx.fillStyle = '#f4f7f8';
  ctx.font = '700 20px Outfit, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`SIGNAL: ${sigLabel}`, 778, 247);
}
