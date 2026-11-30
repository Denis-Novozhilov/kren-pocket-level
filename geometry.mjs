const RAD = Math.PI / 180;
export const LIMIT = 10;
export const LEVEL_TOLERANCE = 0.5;
export const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const elevation = value => Math.asin(clamp(value, -1, 1)) / RAD;

export function fromOrientation(beta, gamma) {
  if (!Number.isFinite(beta) || !Number.isFinite(gamma)) return null;
  const b = beta * RAD, g = gamma * RAD;
  return { x: -Math.cos(b) * Math.sin(g), y: Math.sin(b), z: Math.cos(b) * Math.cos(g) };
}

export function fromMotion(gravity) {
  if (!gravity || ![gravity.x, gravity.y, gravity.z].every(Number.isFinite)) return null;
  const { x, y, z } = gravity;
  const norm = Math.hypot(x, y, z);
  // Ignore strong acceleration and free fall when estimating gravity.
  return norm >= 7 && norm <= 12 ? { x: x / norm, y: y / norm, z: z / norm } : null;
}

export function toScreen({ x, y, z }, angle) {
  const c = Math.cos(angle * RAD), s = Math.sin(angle * RAD);
  return { x: c * x - s * y, y: s * x + c * y, z };
}

// Apply the shortest 3-D rotation that brings the saved reference back to vertical.
function relativeTo(point, ref) {
  if (!ref) return point;
  if (ref.z < -0.99999999) return { x: point.x, y: -point.y, z: -point.z };
  const projection = (ref.x * point.x + ref.y * point.y) / (1 + ref.z);
  return {
    x: point.x - ref.x * (point.z + projection),
    y: point.y - ref.y * (point.z + projection),
    z: ref.x * point.x + ref.y * point.y + ref.z * point.z
  };
}

export function planeReading(point, ref, angle) {
  const v = toScreen(relativeTo(point, ref), angle);
  const horizontal = Math.hypot(v.x, v.y);
  const tilt = Math.atan2(horizontal, Math.abs(v.z)) / RAD;
  return {
    tilt, x: elevation(v.x), y: elevation(v.y),
    plotX: horizontal ? tilt * v.x / horizontal : 0,
    plotY: horizontal ? tilt * v.y / horizontal : 0
  };
}

export function longEdge(point, naturalPortrait) {
  return elevation(naturalPortrait ? point.y : point.x);
}

export function edgeReading(point, zero, angle, naturalPortrait) {
  const edge = naturalPortrait ? {x:0,y:1,z:0} : {x:1,y:0,z:0};
  const dir = toScreen(edge, angle);
  const horizontal = Math.abs(dir.x) > Math.abs(dir.y);
  const sign = Math.sign(horizontal ? dir.x : dir.y);
  let tilt = (longEdge(point, naturalPortrait) - (zero ?? 0)) * sign;
  if (tilt > 90) tilt -= 180;
  if (tilt < -90) tilt += 180;
  return { tilt, plotX: horizontal ? tilt : 0, plotY: horizontal ? 0 : tilt };
}

export function demoPoint(x, y) {
  const vx = Math.sin(x * RAD), vy = Math.sin(y * RAD);
  return { x:vx, y:vy, z:Math.sqrt(Math.max(0, 1 - vx*vx - vy*vy)) };
}
