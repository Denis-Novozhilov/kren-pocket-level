import { LEVEL_TOLERANCE, LIMIT } from './geometry.mjs';

const SIZE = 360;
const CENTER = SIZE / 2;
const TRACK = 132;
const BUBBLE_RADIUS = 30;
const RIM_RADIUS = 168;
const TARGET_RADIUS = BUBBLE_RADIUS + TRACK * LEVEL_TOLERANCE / LIMIT;
const TAU = 2 * Math.PI;

function circle(ctx, x, y, radius, color, width = 1, fill = false) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
  if (fill) {
    ctx.fillStyle = color;
    ctx.fill();
  } else {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
}

function line(ctx, x1, y1, x2, y2, color, width = 1) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function drawFace(ctx, colors) {
  circle(ctx, CENTER, CENTER, RIM_RADIUS, colors['dial-face'], 1, true);
  circle(ctx, CENTER, CENTER, RIM_RADIUS, colors.rim, 2);
  circle(ctx, CENTER, CENTER, 144, colors.crosshair);
  line(ctx, 0, CENTER, SIZE, CENTER, colors.crosshair);
  line(ctx, CENTER, 0, CENTER, SIZE, colors.crosshair);

  for (let degrees = 0; degrees < 360; degrees += 3) {
    const rad = degrees * Math.PI / 180;
    const major = degrees % 45 === 0;
    const inner = major ? 152 : degrees % 15 === 0 ? 158 : 162;
    const x = Math.sin(rad);
    const y = -Math.cos(rad);
    line(ctx, CENTER + inner * x, CENTER + inner * y,
      CENTER + RIM_RADIUS * x, CENTER + RIM_RADIUS * y, colors.tick, major ? 2 : 1);
  }

  ctx.fillStyle = colors.numeral;
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Y+', CENTER + 14, 49);
  ctx.fillText('Y−', CENTER + 14, SIZE - 49);
  ctx.fillText('X−', 51, CENTER - 10);
  ctx.fillText('X+', SIZE - 51, CENTER - 10);
  circle(ctx, CENTER, CENTER, TARGET_RADIUS, colors.rim, 1.5);
}

function drawBubble(ctx, x, y, colors) {
  const gradient = ctx.createLinearGradient(x, y - BUBBLE_RADIUS, x, y + BUBBLE_RADIUS);
  gradient.addColorStop(0, colors['bubble-top']);
  gradient.addColorStop(.55, colors['bubble-mid']);
  gradient.addColorStop(1, colors['bubble-bottom']);
  circle(ctx, x, y, BUBBLE_RADIUS, gradient, 1, true);
  circle(ctx, x, y, BUBBLE_RADIUS, colors['bubble-rim'], 1.8);
  ctx.beginPath();
  ctx.ellipse(x - 6, y - 12, 10, 4, -.1, 0, TAU);
  ctx.fillStyle = colors['bubble-glint'];
  ctx.fill();
}

export function createGauge(canvas) {
  const ctx = canvas.getContext('2d');
  const face = document.createElement('canvas');
  let colors, cachedTheme, cachedSize = 0, reading = null;

  function paint() {
    const size = Math.round(canvas.getBoundingClientRect().width * Math.min(window.devicePixelRatio || 1, 3));
    if (!size) return;
    const theme = document.documentElement.dataset.theme;
    if (cachedSize !== size || cachedTheme !== theme) {
      if (!colors || cachedTheme !== theme) {
        const style = getComputedStyle(canvas);
        colors = {};
        for (const token of ['dial-face', 'rim', 'tick', 'crosshair', 'numeral', 'ink',
          'bubble-top', 'bubble-mid', 'bubble-bottom', 'bubble-rim', 'bubble-glint']) {
          colors[token] = style.getPropertyValue('--' + token).trim();
        }
      }
      if (cachedSize !== size) canvas.width = canvas.height = size;
      face.width = face.height = size;
      const base = face.getContext('2d');
      base.setTransform(size / SIZE, 0, 0, size / SIZE, 0, 0);
      drawFace(base, colors);
      cachedSize = size;
      cachedTheme = theme;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(face, 0, 0);
    ctx.setTransform(size / SIZE, 0, 0, size / SIZE, 0, 0);
    if (reading) {
      const scale = TRACK / Math.max(LIMIT, Math.hypot(reading.plotX, reading.plotY));
      drawBubble(ctx, CENTER + reading.plotX * scale, CENTER - reading.plotY * scale, colors);
    }
    line(ctx, CENTER - 8, CENTER, CENTER + 8, CENTER, colors.ink, 1.25);
    line(ctx, CENTER, CENTER - 8, CENTER, CENTER + 8, colors.ink, 1.25);
  }

  function update(value) {
    reading = value;
    paint();
  }

  function position(event) {
    const bounds = canvas.getBoundingClientRect();
    const x = ((event.clientX - bounds.left) / bounds.width * SIZE - CENTER) * LIMIT / TRACK;
    const y = (CENTER - (event.clientY - bounds.top) / bounds.height * SIZE) * LIMIT / TRACK;
    const factor = Math.max(1, Math.hypot(x, y) / LIMIT);
    return { x: x / factor, y: y / factor };
  }

  if ('ResizeObserver' in window) new ResizeObserver(paint).observe(canvas);
  else window.addEventListener('resize', paint);
  return { update, position, redraw: paint };
}
