/**
 * Procedural canvas textures — keeps NEON BREACH asset-free and instant to
 * load, while still giving the arena readable surface detail.
 */

import * as THREE from 'three';

/** @type {Map<string, THREE.Texture>} */
const cache = new Map();

function makeTexture(key, size, draw, repeat = 1) {
  const cached = cache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  draw(ctx, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeat, repeat);
  texture.anisotropy = 8;
  texture.colorSpace = THREE.SRGBColorSpace;
  cache.set(key, texture);
  return texture;
}

/** Speckled grain used on every surface so nothing looks flat. */
function grain(ctx, size, amount, alpha) {
  for (let i = 0; i < amount; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = Math.random() * 1.8 + 0.3;
    const shade = Math.random();
    ctx.fillStyle = `rgba(${shade > 0.5 ? '255,255,255' : '0,0,0'},${(alpha * Math.random()).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function rivet(ctx, x, y, r = 3, color = 'rgba(180,200,215,0.5)') {
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.beginPath();
  ctx.arc(x + 1, y + 1, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r * 0.82, 0, Math.PI * 2);
  ctx.fill();
}

/* ------------------------------------------------------------------ floor */
export function floorTexture() {
  return makeTexture(
    'floor',
    512,
    (ctx, size) => {
      ctx.fillStyle = '#151c22';
      ctx.fillRect(0, 0, size, size);

      // large tiles
      const tile = size / 4;
      for (let x = 0; x < 4; x++) {
        for (let y = 0; y < 4; y++) {
          const shade = 20 + Math.floor(Math.random() * 12);
          ctx.fillStyle = `rgb(${shade},${shade + 5},${shade + 9})`;
          ctx.fillRect(x * tile + 2, y * tile + 2, tile - 4, tile - 4);
        }
      }

      grain(ctx, size, 2600, 0.075);

      // seams
      ctx.strokeStyle = 'rgba(0,0,0,0.75)';
      ctx.lineWidth = 3;
      for (let i = 0; i <= 4; i++) {
        const p = (i * size) / 4;
        ctx.beginPath();
        ctx.moveTo(p, 0);
        ctx.lineTo(p, size);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, p);
        ctx.lineTo(size, p);
        ctx.stroke();
      }

      // hazard corner marks
      ctx.strokeStyle = 'rgba(46,230,214,0.16)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        const p = (i * size) / 4 + 6;
        ctx.beginPath();
        ctx.moveTo(p, p);
        ctx.lineTo(p + 26, p);
        ctx.moveTo(p, p);
        ctx.lineTo(p, p + 26);
        ctx.stroke();
      }
    },
    9
  );
}

/* ------------------------------------------------------------------- wall */
export function wallTexture() {
  return makeTexture(
    'wall',
    512,
    (ctx, size) => {
      ctx.fillStyle = '#1b242c';
      ctx.fillRect(0, 0, size, size);

      const cols = 4;
      const rows = 6;
      const w = size / cols;
      const h = size / rows;
      for (let c = 0; c < cols; c++) {
        for (let r = 0; r < rows; r++) {
          const shade = 26 + Math.floor(Math.random() * 10);
          ctx.fillStyle = `rgb(${shade},${shade + 7},${shade + 12})`;
          ctx.fillRect(c * w + 3, r * h + 3, w - 6, h - 6);
          rivet(ctx, c * w + 12, r * h + 12, 2.4);
          rivet(ctx, (c + 1) * w - 12, r * h + 12, 2.4);
          rivet(ctx, c * w + 12, (r + 1) * h - 12, 2.4);
          rivet(ctx, (c + 1) * w - 12, (r + 1) * h - 12, 2.4);
        }
      }

      grain(ctx, size, 1800, 0.06);

      // horizontal light strip
      const grad = ctx.createLinearGradient(0, size * 0.46, 0, size * 0.56);
      grad.addColorStop(0, 'rgba(46,230,214,0)');
      grad.addColorStop(0.5, 'rgba(46,230,214,0.34)');
      grad.addColorStop(1, 'rgba(46,230,214,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, size * 0.46, size, size * 0.1);
    },
    2
  );
}

/* ------------------------------------------------------------------- deck */
export function deckTexture() {
  return makeTexture(
    'deck',
    512,
    (ctx, size) => {
      ctx.fillStyle = '#202a33';
      ctx.fillRect(0, 0, size, size);
      grain(ctx, size, 2200, 0.08);

      // tread plate chevrons
      ctx.strokeStyle = 'rgba(150,180,200,0.16)';
      ctx.lineWidth = 3;
      for (let y = 0; y < size; y += 26) {
        for (let x = 0; x < size; x += 52) {
          const ox = y % 52 === 0 ? 0 : 26;
          ctx.beginPath();
          ctx.moveTo(x + ox, y);
          ctx.lineTo(x + ox + 20, y + 12);
          ctx.lineTo(x + ox, y + 24);
          ctx.stroke();
        }
      }

      // border weld
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.lineWidth = 8;
      ctx.strokeRect(4, 4, size - 8, size - 8);
      ctx.strokeStyle = 'rgba(46,230,214,0.2)';
      ctx.lineWidth = 2;
      ctx.strokeRect(14, 14, size - 28, size - 28);
    },
    3
  );
}

/* ------------------------------------------------------------------ metal */
export function metalTexture() {
  return makeTexture(
    'metal',
    512,
    (ctx, size) => {
      ctx.fillStyle = '#182028';
      ctx.fillRect(0, 0, size, size);

      // vertical banding
      for (let x = 0; x < size; x += 32) {
        const shade = 20 + Math.floor(Math.random() * 14);
        ctx.fillStyle = `rgb(${shade},${shade + 6},${shade + 11})`;
        ctx.fillRect(x, 0, 30, size);
      }
      grain(ctx, size, 1600, 0.07);

      // bolts along edges
      for (let i = 0; i < 8; i++) {
        const p = (i + 0.5) * (size / 8);
        rivet(ctx, p, 16, 3.4);
        rivet(ctx, p, size - 16, 3.4);
      }

      // amber warning stripe
      ctx.fillStyle = 'rgba(255,166,43,0.14)';
      ctx.fillRect(0, size * 0.5 - 12, size, 24);
    },
    2
  );
}

/* ------------------------------------------------------------------ crate */
export function crateTexture() {
  return makeTexture(
    'crate',
    512,
    (ctx, size) => {
      ctx.fillStyle = '#2a2117';
      ctx.fillRect(0, 0, size, size);

      const inset = 26;
      ctx.fillStyle = '#3b2f1f';
      ctx.fillRect(inset, inset, size - inset * 2, size - inset * 2);
      grain(ctx, size, 1400, 0.09);

      // X brace
      ctx.strokeStyle = 'rgba(255,166,43,0.5)';
      ctx.lineWidth = 16;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(inset, inset);
      ctx.lineTo(size - inset, size - inset);
      ctx.moveTo(size - inset, inset);
      ctx.lineTo(inset, size - inset);
      ctx.stroke();

      // frame
      ctx.strokeStyle = '#57432a';
      ctx.lineWidth = 20;
      ctx.strokeRect(inset / 2, inset / 2, size - inset, size - inset);

      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.lineWidth = 4;
      ctx.strokeRect(inset, inset, size - inset * 2, size - inset * 2);

      for (const [x, y] of [
        [inset / 2 + 12, inset / 2 + 12],
        [size - inset / 2 - 12, inset / 2 + 12],
        [inset / 2 + 12, size - inset / 2 - 12],
        [size - inset / 2 - 12, size - inset / 2 - 12],
      ]) {
        rivet(ctx, x, y, 4, 'rgba(255,190,90,0.65)');
      }
    },
    1
  );
}

/* --------------------------------------------------------------- concrete */
export function concreteTexture() {
  return makeTexture(
    'concrete',
    512,
    (ctx, size) => {
      ctx.fillStyle = '#2b3138';
      ctx.fillRect(0, 0, size, size);
      grain(ctx, size, 3000, 0.1);

      // stains
      for (let i = 0; i < 14; i++) {
        const x = Math.random() * size;
        const y = Math.random() * size;
        const r = 30 + Math.random() * 70;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, 'rgba(0,0,0,0.22)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }

      // form-work seams
      ctx.strokeStyle = 'rgba(0,0,0,0.4)';
      ctx.lineWidth = 2;
      for (let y = 0; y < size; y += size / 3) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(size, y);
        ctx.stroke();
      }
    },
    2
  );
}

/** Small circular soft sprite used for dust motes and impact puffs. */
export function softDotTexture() {
  const cached = cache.get('dot');
  if (cached) return cached;

  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.42)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  cache.set('dot', texture);
  return texture;
}
