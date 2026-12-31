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

  const facadeWear = ctx.createLinearGradient(0, 0, 0, 512);
  facadeWear.addColorStop(0, 'rgba(76, 66, 55, 0)');
  facadeWear.addColorStop(0.76, 'rgba(76, 66, 55, 0.025)');
  facadeWear.addColorStop(1, 'rgba(76, 66, 55, 0.16)');
  ctx.fillStyle = facadeWear;
  ctx.fillRect(0, 0, 256, 512);
  for (let streak = 0; streak < 12; streak += 1) {
    const x = (streak * 71 + 23) % 256;
    const width = 2 + (streak % 3);
    const grime = ctx.createLinearGradient(x, 0, x, 512);
    grime.addColorStop(0, 'rgba(92, 77, 62, 0)');
    grime.addColorStop(0.5, 'rgba(92, 77, 62, 0.025)');
    grime.addColorStop(1, 'rgba(92, 77, 62, 0.12)');
    ctx.fillStyle = grime;
    ctx.fillRect(x, 0, width, 512);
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

/** Exterior white concrete end-wall bilingual station sign matching reference image 3 */
export function createConcourseFasciaTexture(
  englishName: string,
  banglaName: string,
  maxAnisotropy = 4
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f1f2ee';
  ctx.fillRect(0, 0, 768, 192);
  ctx.strokeStyle = 'rgba(130,138,140,0.32)';
  ctx.lineWidth = 3;
  ctx.strokeRect(4, 4, 760, 184);

  // Subtle architectural horizontal joint bands
  ctx.fillStyle = '#0E7C7B';
  ctx.fillRect(0, 0, 768, 8);
  ctx.fillRect(0, 184, 768, 8);

  ctx.fillStyle = '#15242b';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 50px sans-serif';
  ctx.fillText(`${banglaName} মনোরেল স্টেশন`, 384, 72);
  ctx.font = '700 33px Outfit, sans-serif';
  ctx.fillStyle = '#253942';
  ctx.fillText(`${englishName.toUpperCase()} MONORAIL STATION`, 384, 134);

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

  ctx.fillStyle = '#cfd4d6';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle polished grey granite tone variation per tile
  for (let ty = 0; ty < 4; ty++) {
    for (let tx = 0; tx < 4; tx++) {
      const shade = 200 + (((tx * 17 + ty * 31) % 13) - 6) * 2;
      ctx.fillStyle = `rgb(${shade},${shade + 3},${shade + 4})`;
      ctx.fillRect(tx * 64 + 1, ty * 64 + 1, 62, 62);
    }
  }
  // Fine granite mineral speckle
  for (let i = 0; i < 480; i++) {
    const x = (i * 73) % 256;
    const y = (i * 137) % 256;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(95,105,112,0.12)' : 'rgba(245,248,250,0.16)';
    ctx.fillRect(x, y, 2, 2);
  }

  ctx.strokeStyle = 'rgba(102,112,118,0.42)';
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
  tex.repeat.set(3, 22);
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

  ctx.fillStyle = '#9ea6ab';
  ctx.fillRect(0, 0, 256, 256);

  // Crisp corrugated standing-seam grey metal ribs matching Images 1, 2, 3
  for (let y = 0; y < 256; y += 16) {
    const grad = ctx.createLinearGradient(0, y, 0, y + 16);
    grad.addColorStop(0.0, '#6a7278');
    grad.addColorStop(0.22, '#bcc4c9');
    grad.addColorStop(0.55, '#a8b0b5');
    grad.addColorStop(0.84, '#7d868c');
    grad.addColorStop(1.0, '#5a6268');
    ctx.fillStyle = grad;
    ctx.fillRect(0, y, 256, 16);
  }

  // Subtle cross-panel purlin seams
  ctx.strokeStyle = 'rgba(72, 80, 86, 0.45)';
  ctx.lineWidth = 3;
  for (let x = 0; x <= 256; x += 128) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 12);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/** Louvred upper metallic side wall slats with open daylight slots matching Images 1 & 2 */
export function createLouverWallTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, 256, 128);
  // Horizontal aluminium louvre blades with open ventilation gaps
  for (let y = 4; y < 128; y += 16) {
    ctx.fillStyle = '#adb6bc';
    ctx.fillRect(0, y, 256, 8);
    ctx.fillStyle = '#687279';
    ctx.fillRect(0, y + 6, 256, 3);
  }
  // Vertical slim mullion frames
  ctx.fillStyle = '#8b959c';
  for (let x = 0; x <= 256; x += 64) {
    ctx.fillRect(x - 2, 0, 5, 128);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(16, 1);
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
  ctx.fillStyle = '#090b0d';
  ctx.fillRect(0, 0, 512, 96);

  // Subtle LED bezel border
  ctx.strokeStyle = '#283238';
  ctx.lineWidth = 4;
  ctx.strokeRect(3, 3, 506, 90);

  // Crisp glowing orange LED dot-matrix readout matching Image 1
  ctx.fillStyle = '#ff981a';
  ctx.shadowColor = '#ff7b00';
  ctx.shadowBlur = 10;
  ctx.font = '700 40px JetBrains Mono, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const label = `${lineCode} · ${destination.toUpperCase().slice(0, 14)}`;
  ctx.fillText(label, 256, 49);
  ctx.shadowBlur = 0;

  // Faint LED matrix scanline overlay
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  for (let y = 0; y < 96; y += 6) {
    ctx.fillRect(0, y, 512, 2);
  }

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

export interface CockpitDashboardState {
  speedKmh: number;
  speedLimitKmh: number;
  throttle: number;
  brake: number;
  airPressureBar: number;
  progress01: number;
  direction: 1 | -1;
  doorState: 'closed' | 'opening' | 'open' | 'closing';
  headlightsOn: boolean;
  wipersOn: boolean;
  emergencyBrake: boolean;
  lineCode: string;
  lineHex: string;
  nextStation: string;
  nextStationBangla: string;
  stations: { name: string; t: number }[];
  mapRoads: { kind: number; points: [number, number][] }[];
  mapBuildings: [number, number][][];
  mapRoute: [number, number][];
  mapCenter: [number, number];
  mapHeading: [number, number];
}

function drawCockpitStreetMap(
  ctx: CanvasRenderingContext2D,
  state: CockpitDashboardState
): void {
  const bounds = { x: 364, y: 116, width: 296, height: 118 };
  const centerX = bounds.x + bounds.width / 2;
  const centerY = bounds.y + bounds.height / 2;
  const scale = bounds.width / 450;
  const toCanvas = (x: number, y: number): [number, number] => [
    centerX + (x - state.mapCenter[0]) * scale,
    centerY + (y - state.mapCenter[1]) * scale,
  ];

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(bounds.x, bounds.y, bounds.width, bounds.height, 6);
  ctx.clip();
  ctx.fillStyle = '#13242a';
  ctx.fillRect(bounds.x, bounds.y, bounds.width, bounds.height);

  for (const footprint of state.mapBuildings) {
    if (footprint.length < 3) continue;
    ctx.beginPath();
    const [firstX, firstY] = toCanvas(footprint[0][0], footprint[0][1]);
    ctx.moveTo(firstX, firstY);
    for (let index = 1; index < footprint.length; index += 1) {
      const [x, y] = toCanvas(footprint[index][0], footprint[index][1]);
      ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = '#263a40';
    ctx.fill();
    ctx.strokeStyle = '#40565c';
    ctx.lineWidth = 0.65;
    ctx.stroke();
  }

  for (const road of state.mapRoads) {
    if (road.points.length < 2) continue;
    ctx.beginPath();
    const [firstX, firstY] = toCanvas(road.points[0][0], road.points[0][1]);
    ctx.moveTo(firstX, firstY);
    for (let index = 1; index < road.points.length; index += 1) {
      const [x, y] = toCanvas(road.points[index][0], road.points[index][1]);
      ctx.lineTo(x, y);
    }
    ctx.strokeStyle = road.kind <= 4 ? '#8b9da1' : road.kind <= 14 ? '#61777d' : '#455b61';
    ctx.lineWidth = road.kind <= 4 ? 2.8 : road.kind <= 14 ? 1.7 : 0.9;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
  }

  const longitudeScale = 111_320 * Math.cos((22.35 * Math.PI) / 180);
  const routePoints = state.mapRoute.map(([longitude, latitude]) => [
    (longitude - 91.8) * longitudeScale,
    -(latitude - 22.35) * 111_320,
  ] as [number, number]);
  if (routePoints.length > 1) {
    ctx.beginPath();
    const [firstX, firstY] = toCanvas(routePoints[0][0], routePoints[0][1]);
    ctx.moveTo(firstX, firstY);
    for (let index = 1; index < routePoints.length; index += 1) {
      const [x, y] = toCanvas(routePoints[index][0], routePoints[index][1]);
      ctx.lineTo(x, y);
    }
    ctx.strokeStyle = '#071115';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.strokeStyle = state.lineHex;
    ctx.lineWidth = 2.8;
    ctx.stroke();

    for (const station of state.stations) {
      const routeIndex = Math.min(
        routePoints.length - 1,
        Math.round(Math.max(0, Math.min(1, station.t)) * (routePoints.length - 1))
      );
      const [stationX, stationY] = toCanvas(
        routePoints[routeIndex][0],
        routePoints[routeIndex][1]
      );
      if (
        stationX < bounds.x ||
        stationX > bounds.x + bounds.width ||
        stationY < bounds.y ||
        stationY > bounds.y + bounds.height
      ) continue;
      ctx.beginPath();
      ctx.arc(stationX, stationY, 2.3, 0, Math.PI * 2);
      ctx.fillStyle = '#d9f2ef';
      ctx.fill();
    }
  }

  ctx.beginPath();
  ctx.arc(centerX, centerY, 9, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 224, 102, 0.34)';
  ctx.fill();
  ctx.save();
  ctx.translate(centerX, centerY);
  ctx.rotate(Math.atan2(state.mapHeading[1], state.mapHeading[0]));
  ctx.beginPath();
  ctx.moveTo(10, 0);
  ctx.lineTo(-5, -5.5);
  ctx.lineTo(-2.5, 0);
  ctx.lineTo(-5, 5.5);
  ctx.closePath();
  ctx.fillStyle = '#ffe16b';
  ctx.strokeStyle = '#182328';
  ctx.lineWidth = 1.5;
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = '#e4eff0';
  ctx.font = '700 9px JetBrains Mono, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('N', bounds.x + bounds.width - 12, bounds.y + 10);
  ctx.beginPath();
  ctx.moveTo(bounds.x + bounds.width - 12, bounds.y + 21);
  ctx.lineTo(bounds.x + bounds.width - 12, bounds.y + 14);
  ctx.lineTo(bounds.x + bounds.width - 15, bounds.y + 18);
  ctx.moveTo(bounds.x + bounds.width - 12, bounds.y + 14);
  ctx.lineTo(bounds.x + bounds.width - 9, bounds.y + 18);
  ctx.strokeStyle = '#e4eff0';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();

  ctx.beginPath();
  ctx.roundRect(bounds.x, bounds.y, bounds.width, bounds.height, 6);
  ctx.strokeStyle = '#45616a';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

export function drawCockpitDashboard(
  ctx: CanvasRenderingContext2D,
  state: CockpitDashboardState
): void {
  const {
    speedKmh,
    speedLimitKmh,
    throttle,
    brake,
    airPressureBar,
    progress01,
    doorState,
    headlightsOn,
    wipersOn,
    emergencyBrake,
    lineCode,
    lineHex,
    nextStation,
    nextStationBangla,
  } = state;
  const doorOpen = doorState === 'open' || doorState === 'opening';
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

  for (let s = 0; s <= 100; s += 20) {
    const a = startA + (s / maxDial) * sweepA;
    ctx.fillStyle = '#d5e5e9';
    ctx.font = '600 11px JetBrains Mono, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      String(s),
      cx + Math.cos(a) * (radius - 34),
      cy + Math.sin(a) * (radius - 34)
    );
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
  const doorLabel =
    doorState === 'open'
      ? 'DOORS OPEN · PSD SYNCED'
      : doorState === 'opening'
        ? 'DOORS OPENING'
        : doorState === 'closing'
          ? 'DOORS CLOSING'
          : 'DOORS LOCKED · READY';
  ctx.fillStyle = doorOpen ? '#0E7C7B' : doorState === 'closing' ? '#7b5721' : '#1f323b';
  ctx.fillRect(32, 240, 282, 32);
  ctx.fillStyle = doorOpen || doorState === 'closing' ? '#ffffff' : '#96b3be';
  ctx.font = '700 14px Outfit, sans-serif';
  ctx.fillText(doorLabel, 173, 261);

  // ===== CENTER MONITOR: Live local OSM street map =====
  ctx.textAlign = 'left';
  ctx.fillStyle = '#7ec9d1';
  ctx.font = '700 13px Outfit, sans-serif';
  ctx.fillText(`${lineCode} · OSM STREET MAP`, 366, 35);

  ctx.fillStyle = lineHex;
  ctx.fillRect(366, 54, 292, 34);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 15px Outfit, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`NEXT: ${nextStation.toUpperCase().slice(0, 18)}`, 512, 76);
  ctx.fillStyle = '#c5e3e4';
  ctx.font = '600 13px sans-serif';
  ctx.fillText(nextStationBangla, 512, 105);

  drawCockpitStreetMap(ctx, state);

  ctx.fillStyle = '#9bb7c0';
  ctx.font = '700 12px JetBrains Mono, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`LIVE TRAIN · ${Math.round(progress01 * 100)}% CORRIDOR`, 512, 254);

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

  // Analog brake-pipe pressure gauge (the needle follows the live brake state).
  const airCx = 942;
  const airCy = 133;
  const airRadius = 38;
  const airStart = Math.PI * 0.75;
  const airSweep = Math.PI * 1.5;
  ctx.beginPath();
  ctx.arc(airCx, airCy, airRadius, 0, Math.PI * 2);
  ctx.fillStyle = '#d9e3e5';
  ctx.fill();
  ctx.strokeStyle = '#53666b';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = '#35474d';
  ctx.font = '700 10px Outfit, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('AIR', airCx, airCy - 17);
  for (let mark = 0; mark <= 8; mark += 2) {
    const angle = airStart + (mark / 8) * airSweep;
    const inner = airRadius - 10;
    ctx.strokeStyle = '#26383d';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(airCx + Math.cos(angle) * inner, airCy + Math.sin(angle) * inner);
    ctx.lineTo(airCx + Math.cos(angle) * (airRadius - 4), airCy + Math.sin(angle) * (airRadius - 4));
    ctx.stroke();
    ctx.fillStyle = '#293b40';
    ctx.font = '600 8px JetBrains Mono, monospace';
    ctx.fillText(String(mark), airCx + Math.cos(angle) * (airRadius - 18), airCy + Math.sin(angle) * (airRadius - 18));
  }
  const airRatio = Math.min(1, Math.max(0, airPressureBar / 8));
  const airNeedle = airStart + airRatio * airSweep;
  ctx.strokeStyle = airPressureBar < 2 ? '#d4473f' : '#d44539';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(airCx, airCy);
  ctx.lineTo(
    airCx + Math.cos(airNeedle) * (airRadius - 13),
    airCy + Math.sin(airNeedle) * (airRadius - 13)
  );
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(airCx, airCy, 3.5, 0, Math.PI * 2);
  ctx.fillStyle = '#303c40';
  ctx.fill();
  ctx.fillStyle = '#26383d';
  ctx.font = '700 8px Outfit, sans-serif';
  ctx.fillText(`${airPressureBar.toFixed(1)} BAR`, airCx, airCy + 27);

  // Live status lamps: door interlock, headlights, wiper, emergency brake.
  const doorLamp = doorOpen ? '#38d9ba' : doorState === 'closing' ? '#f6b94b' : '#687981';
  const lamps = [
    { x: 720, label: 'DOORS', color: doorLamp },
    { x: 790, label: 'LIGHT', color: headlightsOn ? '#ffe08a' : '#526168' },
    { x: 860, label: 'WIPER', color: wipersOn ? '#63dce8' : '#526168' },
    { x: 930, label: 'E-BRK', color: emergencyBrake ? '#ff514b' : '#526168' },
  ];
  ctx.textBaseline = 'middle';
  ctx.font = '700 8px Outfit, sans-serif';
  for (const lamp of lamps) {
    ctx.beginPath();
    ctx.arc(lamp.x, 194, 5, 0, Math.PI * 2);
    ctx.fillStyle = lamp.color;
    ctx.fill();
    ctx.fillStyle = '#c1d0d4';
    ctx.textAlign = 'left';
    ctx.fillText(lamp.label, lamp.x + 8, 194);
  }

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

/**
 * Generates a crisp 1024x1024 UV-mapped front nose livery texture matching Image 1:
 * smooth glossy white body, sweeping teal U-shaped face mask framing a large
 * dark rounded-trapezoid panoramic windscreen, thin red accent stripe, slate grey
 * lower apron skirt, and dark recessed coupler cavity.
 *
 * UV convention on buildLoftedNoseGeometry:
 *   u = 0.5 + atan2(x, |z|) / PI   (0 = left flank, 0.5 = front center, 1 = right flank)
 *   v = (y - 0.68) / (3.74 - 0.68) (0 = bottom skirt -> canvas y=1024, 1 = roof -> canvas y=0)
 */
export function createMonorailNoseTexture(
  bodyHex = '#f4f7f8',
  primaryHex = '#0E7C7B',
  accentHex = '#c8343a'
): THREE.CanvasTexture {
  const S = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;

  const toY = (worldY: number) => S - ((worldY - 0.68) / (3.74 - 0.68)) * S;

  // 1. Clean glossy white base body
  ctx.fillStyle = bodyHex;
  ctx.fillRect(0, 0, S, S);

  // 2. Dark slate grey lower apron skirt wrapping continuously along bottom & nose chin
  ctx.fillStyle = '#4e5a62';
  ctx.beginPath();
  ctx.moveTo(0, S);
  ctx.lineTo(0, toY(1.06));
  ctx.quadraticCurveTo(S * 0.25, toY(1.08), S * 0.36, toY(1.02));
  ctx.lineTo(S * 0.64, toY(1.02));
  ctx.quadraticCurveTo(S * 0.75, toY(1.08), S, toY(1.06));
  ctx.lineTo(S, S);
  ctx.closePath();
  ctx.fill();

  // Subtle dark trim edge at bottom lip of side wall matching carriage lowerBand
  ctx.fillStyle = '#1f282e';
  ctx.fillRect(0, toY(0.92), S * 0.14, toY(0.68) - toY(0.92));
  ctx.fillRect(S * 0.86, toY(0.92), S * 0.14, toY(0.68) - toY(0.92));

  // 3. Sweeping teal lower side band rising smoothly into the front U-mask cheeks (Image 1!)
  ctx.fillStyle = primaryHex;
  // Roof brow teal cap sweeping smoothly forward above the windscreen
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(S, 0);
  ctx.lineTo(S, toY(3.56));
  ctx.bezierCurveTo(S * 0.86, toY(3.54), S * 0.82, toY(3.38), S * 0.76, toY(2.85));
  ctx.bezierCurveTo(S * 0.74, toY(2.12), S * 0.66, toY(1.62), S * 0.5, toY(1.56));
  ctx.bezierCurveTo(S * 0.34, toY(1.62), S * 0.26, toY(2.12), S * 0.24, toY(2.85));
  ctx.bezierCurveTo(S * 0.18, toY(3.38), S * 0.14, toY(3.54), 0, toY(3.56));
  ctx.closePath();
  ctx.fill();

  // Teal lower side stripes seamlessly matching carriage tStripe (y=1.43..1.65) curving into nose chin
  ctx.fillStyle = primaryHex;
  // Left cheek sweep
  ctx.beginPath();
  ctx.moveTo(0, toY(1.64));
  ctx.lineTo(S * 0.15, toY(1.64));
  ctx.bezierCurveTo(S * 0.24, toY(1.64), S * 0.3, toY(1.36), S * 0.42, toY(1.2));
  ctx.lineTo(S * 0.58, toY(1.2));
  ctx.bezierCurveTo(S * 0.7, toY(1.36), S * 0.76, toY(1.64), S * 0.85, toY(1.64));
  ctx.lineTo(S, toY(1.64));
  ctx.lineTo(S, toY(1.02));
  ctx.lineTo(0, toY(1.02));
  ctx.closePath();
  ctx.fill();

  // Clean white bumper shield floating smoothly across the lower front face (Image 1's iconic white smile!)
  ctx.fillStyle = bodyHex;
  ctx.beginPath();
  ctx.moveTo(S * 0.18, toY(2.38));
  ctx.bezierCurveTo(S * 0.22, toY(1.52), S * 0.34, toY(1.22), S * 0.5, toY(1.2));
  ctx.bezierCurveTo(S * 0.66, toY(1.22), S * 0.78, toY(1.52), S * 0.82, toY(2.38));
  ctx.bezierCurveTo(S * 0.8, toY(1.88), S * 0.68, toY(1.58), S * 0.5, toY(1.55));
  ctx.bezierCurveTo(S * 0.32, toY(1.58), S * 0.2, toY(1.88), S * 0.18, toY(2.38));
  ctx.closePath();
  ctx.fill();

  // Re-paint crisp white upper side cheeks sweeping down neatly behind the teal face mask
  ctx.fillStyle = bodyHex;
  ctx.beginPath();
  ctx.moveTo(0, toY(3.52));
  ctx.lineTo(S * 0.13, toY(3.52));
  ctx.bezierCurveTo(S * 0.2, toY(3.4), S * 0.2, toY(2.38), S * 0.24, toY(1.78));
  ctx.bezierCurveTo(S * 0.21, toY(1.68), S * 0.12, toY(1.65), 0, toY(1.65));
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(S, toY(3.52));
  ctx.lineTo(S * 0.87, toY(3.52));
  ctx.bezierCurveTo(S * 0.8, toY(3.4), S * 0.8, toY(2.38), S * 0.76, toY(1.78));
  ctx.bezierCurveTo(S * 0.79, toY(1.68), S * 0.88, toY(1.65), S, toY(1.65));
  ctx.closePath();
  ctx.fill();

  // Soft white lower front cheek rounding connecting side cheeks seamlessly to white bumper smile
  ctx.fillStyle = bodyHex;
  ctx.beginPath();
  ctx.moveTo(S * 0.22, toY(1.72));
  ctx.quadraticCurveTo(S * 0.32, toY(1.36), S * 0.5, toY(1.34));
  ctx.quadraticCurveTo(S * 0.68, toY(1.36), S * 0.78, toY(1.72));
  ctx.lineTo(S * 0.76, toY(2.12));
  ctx.quadraticCurveTo(S * 0.66, toY(1.76), S * 0.5, toY(1.72));
  ctx.quadraticCurveTo(S * 0.34, toY(1.76), S * 0.24, toY(2.12));
  ctx.closePath();
  ctx.fill();

  // 4. Thin crisp crimson accent stripe lining carriage & front chin curve (Image 1!)
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 18;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, toY(1.69));
  ctx.lineTo(S * 0.14, toY(1.69));
  ctx.bezierCurveTo(S * 0.22, toY(1.69), S * 0.26, toY(1.4), S * 0.34, toY(1.18));
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(S, toY(1.69));
  ctx.lineTo(S * 0.86, toY(1.69));
  ctx.bezierCurveTo(S * 0.78, toY(1.69), S * 0.74, toY(1.4), S * 0.66, toY(1.18));
  ctx.stroke();

  // Subtle horizontal red accent ribbon along the lower front apron edge
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(S * 0.2, toY(1.16));
  ctx.quadraticCurveTo(S * 0.5, toY(1.06), S * 0.8, toY(1.16));
  ctx.stroke();

  // 5. Large glossy black rounded-trapezoid panoramic windscreen inside teal U-frame!
  const drawWindscreenPath = (inset: number) => {
    const topY = toY(3.38) + inset;
    const botY = toY(1.88) - inset;
    const botDipY = toY(1.76) - inset;
    ctx.beginPath();
    ctx.moveTo(S * 0.33 + inset, topY);
    ctx.lineTo(S * 0.67 - inset, topY);
    ctx.quadraticCurveTo(S * 0.74 - inset, topY, S * 0.73 - inset, topY + 70);
    ctx.lineTo(S * 0.68 - inset, botY - 46);
    ctx.quadraticCurveTo(S * 0.66 - inset, botY, S * 0.5, botDipY);
    ctx.quadraticCurveTo(S * 0.34 + inset, botY, S * 0.32 + inset, botY - 46);
    ctx.lineTo(S * 0.27 + inset, topY + 70);
    ctx.quadraticCurveTo(S * 0.26 + inset, topY, S * 0.33 + inset, topY);
    ctx.closePath();
  };

  // Outer matte rubber bezel
  drawWindscreenPath(-10);
  ctx.fillStyle = '#0e171c';
  ctx.fill();

  // Deep reflective tinted glass interior
  drawWindscreenPath(8);
  const gGrad = ctx.createLinearGradient(0, toY(3.38), 0, toY(1.76));
  gGrad.addColorStop(0, '#09151c');
  gGrad.addColorStop(0.28, '#0f2633');
  gGrad.addColorStop(0.75, '#0a1c26');
  gGrad.addColorStop(1, '#061016');
  ctx.fillStyle = gGrad;
  ctx.fill();

  // Soft diagonal sky sheen inside windscreen glass
  ctx.save();
  drawWindscreenPath(10);
  ctx.clip();
  const sGrad = ctx.createLinearGradient(S * 0.28, toY(3.35), S * 0.68, toY(2.2));
  sGrad.addColorStop(0, 'rgba(180,225,240,0.0)');
  sGrad.addColorStop(0.45, 'rgba(200,235,245,0.16)');
  sGrad.addColorStop(0.55, 'rgba(220,245,255,0.22)');
  sGrad.addColorStop(0.68, 'rgba(180,225,240,0.0)');
  ctx.fillStyle = sGrad;
  ctx.fillRect(S * 0.24, toY(3.45), S * 0.52, toY(1.7) - toY(3.45));
  ctx.restore();

  // 6. Dark recessed lower coupler pocket on the front bumper
  ctx.fillStyle = '#0b1014';
  const cx = S * 0.43;
  const cy = toY(1.16);
  const cw = S * 0.14;
  const ch = toY(0.76) - toY(1.16);
  ctx.fillRect(cx, cy, cw, ch);
  ctx.strokeStyle = '#334048';
  ctx.lineWidth = 4;
  ctx.strokeRect(cx, cy, cw, ch);

  // Subtle side cab windows for realism on the rear flanks of the nose
  ctx.fillStyle = '#122834';
  ctx.fillRect(S * 0.015, toY(3.04), S * 0.11, toY(1.86) - toY(3.04));
  ctx.fillRect(S * 0.875, toY(3.04), S * 0.11, toY(1.86) - toY(3.04));
  ctx.strokeStyle = '#1e282e';
  ctx.lineWidth = 8;
  ctx.strokeRect(S * 0.015, toY(3.04), S * 0.11, toY(1.86) - toY(3.04));
  ctx.strokeRect(S * 0.875, toY(3.04), S * 0.11, toY(1.86) - toY(3.04));

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = true;
  tex.anisotropy = 4;
  return tex;
}
