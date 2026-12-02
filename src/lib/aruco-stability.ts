import { quadMapping, type Point } from "./fretboard-calibration";

export function markerCrop(points: Point[], width: number, height: number) {
  const xs = points.map((point) => point.x), ys = points.map((point) => point.y);
  const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  const margin = Math.max(24, span * 0.75);
  const x = Math.max(0, Math.floor(Math.min(...xs) - margin));
  const y = Math.max(0, Math.floor(Math.min(...ys) - margin));
  return {
    x, y,
    width: Math.min(width, Math.ceil(Math.max(...xs) + margin)) - x,
    height: Math.min(height, Math.ceil(Math.max(...ys) + margin)) - y,
  };
}

function center(points: Point[]) {
  return { x: points.reduce((sum, p) => sum + p.x, 0) / 4, y: points.reduce((sum, p) => sum + p.y, 0) / 4 };
}

function median(a: number, b: number, c: number) {
  return Math.max(Math.min(a, b), Math.min(Math.max(a, b), c));
}

function perspectiveOffset(points: Point[]) {
  const [a, b, c, d] = points;
  return { x: (a.x - b.x + c.x - d.x) / 4, y: (a.y - b.y + c.y - d.y) / 4 };
}

export function stabilizeMarkerPerspective(raw: Point[], stable: Point[]) {
  const measured = perspectiveOffset(raw), filtered = perspectiveOffset(stable);
  const dx = filtered.x - measured.x, dy = filtered.y - measured.y;
  const [a, b] = raw;
  if (Math.hypot(dx, dy) > Math.max(2, Math.hypot(a.x - b.x, a.y - b.y) * 0.04)) return raw;
  // Use the current frame's position and rotation for the hand sample.
  const corrected = raw.map((p, index) => ({
    x: p.x + (index % 2 ? -dx : dx),
    y: p.y + (index % 2 ? -dy : dy),
  }));
  return quadMapping(corrected) ? corrected : raw;
}

export function makeMarkerFilter(boardProbes: readonly Point[] = []) {
  let stable: Point[] | null = null;
  let pending: Point[] | null = null;
  let previousTime = 0;
  let previousMotion: Point | null = null;
  let moving = false;
  let quietFrames = 0;
  const shapes: Point[][] = [];

  return function filter(raw: Point[], time: number, reset = false) {
    const rawPose = quadMapping(raw);
    if (!rawPose) return null;
    const nextOrigin = center(raw);
    if (reset || !stable || time - previousTime > 350) {
      shapes.length = 0;
      shapes.push(raw.map((point) => ({ x: point.x - nextOrigin.x, y: point.y - nextOrigin.y })));
      pending = null;
      previousMotion = null;
      moving = false;
      quietFrames = 0;
      previousTime = time;
      return stable = raw;
    }
    const previous = stable;
    const origin = center(previous);
    const span = stable.reduce((sum, p) => sum + Math.hypot(p.x - origin.x, p.y - origin.y), 0) / 4;
    const dx = nextOrigin.x - origin.x, dy = nextOrigin.y - origin.y;
    const residuals = raw.map((p, index) => Math.hypot(p.x - previous[index].x - dx, p.y - previous[index].y - dy));
    const deformation = Math.max(...residuals);
    const typical = [...residuals].sort((a, b) => a - b)[2];
    if (deformation > Math.max(4, span * 0.16) && deformation > typical * 1.6) {
      const repeated = pending?.every((p, index) => Math.hypot(p.x - raw[index].x, p.y - raw[index].y) < Math.max(3, span * 0.12));
      pending = raw;
      if (!repeated) return null;
    } else {
      pending = null;
    }
    // Stabilize the marker's shape independently of its center. Corner noise is amplified far down the neck.
    shapes.push(raw.map((point) => ({ x: point.x - nextOrigin.x, y: point.y - nextOrigin.y })));
    if (shapes.length > 3) shapes.shift();
    const [a, b, c] = shapes;
    const measured = c ? c.map((point, index) => ({
      x: nextOrigin.x + median(a[index].x, b[index].x, point.x),
      y: nextOrigin.y + median(a[index].y, b[index].y, point.y),
    })) : raw;
    const measuredPose = quadMapping(measured) ?? rawPose;
    const elapsed = Math.min(80, Math.max(1, time - previousTime));
    previousTime = time;
    const stablePose = quadMapping(previous);
    let motion = { x: dx, y: dy };
    for (const probe of boardProbes) {
      const before = stablePose?.project(probe.x, probe.y);
      const after = measuredPose.project(probe.x, probe.y);
      if (!before || !after) return null;
      const x = after.x - before.x, y = after.y - before.y;
      if (x * x + y * y > motion.x * motion.x + motion.y * motion.y) motion = { x, y };
    }
    const speed = Math.hypot(motion.x, motion.y);
    const deadband = Math.max(4, span * 0.09);
    if (speed < deadband) {
      if (++quietFrames >= 2) moving = false;
      previousMotion = null;
      return stable;
    }
    quietFrames = 0;
    const sustained = previousMotion && (motion.x * previousMotion.x + motion.y * previousMotion.y)
      > 0.55 * speed * Math.hypot(previousMotion.x, previousMotion.y);
    previousMotion = motion;
    if (!sustained && (!moving || speed < deadband * 2)) {
      moving = false;
      return stable;
    }
    moving = true;
    const translation = 1 - Math.exp(-elapsed / 24);
    const shape = 1 - Math.exp(-elapsed / (speed > deadband * 3 ? 46 : 105));
    const goal = measuredPose === rawPose ? raw : measured;
    // A small non-parallel corner change can throw targets several strings away.
    // Let the rigid motion follow quickly and give the perspective correction its own threshold.
    const oldPerspective = perspectiveOffset(previous), newPerspective = perspectiveOffset(goal);
    const skewX = newPerspective.x - oldPerspective.x, skewY = newPerspective.y - oldPerspective.y;
    const skew = Math.hypot(skewX, skewY);
    const perspective = skew < Math.max(0.32, span * 0.009) ? 0
      : 1 - Math.exp(-elapsed / (skew > Math.max(1.8, span * 0.04) ? 66 : 185));
    const next = previous.map((p, index) => {
      const sign = index % 2 ? -1 : 1;
      return {
        x: p.x + dx * translation + (goal[index].x - p.x - dx) * shape + sign * skewX * (perspective - shape),
        y: p.y + dy * translation + (goal[index].y - p.y - dy) * shape + sign * skewY * (perspective - shape),
      };
    });
    return stable = quadMapping(next) ? next : stable;
  };
}
