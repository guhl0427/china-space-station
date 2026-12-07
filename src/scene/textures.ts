import * as THREE from 'three';

type Rng = () => number;

/** 让出主线程一帧，避免长时间同步生成贴图导致页面无响应。 */
export function yieldToMain(): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, 0);
  });
}

/** 可复现的伪随机数，保证每次生成的表面细节一致。 */
function mulberry32(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createCanvas(
  width: number,
  height: number,
): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('Canvas 2D context unavailable');
  }
  return [canvas, context];
}

function canvasTexture(
  canvas: HTMLCanvasElement,
  colorSpace: THREE.ColorSpace = THREE.SRGBColorSpace,
): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = colorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

function fillNoise(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  rng: Rng,
  count: number,
  maxAlpha: number,
): void {
  for (let index = 0; index < count; index += 1) {
    const value = rng() > 0.5 ? 255 : 0;
    const alpha = rng() * maxAlpha;
    context.fillStyle = `rgba(${value}, ${value}, ${value}, ${alpha})`;
    const size = rng() < 0.75 ? 1 : 1 + rng() * 2;
    context.fillRect(rng() * width, rng() * height, size, size);
  }
}

function createRoughnessMapFromNoise(
  width: number,
  height: number,
  rng: Rng,
  range: [number, number],
): THREE.CanvasTexture {
  const [canvas, context] = createCanvas(width, height);
  const image = context.createImageData(width, height);
  for (let index = 0; index < image.data.length; index += 4) {
    const value = Math.round(range[0] + rng() * (range[1] - range[0]));
    image.data[index] = value;
    image.data[index + 1] = value;
    image.data[index + 2] = value;
    image.data[index + 3] = 255;
  }
  context.putImageData(image, 0, 0);
  return canvasTexture(canvas, THREE.NoColorSpace);
}

async function normalMapFromHeight(
  source: HTMLCanvasElement,
  strength: number,
): Promise<THREE.CanvasTexture> {
  const width = source.width;
  const height = source.height;
  const sourceContext = source.getContext('2d');
  if (!sourceContext) {
    throw new Error('Canvas 2D context unavailable');
  }
  const [canvas, context] = createCanvas(width, height);
  const output = context.createImageData(width, height);
  const input = sourceContext.getImageData(0, 0, width, height).data;

  const luminance = (x: number, y: number): number => {
    const cx = (x + width) % width;
    const cy = (y + height) % height;
    return (input[(cy * width + cx) * 4] ?? 0) / 255;
  };

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const dx = luminance(x + 1, y) - luminance(x - 1, y);
      const dy = luminance(x, y + 1) - luminance(x, y - 1);
      const nx = -dx * strength;
      const ny = dy * strength;
      const nz = 1;
      const length = Math.sqrt(nx * nx + ny * ny + nz * nz);
      const offset = (y * width + x) * 4;
      output.data[offset] = Math.round(((nx / length) * 0.5 + 0.5) * 255);
      output.data[offset + 1] = Math.round(((ny / length) * 0.5 + 0.5) * 255);
      output.data[offset + 2] = Math.round(((nz / length) * 0.5 + 0.5) * 255);
      output.data[offset + 3] = 255;
    }

    // 每 64 行切片一次，2K 贴图也不会长时间占住主线程
    if (y % 64 === 63) {
      await yieldToMain();
    }
  }
  context.putImageData(output, 0, 0);
  return canvasTexture(canvas, THREE.NoColorSpace);
}

/* ------------------------------------------------------------------ */
/* 舱体白色复合蒙皮                                                      */
/* ------------------------------------------------------------------ */

export interface HullMaps {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
}

export async function createHullMaps(): Promise<HullMaps> {
  const width = 2048;
  const height = 1024;
  const rng = mulberry32(20210429);
  const [canvas, context] = createCanvas(width, height);

  const base = context.createLinearGradient(0, 0, 0, height);
  base.addColorStop(0, '#e3e5e2');
  base.addColorStop(0.45, '#dadcd8');
  base.addColorStop(1, '#c9ccc8');
  context.fillStyle = base;
  context.fillRect(0, 0, width, height);

  // 大面积的隔热板分块与细微色差
  for (let index = 0; index < 26; index += 1) {
    const x = rng() * width;
    const y = rng() * height;
    const w = 90 + rng() * 360;
    const h = 70 + rng() * 240;
    const shade = rng() > 0.5 ? 255 : 150;
    context.fillStyle = `rgba(${shade}, ${shade}, ${shade}, ${0.025 + rng() * 0.045})`;
    context.fillRect(x, y, w, h);
  }

  // 拼接缝
  context.lineWidth = 1;
  for (let x = 0; x <= width; x += 256) {
    context.strokeStyle = 'rgba(76, 88, 92, 0.16)';
    context.beginPath();
    context.moveTo(x + 0.5, 0);
    context.lineTo(x + 0.5, height);
    context.stroke();
    context.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    context.beginPath();
    context.moveTo(x + 1.5, 0);
    context.lineTo(x + 1.5, height);
    context.stroke();
  }
  for (let y = 0; y <= height; y += 128) {
    context.strokeStyle = 'rgba(76, 88, 92, 0.13)';
    context.beginPath();
    context.moveTo(0, y + 0.5);
    context.lineTo(width, y + 0.5);
    context.stroke();
  }

  // 铆钉阵列
  for (let x = 0; x <= width; x += 256) {
    for (let y = 10; y < height; y += 18) {
      context.fillStyle = 'rgba(62, 72, 76, 0.32)';
      context.beginPath();
      context.arc(x + 6, y, 0.9, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = 'rgba(255, 255, 255, 0.5)';
      context.beginPath();
      context.arc(x + 5, y - 1, 0.6, 0, Math.PI * 2);
      context.fill();
    }
  }

  // 使用痕迹与沿轴向的浅色流痕
  for (let index = 0; index < 60; index += 1) {
    const x = rng() * width;
    const y = rng() * height;
    const streak = context.createLinearGradient(x, y, x, y + 40 + rng() * 120);
    streak.addColorStop(0, 'rgba(102, 111, 108, 0.055)');
    streak.addColorStop(1, 'rgba(102, 111, 108, 0)');
    context.fillStyle = streak;
    context.fillRect(x, y, 1 + rng() * 2, 40 + rng() * 120);
  }

  // 小型检修标记
  for (let index = 0; index < 18; index += 1) {
    const x = 40 + rng() * (width - 80);
    const y = 30 + rng() * (height - 60);
    context.strokeStyle = 'rgba(50, 62, 66, 0.34)';
    context.lineWidth = 1.5;
    context.strokeRect(x, y, 14 + rng() * 18, 6 + rng() * 5);
  }

  fillNoise(context, width, height, rng, 26000, 0.08);

  const map = canvasTexture(canvas);
  const roughnessMap = createRoughnessMapFromNoise(512, 512, rng, [92, 172]);
  await yieldToMain();
  const normalMap = await normalMapFromHeight(canvas, 1.4);

  return { map, roughnessMap, normalMap };
}

/* ------------------------------------------------------------------ */
/* 金色多层隔热毯                                                       */
/* ------------------------------------------------------------------ */

export interface GoldFoilMaps {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export async function createGoldFoilMaps(): Promise<GoldFoilMaps> {
  const size = 1024;
  const rng = mulberry32(1999);
  const [canvas, context] = createCanvas(size, size);
  const [heightCanvas, heightContext] = createCanvas(size, size);

  const base = context.createLinearGradient(0, 0, size, size);
  base.addColorStop(0, '#8a6328');
  base.addColorStop(0.35, '#c9a04e');
  base.addColorStop(0.6, '#a67a34');
  base.addColorStop(1, '#7b5722');
  context.fillStyle = base;
  context.fillRect(0, 0, size, size);

  heightContext.fillStyle = '#808080';
  heightContext.fillRect(0, 0, size, size);

  // 褶皱由大量不规则多边形叠加形成
  for (let index = 0; index < 620; index += 1) {
    const cx = rng() * size;
    const cy = rng() * size;
    const radius = 8 + rng() * 54;
    const points = 3 + Math.floor(rng() * 3);
    const bright = 0.02 + rng() * 0.09;
    context.beginPath();
    for (let point = 0; point < points; point += 1) {
      const angle = (point / points) * Math.PI * 2 + rng() * 0.8;
      const distance = radius * (0.55 + rng() * 0.7);
      const px = cx + Math.cos(angle) * distance;
      const py = cy + Math.sin(angle) * distance;
      if (point === 0) {
        context.moveTo(px, py);
      } else {
        context.lineTo(px, py);
      }
    }
    context.closePath();
    context.fillStyle =
      rng() > 0.35 ? `rgba(255, 231, 170, ${bright})` : `rgba(52, 33, 7, ${bright + 0.02})`;
    context.fill();

    heightContext.beginPath();
    for (let point = 0; point < points; point += 1) {
      const angle = (point / points) * Math.PI * 2 + rng() * 0.8;
      const distance = radius * (0.55 + rng() * 0.7);
      const px = cx + Math.cos(angle) * distance;
      const py = cy + Math.sin(angle) * distance;
      if (point === 0) {
        heightContext.moveTo(px, py);
      } else {
        heightContext.lineTo(px, py);
      }
    }
    heightContext.closePath();
    heightContext.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.18)';
    heightContext.fill();
  }

  fillNoise(context, size, size, rng, 18000, 0.12);
  fillNoise(heightContext, size, size, rng, 9000, 0.2);

  const map = canvasTexture(canvas);
  const roughnessMap = createRoughnessMapFromNoise(512, 512, rng, [58, 142]);
  await yieldToMain();
  const normalMap = await normalMapFromHeight(heightCanvas, 2.2);

  return { map, normalMap, roughnessMap };
}

/* ------------------------------------------------------------------ */
/* 对接靶标                                                              */
/* ------------------------------------------------------------------ */

export function createDockingTargetTexture(): THREE.CanvasTexture {
  const size = 512;
  const [canvas, context] = createCanvas(size, size);
  const center = size / 2;

  context.clearRect(0, 0, size, size);
  context.lineCap = 'round';

  // 外圈白色基准环
  context.strokeStyle = 'rgba(242, 238, 226, 0.92)';
  context.lineWidth = 9;
  context.beginPath();
  context.arc(center, center, 202, 0, Math.PI * 2);
  context.stroke();

  // 外圈红色虚线环
  context.strokeStyle = 'rgba(194, 42, 44, 0.82)';
  context.lineWidth = 5;
  context.setLineDash([16, 12]);
  context.beginPath();
  context.arc(center, center, 228, 0, Math.PI * 2);
  context.stroke();
  context.setLineDash([]);

  // 十字基准线，中心留出缺口
  context.strokeStyle = 'rgba(242, 238, 226, 0.9)';
  context.lineWidth = 11;
  for (const sign of [-1, 1]) {
    context.beginPath();
    context.moveTo(center + sign * 52, center);
    context.lineTo(center + sign * 174, center);
    context.stroke();
    context.beginPath();
    context.moveTo(center, center + sign * 52);
    context.lineTo(center, center + sign * 174);
    context.stroke();
  }

  // 中心标记与四个刻度
  context.fillStyle = 'rgba(194, 42, 44, 0.95)';
  context.beginPath();
  context.arc(center, center, 15, 0, Math.PI * 2);
  context.fill();

  context.strokeStyle = 'rgba(242, 238, 226, 0.55)';
  context.lineWidth = 4;
  for (let index = 0; index < 4; index += 1) {
    const angle = (index / 4) * Math.PI * 2 + Math.PI / 4;
    context.beginPath();
    context.moveTo(center + Math.cos(angle) * 178, center + Math.sin(angle) * 178);
    context.lineTo(center + Math.cos(angle) * 218, center + Math.sin(angle) * 218);
    context.stroke();
  }

  return canvasTexture(canvas);
}

/* ------------------------------------------------------------------ */
/* 三结砷化镓太阳电池                                                   */
/* ------------------------------------------------------------------ */

export function createSolarCellTexture(): THREE.CanvasTexture {
  const width = 1024;
  const height = 1024;
  const rng = mulberry32(22100731);
  const [canvas, context] = createCanvas(width, height);

  context.fillStyle = '#030812';
  context.fillRect(0, 0, width, height);

  const columns = 20;
  const rows = 40;
  const gapX = 2;
  const gapY = 2;
  const cellWidth = (width - gapX * (columns + 1)) / columns;
  const cellHeight = (height - gapY * (rows + 1)) / rows;

  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const x = gapX + column * (cellWidth + gapX);
      const y = gapY + row * (cellHeight + gapY);
      const lightness = 19 + rng() * 9;
      const hue = 214 + rng() * 14;
      const gradient = context.createLinearGradient(x, y, x + cellWidth, y + cellHeight);
      gradient.addColorStop(0, `hsl(${hue}, 72%, ${lightness + 7}%)`);
      gradient.addColorStop(0.5, `hsl(${hue}, 78%, ${lightness}%)`);
      gradient.addColorStop(1, `hsl(${hue - 5}, 66%, ${lightness + 3}%)`);
      context.fillStyle = gradient;
      context.fillRect(x, y, cellWidth, cellHeight);

      // 电池片细栅线
      context.strokeStyle = 'rgba(168, 198, 226, 0.3)';
      context.lineWidth = 0.8;
      context.beginPath();
      context.moveTo(x, y + cellHeight * 0.33);
      context.lineTo(x + cellWidth, y + cellHeight * 0.33);
      context.moveTo(x, y + cellHeight * 0.66);
      context.lineTo(x + cellWidth, y + cellHeight * 0.66);
      context.stroke();

      // 焊带
      context.strokeStyle = 'rgba(216, 230, 240, 0.42)';
      context.lineWidth = 0.7;
      context.beginPath();
      context.moveTo(x + cellWidth * 0.24, y);
      context.lineTo(x + cellWidth * 0.24, y + cellHeight);
      context.moveTo(x + cellWidth * 0.76, y);
      context.lineTo(x + cellWidth * 0.76, y + cellHeight);
      context.stroke();

      // 局部反光差异
      if (rng() > 0.7) {
        context.fillStyle = `rgba(168, 204, 244, ${0.04 + rng() * 0.07})`;
        context.fillRect(x, y, cellWidth, cellHeight);
      }
    }
  }

  // 电池板边框与固定点
  context.strokeStyle = '#68727d';
  context.lineWidth = 10;
  context.strokeRect(5, 5, width - 10, height - 10);
  context.strokeStyle = 'rgba(220, 230, 235, 0.25)';
  context.lineWidth = 2;
  context.strokeRect(12, 12, width - 24, height - 24);

  for (let index = 0; index < 22; index += 1) {
    const x = 20 + (index / 21) * (width - 40);
    context.fillStyle = 'rgba(195, 205, 210, 0.55)';
    context.beginPath();
    context.arc(x, 15, 2.4, 0, Math.PI * 2);
    context.fill();
    context.beginPath();
    context.arc(x, height - 15, 2.4, 0, Math.PI * 2);
    context.fill();
  }

  fillNoise(context, width, height, rng, 5000, 0.06);

  const texture = canvasTexture(canvas);
  texture.anisotropy = 16;
  return texture;
}

export async function createSolarNormalMap(): Promise<THREE.CanvasTexture> {
  const size = 512;
  const columns = 8;
  const rows = 46;
  const [canvas, context] = createCanvas(size, size);
  context.fillStyle = '#808080';
  context.fillRect(0, 0, size, size);

  context.strokeStyle = 'rgba(255,255,255,0.55)';
  context.lineWidth = 2;
  for (let index = 0; index <= columns; index += 1) {
    const x = (index / columns) * size;
    context.beginPath();
    context.moveTo(x, 0);
    context.lineTo(x, size);
    context.stroke();
  }
  context.strokeStyle = 'rgba(30,30,30,0.5)';
  context.lineWidth = 1.5;
  for (let index = 0; index <= rows; index += 1) {
    const y = (index / rows) * size;
    context.beginPath();
    context.moveTo(0, y);
    context.lineTo(size, y);
    context.stroke();
  }

  return normalMapFromHeight(canvas, 1.4);
}

/** 实验舱/核心舱大型柔性太阳翼：深蓝色三结砷化镓电池毯。 */
export function createLargeSolarCellTexture(): THREE.CanvasTexture {
  const width = 1024;
  const height = 1024;
  const rng = mulberry32(20221101);
  const [canvas, context] = createCanvas(width, height);

  context.fillStyle = '#050a12';
  context.fillRect(0, 0, width, height);

  const columns = 8;
  const rows = 46;
  const gapX = 3;
  const gapY = 2;
  const cellWidth = (width - gapX * (columns + 1)) / columns;
  const cellHeight = (height - gapY * (rows + 1)) / rows;

  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const x = gapX + column * (cellWidth + gapX);
      const y = gapY + row * (cellHeight + gapY);
      const lightness = 16 + rng() * 7;
      const hue = 215 + rng() * 11;
      const gradient = context.createLinearGradient(x, y, x + cellWidth * 0.35, y + cellHeight);
      gradient.addColorStop(0, `hsl(${hue + 5}, 52%, ${lightness + 9}%)`);
      gradient.addColorStop(0.5, `hsl(${hue}, 50%, ${lightness}%)`);
      gradient.addColorStop(1, `hsl(${hue - 7}, 40%, ${lightness - 1}%)`);
      context.fillStyle = gradient;
      context.fillRect(x, y, cellWidth, cellHeight);

      // 细栅线与焊带：让电池片在远景下仍有方向感
      context.strokeStyle = 'rgba(154, 186, 214, 0.34)';
      context.lineWidth = 0.9;
      context.beginPath();
      context.moveTo(x, y + cellHeight * 0.32);
      context.lineTo(x + cellWidth, y + cellHeight * 0.32);
      context.moveTo(x, y + cellHeight * 0.66);
      context.lineTo(x + cellWidth, y + cellHeight * 0.66);
      context.stroke();

      context.strokeStyle = 'rgba(205, 224, 240, 0.36)';
      context.lineWidth = 0.8;
      context.beginPath();
      context.moveTo(x + cellWidth * 0.25, y);
      context.lineTo(x + cellWidth * 0.25, y + cellHeight);
      context.moveTo(x + cellWidth * 0.75, y);
      context.lineTo(x + cellWidth * 0.75, y + cellHeight);
      context.stroke();

      // 少量暖色反光，模拟砷化镓在低角度阳光下的铜色镜面
      if (rng() > 0.8) {
        context.fillStyle = `rgba(255, 200, 138, ${0.05 + rng() * 0.08})`;
        context.fillRect(x, y, cellWidth, cellHeight);
      }
    }
  }

  // 斜向镀膜反光：让大面积电池毯在远景下不再是一块死黑
  const sheen = context.createLinearGradient(0, 0, width, height);
  sheen.addColorStop(0, 'rgba(126, 172, 238, 0.12)');
  sheen.addColorStop(0.38, 'rgba(255, 255, 255, 0)');
  sheen.addColorStop(0.68, 'rgba(120, 150, 205, 0.05)');
  sheen.addColorStop(1, 'rgba(255, 210, 152, 0.07)');
  context.fillStyle = sheen;
  context.fillRect(0, 0, width, height);

  // 电池毯模组缝：每 8 行一道更深的横向分隔
  for (let row = 8; row < rows; row += 8) {
    const y = gapY + row * (cellHeight + gapY) - 1.5;
    context.fillStyle = 'rgba(2, 4, 8, 0.75)';
    context.fillRect(0, y, width, 3);
    context.fillStyle = 'rgba(168, 186, 198, 0.16)';
    context.fillRect(0, y + 3, width, 1);
  }

  // 四边张紧边框与角点
  context.strokeStyle = 'rgba(122, 132, 138, 0.9)';
  context.lineWidth = 9;
  context.strokeRect(4.5, 4.5, width - 9, height - 9);
  context.strokeStyle = 'rgba(214, 226, 232, 0.28)';
  context.lineWidth = 2;
  context.strokeRect(11, 11, width - 22, height - 22);
  context.strokeStyle = 'rgba(176, 138, 82, 0.5)';
  context.lineWidth = 5;
  context.strokeRect(18, 18, width - 36, height - 36);

  for (let index = 0; index < 24; index += 1) {
    const y = 22 + (index / 23) * (height - 44);
    context.fillStyle = 'rgba(205, 216, 222, 0.55)';
    context.beginPath();
    context.arc(15, y, 2, 0, Math.PI * 2);
    context.fill();
    context.beginPath();
    context.arc(width - 15, y, 2, 0, Math.PI * 2);
    context.fill();
  }

  fillNoise(context, width, height, rng, 2600, 0.035);

  const texture = canvasTexture(canvas);
  texture.anisotropy = 16;
  return texture;
}

/* ------------------------------------------------------------------ */
/* 辐射器 / 旗帜 / 铭牌                                                 */
/* ------------------------------------------------------------------ */

export function createRadiatorTexture(): THREE.CanvasTexture {
  const width = 512;
  const height = 1024;
  const rng = mulberry32(773);
  const [canvas, context] = createCanvas(width, height);

  const base = context.createLinearGradient(0, 0, width, 0);
  base.addColorStop(0, '#cdd1cc');
  base.addColorStop(0.5, '#e6e8e3');
  base.addColorStop(1, '#c2c6c1');
  context.fillStyle = base;
  context.fillRect(0, 0, width, height);

  // 冷却流体管路
  for (let x = 22; x < width - 12; x += 18) {
    context.strokeStyle = 'rgba(98, 112, 118, 0.22)';
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(x, 18);
    context.lineTo(x, height - 18);
    context.stroke();
    context.strokeStyle = 'rgba(255, 255, 255, 0.4)';
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(x + 2, 18);
    context.lineTo(x + 2, height - 18);
    context.stroke();
  }

  for (let y = 96; y < height; y += 128) {
    context.strokeStyle = 'rgba(90, 100, 104, 0.2)';
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(0, y);
    context.lineTo(width, y);
    context.stroke();
  }

  context.strokeStyle = 'rgba(90, 100, 104, 0.35)';
  context.lineWidth = 5;
  context.strokeRect(6, 6, width - 12, height - 12);

  fillNoise(context, width, height, rng, 6000, 0.06);
  return canvasTexture(canvas);
}

export function createFlagTexture(): THREE.CanvasTexture {
  const width = 600;
  const height = 400;
  const [canvas, context] = createCanvas(width, height);

  context.fillStyle = '#de2910';
  context.fillRect(0, 0, width, height);

  const star = (cx: number, cy: number, radius: number, rotation: number): void => {
    context.beginPath();
    for (let point = 0; point < 10; point += 1) {
      const r = point % 2 === 0 ? radius : radius * 0.382;
      const angle = rotation + (point * Math.PI) / 5;
      const x = cx + Math.sin(angle) * r;
      const y = cy - Math.cos(angle) * r;
      if (point === 0) {
        context.moveTo(x, y);
      } else {
        context.lineTo(x, y);
      }
    }
    context.closePath();
    context.fillStyle = '#ffde00';
    context.fill();
  };

  star(100, 100, 60, 0);
  star(200, 52, 20, -0.18);
  star(240, 110, 20, 0.36);
  star(240, 180, 20, 0.06);
  star(200, 238, 20, -0.42);

  const texture = canvasTexture(canvas);
  texture.anisotropy = 8;
  return texture;
}

export function createNamePlateTexture(title: string, subtitle: string): THREE.CanvasTexture {
  const width = 1024;
  const height = 256;
  const [canvas, context] = createCanvas(width, height);
  context.clearRect(0, 0, width, height);

  context.fillStyle = 'rgba(31, 43, 49, 0.92)';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.font = '600 104px "Microsoft YaHei", "PingFang SC", sans-serif';
  context.fillText(title, width / 2, height / 2 - 24);

  context.fillStyle = 'rgba(44, 58, 64, 0.68)';
  context.font = '500 34px "SFMono-Regular", Consolas, monospace';
  context.fillText(subtitle, width / 2, height / 2 + 70);

  context.strokeStyle = 'rgba(45, 60, 66, 0.5)';
  context.lineWidth = 3;
  context.beginPath();
  context.moveTo(150, 208);
  context.lineTo(874, 208);
  context.stroke();

  return canvasTexture(canvas);
}

export function createWarningStripeTexture(): THREE.CanvasTexture {
  const width = 256;
  const height = 64;
  const [canvas, context] = createCanvas(width, height);

  context.fillStyle = '#c8a23a';
  context.fillRect(0, 0, width, height);
  context.fillStyle = '#23272a';
  for (let x = -height; x < width + height; x += 36) {
    context.beginPath();
    context.moveTo(x, height);
    context.lineTo(x + 18, 0);
    context.lineTo(x + 36, 0);
    context.lineTo(x + 18, height);
    context.closePath();
    context.fill();
  }

  return canvasTexture(canvas);
}

export function createGlowTexture(): THREE.CanvasTexture {
  const size = 256;
  const [canvas, context] = createCanvas(size, size);
  const gradient = context.createRadialGradient(
    size / 2,
    size / 2,
    0,
    size / 2,
    size / 2,
    size / 2,
  );
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.14, 'rgba(255,255,255,0.92)');
  gradient.addColorStop(0.36, 'rgba(255,255,255,0.32)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  return canvasTexture(canvas);
}

export function createSunSpriteTexture(): THREE.CanvasTexture {
  const size = 512;
  const [canvas, context] = createCanvas(size, size);
  const gradient = context.createRadialGradient(
    size / 2,
    size / 2,
    0,
    size / 2,
    size / 2,
    size / 2,
  );
  gradient.addColorStop(0, 'rgba(255, 252, 240, 1)');
  gradient.addColorStop(0.08, 'rgba(255, 248, 224, 0.9)');
  gradient.addColorStop(0.22, 'rgba(255, 224, 168, 0.35)');
  gradient.addColorStop(0.55, 'rgba(255, 190, 120, 0.08)');
  gradient.addColorStop(1, 'rgba(255, 180, 100, 0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  return canvasTexture(canvas);
}

/* ------------------------------------------------------------------ */
/* 地球细节噪声体                                                       */
/* ------------------------------------------------------------------ */

function latticeValue(
  lattice: Float32Array,
  period: number,
  x: number,
  y: number,
  z: number,
): number {
  return lattice[(z * period + y) * period + x] ?? 0;
}

/**
 * 可平铺的三维值噪声体，三个倍频程已烘焙进体数据。
 * 地球着色器按多个尺度采样它，为陆地与云缘补上贴图分辨率之外的高频细节；
 * 用三维坐标采样可以避开等距柱状贴图在两极的拉伸与接缝。
 */
export function createDetailNoiseVolume(size = 64): THREE.Data3DTexture {
  const rng = mulberry32(90210);
  const periods = [8, 16, 32];
  const weights = [1, 0.5, 0.25];
  const lattices = periods.map((period) => {
    const values = new Float32Array(period * period * period);
    for (let index = 0; index < values.length; index += 1) {
      values[index] = rng();
    }
    return values;
  });

  const smooth = (t: number): number => t * t * (3 - 2 * t);
  const field = new Float32Array(size * size * size);
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  let offset = 0;

  for (let z = 0; z < size; z += 1) {
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        let value = 0;
        for (let octave = 0; octave < periods.length; octave += 1) {
          const period = periods[octave] ?? 8;
          const lattice = lattices[octave] ?? lattices[0]!;
          const fx = (x / size) * period;
          const fy = (y / size) * period;
          const fz = (z / size) * period;
          const x0 = Math.floor(fx);
          const y0 = Math.floor(fy);
          const z0 = Math.floor(fz);
          const tx = smooth(fx - x0);
          const ty = smooth(fy - y0);
          const tz = smooth(fz - z0);
          const x1 = (x0 + 1) % period;
          const y1 = (y0 + 1) % period;
          const z1 = (z0 + 1) % period;
          const c00 =
            latticeValue(lattice, period, x0, y0, z0) * (1 - tx) +
            latticeValue(lattice, period, x1, y0, z0) * tx;
          const c10 =
            latticeValue(lattice, period, x0, y1, z0) * (1 - tx) +
            latticeValue(lattice, period, x1, y1, z0) * tx;
          const c01 =
            latticeValue(lattice, period, x0, y0, z1) * (1 - tx) +
            latticeValue(lattice, period, x1, y0, z1) * tx;
          const c11 =
            latticeValue(lattice, period, x0, y1, z1) * (1 - tx) +
            latticeValue(lattice, period, x1, y1, z1) * tx;
          const lower = c00 * (1 - ty) + c10 * ty;
          const upper = c01 * (1 - ty) + c11 * ty;
          value += (weights[octave] ?? 0) * (lower * (1 - tz) + upper * tz);
        }
        field[offset] = value;
        min = Math.min(min, value);
        max = Math.max(max, value);
        offset += 1;
      }
    }
  }

  const data = new Uint8Array(field.length);
  const scale = 255 / (max - min);
  for (let index = 0; index < field.length; index += 1) {
    data[index] = Math.round(((field[index] ?? 0) - min) * scale);
  }

  const texture = new THREE.Data3DTexture(data, size, size, size);
  texture.format = THREE.RedFormat;
  texture.type = THREE.UnsignedByteType;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.wrapR = THREE.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
}

/* ------------------------------------------------------------------ */
/* 环境反射贴图                                                         */
/* ------------------------------------------------------------------ */

export function createEnvironmentTexture(sunDirection: THREE.Vector3): THREE.CanvasTexture {
  const width = 2048;
  const height = 1024;
  const rng = mulberry32(4096);
  const [canvas, context] = createCanvas(width, height);

  const background = context.createLinearGradient(0, 0, 0, height);
  background.addColorStop(0, '#02040a');
  background.addColorStop(0.48, '#050a12');
  background.addColorStop(0.72, '#071623');
  background.addColorStop(1, '#0a1c2b');
  context.fillStyle = background;
  context.fillRect(0, 0, width, height);

  // 地球反照：下半球一层很淡的蓝色与暖色散射
  const earthGlow = context.createRadialGradient(
    width * 0.5,
    height * 1.08,
    height * 0.1,
    width * 0.5,
    height * 1.08,
    height * 0.62,
  );
  earthGlow.addColorStop(0, 'rgba(80, 150, 190, 0.26)');
  earthGlow.addColorStop(0.5, 'rgba(36, 95, 130, 0.1)');
  earthGlow.addColorStop(1, 'rgba(8, 20, 30, 0)');
  context.fillStyle = earthGlow;
  context.fillRect(0, 0, width, height);

  // 太阳：等距圆柱投影中的高亮光斑
  const u = (Math.atan2(sunDirection.z, sunDirection.x) / (Math.PI * 2) + 0.5) % 1;
  const v = 0.5 - Math.asin(sunDirection.y) / Math.PI;
  const sunX = u * width;
  const sunY = v * height;
  const sunGlow = context.createRadialGradient(sunX, sunY, 0, sunX, sunY, 170);
  sunGlow.addColorStop(0, 'rgba(255, 255, 248, 1)');
  sunGlow.addColorStop(0.04, 'rgba(255, 247, 226, 0.95)');
  sunGlow.addColorStop(0.2, 'rgba(255, 230, 190, 0.28)');
  sunGlow.addColorStop(1, 'rgba(255, 220, 170, 0)');
  context.fillStyle = sunGlow;
  context.fillRect(0, 0, width, height);

  // 极弱的星尘，避免金属反射过于干净
  for (let index = 0; index < 500; index += 1) {
    const x = rng() * width;
    const y = rng() * height;
    const alpha = 0.05 + rng() * 0.5;
    context.fillStyle = `rgba(220, 238, 255, ${alpha})`;
    context.fillRect(x, y, 1, 1);
  }

  const texture = canvasTexture(canvas);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  return texture;
}
