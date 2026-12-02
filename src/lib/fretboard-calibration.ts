export type Point = { x: number; y: number };
export type GuitarCalibration = { id: string; name: string; anchors: Point[]; referenceFret?: 3 | 5 };
export const calibrationFret = 5;

// Map the unit square to four ordered corners, including perspective.
export function quadMapping(points: readonly Point[]) {
  if (points.length !== 4 || points.some(({ x, y }) => !Number.isFinite(x) || !Number.isFinite(y))) return null;
  const [p0, p1, p2, p3] = points;
  const turns = points.map((p, i) => {
    const q = points[(i + 1) % 4], r = points[(i + 2) % 4];
    return (q.x - p.x) * (r.y - q.y) - (q.y - p.y) * (r.x - q.x);
  });
  if (!turns.every((turn) => turn > 1e-8) && !turns.every((turn) => turn < -1e-8)) return null;
  const dx = p0.x - p1.x + p2.x - p3.x, dy = p0.y - p1.y + p2.y - p3.y;
  const u = p1.x - p2.x, v = p3.x - p2.x, w = p1.y - p2.y, z = p3.y - p2.y;
  const determinant = u * z - v * w;
  if (Math.abs(determinant) < 1e-8) return null;
  const g = (dx * z - v * dy) / determinant, h = (u * dy - dx * w) / determinant;
  const a = p1.x * (1 + g) - p0.x, b = p3.x * (1 + h) - p0.x;
  const d = p1.y * (1 + g) - p0.y, e = p3.y * (1 + h) - p0.y;

  return {
    project(x: number, y: number): Point | null {
      const scale = g * x + h * y + 1;
      if (scale <= 1e-6) return null;
      return { x: (a * x + b * y + p0.x) / scale, y: (d * x + e * y + p0.y) / scale };
    },
    unproject({ x, y }: Point): Point | null {
      const ax = a - x * g, bx = b - x * h, ay = d - y * g, by = e - y * h;
      const det = ax * by - bx * ay;
      if (Math.abs(det) < 1e-8) return null;
      return { x: ((x - p0.x) * by - bx * (y - p0.y)) / det, y: (ax * (y - p0.y) - (x - p0.x) * ay) / det };
    },
  };
}

export function fretPosition(fret: number) {
  return (1 - 2 ** (-fret / 12)) / (1 - 2 ** (-3 / 12));
}

export function fretCenter(fret: number) {
  const near = fretPosition(fret - 1), far = fretPosition(fret);
  return near + (far - near) * 0.68;
}

export function basicFretboard(corners: readonly Point[], offset: number, spacing: number, width: number, invert: boolean) {
  const [a, b, c, d] = corners;
  const markerWidth = Math.hypot(b.x - a.x, b.y - a.y);
  const neck = { x: (c.x + d.x - a.x - b.x) / 2, y: (c.y + d.y - a.y - b.y) / 2 };
  const across = { x: (b.x + c.x - a.x - d.x) / 2, y: (b.y + c.y - a.y - d.y) / 2 };
  const neckLength = Math.hypot(neck.x, neck.y), acrossLength = Math.hypot(across.x, across.y);
  if (!markerWidth || !neckLength || !acrossLength) return null;
  const along = markerWidth * (invert ? -1 : 1) / neckLength;
  const cross = markerWidth * width / acrossLength;
  const nut = { x: (c.x + d.x) / 2 + neck.x * along * offset, y: (c.y + d.y) / 2 + neck.y * along * offset };
  // Use the same board coordinates as a calibrated profile, with y = 1 at fret 3.
  return quadMapping([[-0.5, 0], [0.5, 0], [0.5, 3], [-0.5, 3]].map(([string, fret]) => ({
    x: nut.x + across.x * string * cross + neck.x * along * spacing * fret,
    y: nut.y + across.y * string * cross + neck.y * along * spacing * fret,
  })));
}

function fitSixAnchors(anchors: readonly Point[]) {
  const middle = fretPosition(3) / fretPosition(5);
  const positions = [[0, 0], [1, 0], [1, middle], [0, middle], [1, 1], [0, 1]];
  if (!quadMapping(anchors.slice(0, 4)) || !quadMapping([anchors[0], anchors[1], anchors[4], anchors[5]])) return null;
  // Fit one projective transform to both strings at all three fret wires.
  const rows = positions.flatMap(([x, y], index) => {
    const point = anchors[index];
    return [[x, y, 1, 0, 0, 0, -x * point.x, -y * point.x, point.x],
      [0, 0, 0, x, y, 1, -x * point.y, -y * point.y, point.y]];
  });
  const system = Array.from({ length: 8 }, (_, i) =>
    Array.from({ length: 9 }, (_, j) => rows.reduce((sum, row) => sum + row[i] * row[j], 0)));
  for (let col = 0; col < 8; col++) {
    let pivot = col;
    for (let row = col + 1; row < 8; row++) {
      if (Math.abs(system[row][col]) > Math.abs(system[pivot][col])) pivot = row;
    }
    if (Math.abs(system[pivot][col]) < 1e-9) return null;
    [system[col], system[pivot]] = [system[pivot], system[col]];
    const scale = system[col][col];
    system[col] = system[col].map((value) => value / scale);
    for (let row = 0; row < 8; row++) {
      if (row === col) continue;
      const factor = system[row][col];
      system[row] = system[row].map((value, j) => value - factor * system[col][j]);
    }
  }
  const [a, b, c, d, e, f, g, h] = system.map((row) => row[8]);
  const corners: Point[] = [];
  for (const [x, y] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
    const scale = 1 + g * x + h * y;
    if (scale <= 1e-6) return null;
    corners.push({ x: (a * x + b * y + c) / scale, y: (d * x + e * y + f) / scale });
  }
  const fit = quadMapping(corners);
  if (!fit || anchors.some((anchor, index) => {
    const point = fit.unproject(anchor);
    return !point || Math.abs(point.x - positions[index][0]) > 0.22 || Math.abs(point.y - positions[index][1]) > 0.16;
  })) return null;
  return fit;
}

export function calibratedFretboard(anchors: readonly Point[], referenceFret: 3 | 5 = 3) {
  const sixPoints = anchors.length === 6;
  const board = sixPoints ? fitSixAnchors(anchors) : quadMapping(anchors);
  if (!board) return null;
  const length = fretPosition(sixPoints ? calibrationFret : referenceFret);
  return {
    project: (x: number, y: number) => board.project(x, y / length),
    unproject(point: Point) {
      const projected = board.unproject(point);
      return projected && { x: projected.x, y: projected.y * length };
    },
  };
}

// The preview is letterboxed with object-fit: contain.
export function videoPoint(x: number, y: number, width: number, height: number, videoWidth: number, videoHeight: number) {
  if (!videoWidth || !videoHeight) return null;
  const scale = Math.min(width / videoWidth, height / videoHeight);
  if (scale <= 0) return null;
  const point = { x: (x - (width - videoWidth * scale) / 2) / scale, y: (y - (height - videoHeight * scale) / 2) / scale };
  return point.x >= 0 && point.x <= videoWidth && point.y >= 0 && point.y <= videoHeight ? point : null;
}

export const calibrationStorageKey = "gigspot-rehearsal-calibration-v1";

export function readGuitarCalibrations(): { profiles: GuitarCalibration[]; selected: string } {
  try {
    const saved = JSON.parse(localStorage.getItem(calibrationStorageKey) ?? "null");
    const profiles = Array.isArray(saved?.profiles) ? saved.profiles.filter((profile: GuitarCalibration) =>
      typeof profile?.id === "string" && typeof profile.name === "string"
      && (profile.referenceFret === undefined || profile.referenceFret === 3 || profile.referenceFret === 5)
      && Array.isArray(profile.anchors) && profile.anchors.every((point) => point && typeof point === "object")
      && calibratedFretboard(profile.anchors, profile.referenceFret),
    ) as GuitarCalibration[] : [];
    return { profiles, selected: profiles.some(({ id }) => id === saved?.selected) ? saved.selected : "" };
  } catch {
    return { profiles: [], selected: "" };
  }
}
