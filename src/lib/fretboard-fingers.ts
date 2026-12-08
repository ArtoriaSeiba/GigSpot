import { fretPosition, type Point } from "./fretboard-calibration";

export const fingertips = [4, 8, 12, 16, 20];

export function frettingHandCrop(board: readonly Point[], width: number, height: number, previous?: { x: number; y: number; width: number; height: number } | null) {
  if (board.length !== 4) return null;
  const xs = board.map((p) => p.x), ys = board.map((p) => p.y);
  const left = Math.min(...xs), top = Math.min(...ys);
  const across = Math.max(Math.hypot(board[0].x - board[1].x, board[0].y - board[1].y),
    Math.hypot(board[2].x - board[3].x, board[2].y - board[3].y));
  const margin = Math.max(55, across * 1.9);
  const x = Math.max(0, Math.floor(left - margin)), y = Math.max(0, Math.floor(top - margin));
  const w = Math.min(width, Math.ceil(Math.max(...xs) + margin)) - x;
  const h = Math.min(height, Math.ceil(Math.max(...ys) + margin)) - y;
  if (w < 96 || h < 96 || w * h > width * height * 0.85) return null;
  // A nearly identical crop keeps the model's tracking coordinates steady between frames.
  if (previous && previous.x + previous.width <= width && previous.y + previous.height <= height
    && Math.abs(previous.x - x) < 22 && Math.abs(previous.y - y) < 22
    && Math.abs(previous.x + previous.width - x - w) < 24 && Math.abs(previous.y + previous.height - y - h) < 24) return previous;
  return { x, y, width: w, height: h };
}

export type FretTarget = { string: number; fret: number; finger: number; barre: boolean };

export function fingerPad(tip: Point, joint: Point) {
  return { x: tip.x + (joint.x - tip.x) * 0.5, y: tip.y + (joint.y - tip.y) * 0.5 };
}

export function fretContactArea(target: FretTarget, retained = false) {
  const string = target.string / 5;
  const lane = retained ? 0.099 : 0.093;
  const near = fretPosition(target.fret - 1), far = fretPosition(target.fret);
  // Widen along the fret more than across it. Adjacent string lanes still never overlap.
  const edge = (far - near) * (retained ? 0.22 : 0.10);
  return { left: string - lane, right: string + lane, near: near - edge, far: far + edge };
}

function contactPad(tip: Point, joint: Point | null | undefined, target?: FretTarget) {
  if (!joint) return tip;
  if (target) {
    const fretWidth = fretPosition(target.fret) - fretPosition(target.fret - 1);
    // Estimate contact along the visible last segment of a curled finger.
    const dx = (joint.x - tip.x) * 0.72;
    const dy = (joint.y - tip.y) * 0.72;
    const fraction = Math.min(1, 0.099 / Math.max(0.099, Math.abs(dx)), fretWidth * 0.54 / Math.max(fretWidth * 0.54, Math.abs(dy)));
    return { x: tip.x + fraction * dx, y: tip.y + fraction * dy };
  }
  const pad = fingerPad(tip, joint);
  // A modeled pad cannot reach over from the center of the next string.
  return { x: tip.x + Math.max(-0.075, Math.min(0.075, pad.x - tip.x)), y: pad.y };
}

function fretOverlap(from: Point, to: Point, target: FretTarget, retained = false) {
  const { left, right, near, far } = fretContactArea(target, retained);
  // String lanes have a gap between them. A point on a neighboring string never counts.
  let enter = 0, exit = 1;
  for (const [start, end, lower, upper] of [
    [from.x, to.x, left, right],
    [from.y, to.y, near, far],
  ]) {
    const delta = end - start;
    if (Math.abs(delta) < 1e-8) {
      if (start < lower || start > upper) return null;
      continue;
    }
    const a = (lower - start) / delta, b = (upper - start) / delta;
    enter = Math.max(enter, Math.min(a, b));
    exit = Math.min(exit, Math.max(a, b));
    if (enter > exit) return null;
  }
  return { enter, exit };
}

function closeToOtherString(tip: Point, string: number) {
  const nearest = Math.round(tip.x * 5);
  return nearest >= 0 && nearest < 6 && nearest !== string && Math.abs(tip.x - nearest / 5) <= 0.035;
}

function contactScore(tip: Point, joint: Point | null | undefined, target: FretTarget, retained = false) {
  const standard = contactPad(tip, joint);
  const direct = fretOverlap(tip, standard, target, retained);
  // The extended pad earns a match only when the visible fingertip is clear of the neighboring string.
  const pad = direct ? standard : contactPad(tip, joint, target);
  const overlap = direct ?? (!closeToOtherString(tip, target.string) ? fretOverlap(tip, pad, target, retained) : null);
  if (!overlap) return null;
  const dx = pad.x - tip.x, dy = pad.y - tip.y;
  const center = target.string / 5;
  const fraction = Math.abs(dx) < 1e-8 ? overlap.enter : Math.max(overlap.enter, Math.min(overlap.exit, (center - tip.x) / dx));
  const halfWindow = (fretPosition(target.fret) - fretPosition(target.fret - 1)) / 2;
  const mid = fretPosition(target.fret) - halfWindow;
  return Math.abs(tip.x + fraction * dx - center) / 0.1
    + 0.15 * Math.abs(tip.y + fraction * dy - mid) / halfWindow + (direct ? 0 : 0.2);
}

const indexKnuckles = [5, 6, 7, 8];

function barreContact(hand: readonly (Point | null)[], target: FretTarget, retained = false) {
  const fretSpan = fretPosition(target.fret) - fretPosition(target.fret - 1);
  for (let index = 6; index <= 8; index++) {
    const a = hand[index - 1], b = hand[index];
    if (!a || !b) continue;
    if (fretOverlap(a, b, target, retained)) return true;
    // A straight index covers slightly beyond its landmark centerline. Keep
    // the allowance across the strings only, not toward a neighboring fret.
    if (Math.abs(b.x - a.x) < 0.075 || Math.abs(b.y - a.y) > fretSpan * 0.38) continue;
    const center = target.string / 5;
    const edge = a.x < b.x ? { left: a, right: b } : { left: b, right: a };
    if ((center < edge.left.x && fretOverlap({ ...edge.left, x: edge.left.x - 0.035 }, edge.left, target, retained))
      || (center > edge.right.x && fretOverlap(edge.right, { ...edge.right, x: edge.right.x + 0.035 }, target, retained))) return true;
  }
  return false;
}

export function retainedFretPosition(hand: readonly (Point | null)[], target: FretTarget, finger: number) {
  const tipIndex = fingertips[finger], tip = hand[tipIndex], joint = hand[tipIndex - 1];
  if (target.barre) return barreContact(hand, target, true);
  return Boolean(tip && contactScore(tip, joint, target, true) !== null);
}

export function clearlyMovedFromFret(hand: readonly (Point | null)[], target: FretTarget, finger: number) {
  if (target.barre) {
    const points = indexKnuckles.flatMap((index) => hand[index] ?? []);
    if (points.length < 3) return false;
    const { left, right, near, far } = fretContactArea(target, true);
    return points.every((point) => point.x < left - 0.035)
      || points.every((point) => point.x > right + 0.035)
      || points.every((point) => point.y < near)
      || points.every((point) => point.y > far);
  }
  const tip = hand[fingertips[finger]];
  if (!tip) return false;
  const joint = hand[fingertips[finger] - 1];
  const pad = contactPad(tip, joint);
  const string = target.string / 5;
  if (closeToOtherString(tip, target.string)) return true;
  const near = fretPosition(target.fret - 1), far = fretPosition(target.fret);
  const margin = (far - near) * 0.23;
  return [tip, pad].every((p) => Math.abs(p.x - string) > 0.13 || p.y < near - margin || p.y > far + margin);
}

export function partiallyHiddenFret(
  hand: readonly (Point | null)[],
  lastReliable: readonly (Point | null)[],
  target: FretTarget,
  finger: number,
) {
  if (target.barre) {
    // Keep an already confirmed barre briefly when part of the index drops
    // out. Two surviving knuckles must agree on a small, stable translation.
    if (!indexKnuckles.some((index) => !hand[index])) return false;
    const fretSpan = fretPosition(target.fret) - fretPosition(target.fret - 1);
    const shifts = indexKnuckles.flatMap((index) => {
      const point = hand[index], old = lastReliable[index];
      return point && old ? [{ x: point.x - old.x, y: point.y - old.y }] : [];
    });
    if (shifts.length < 2 || shifts.some((shift) => Math.abs(shift.x) > 0.045 || Math.abs(shift.y) > fretSpan * 0.18)) return false;
    const dx = shifts.reduce((sum, shift) => sum + shift.x, 0) / shifts.length;
    const dy = shifts.reduce((sum, shift) => sum + shift.y, 0) / shifts.length;
    if (shifts.some((shift) => Math.abs(shift.x - dx) > 0.024 || Math.abs(shift.y - dy) > fretSpan * 0.09)) return false;
    const estimated = lastReliable.map((point, index) => hand[index] ?? (point ? { x: point.x + dx, y: point.y + dy } : null));
    return barreContact(estimated, target, true);
  }
  const index = fingertips[finger], oldTip = lastReliable[index], oldJoint = lastReliable[index - 1];
  const tip = hand[index], joint = hand[index - 1];
  if (!oldTip || !oldJoint || !joint) return false;
  const jointDx = joint.x - oldJoint.x, jointDy = joint.y - oldJoint.y;
  const fretSpan = fretPosition(target.fret) - fretPosition(target.fret - 1);
  if (Math.abs(jointDx) > 0.045 || Math.abs(jointDy) > fretSpan * 0.18) return false;
  const expected = { x: oldTip.x + jointDx, y: oldTip.y + jointDy };
  // A tip on a neighboring string is clear evidence of movement.
  if (tip && Math.abs(tip.x - target.string / 5) > 0.12) return false;
  if (tip && Math.abs(tip.y - expected.y) < fretSpan * 0.15 && Math.abs(tip.x - expected.x) < 0.045) return false;
  return contactScore(expected, joint, target, true) !== null;
}

const confirmWindowMs = 250;
const matchGraceMs = 430;
const releaseEvidenceMs = 80;
const releaseIfLostMs = 170;
type FretFeedback = { finger: number; last: number; confirmed: boolean; movedAt?: number };

export function updateFretFeedback(previous: FretFeedback | undefined, finger: number | undefined, time: number, moved: boolean): FretFeedback | undefined {
  if (finger !== undefined) {
    return previous && (previous.confirmed
      ? time - previous.last < matchGraceMs
      : previous.finger === finger && time - previous.last <= confirmWindowMs)
      ? { ...previous, finger, last: time, confirmed: true, movedAt: undefined }
      : { finger, last: time, confirmed: false };
  }
  if (!previous?.confirmed || time - previous.last >= matchGraceMs) return;
  if (!moved) return { ...previous, movedAt: undefined };
  const movedAt = previous.movedAt ?? time;
  return time - movedAt >= releaseEvidenceMs ? undefined : { ...previous, movedAt };
}

export function fretFeedbackState(feedback: FretFeedback | undefined, time: number, obscured = false) {
  if (!feedback?.confirmed || time - feedback.last >= matchGraceMs + 100) return obscured ? "uncertain" : "waiting";
  if (time - feedback.last >= matchGraceMs || (obscured && time - feedback.last >= releaseIfLostMs)) return "uncertain";
  return "matched";
}

export function matchFretTargets(hand: readonly (Point | null)[], targets: readonly FretTarget[], previous: readonly (FretFeedback | undefined)[] = []) {
  const matches = new Map<number, number>();
  const hasBarre = targets.some((target) => target.barre);
  const candidates = targets.filter((target) => !target.barre).map((target) => ({
    target,
    fingers: (hasBarre ? [2, 3, 4] : [1, 2, 3, 4]).flatMap((finger) => {
      const tip = hand[fingertips[finger]], joint = hand[fingertips[finger] - 1];
      const score = tip ? contactScore(tip, joint, target) : null;
      if (score === null) return [];
      return [{ finger, score: score + (finger === target.finger ? 0 : 0.12)
        - (previous[target.string]?.confirmed && previous[target.string]?.finger === finger ? 0.24 : 0) }];
    }),
  }));

  // There are only four fingers. Keep the strongest assignment for each used-finger mask.
  type Assignment = { score: number; fingers: number[] };
  let assignments = new Map<number, Assignment>([[0, { score: 0, fingers: [] }]]);
  for (const candidate of candidates) {
    const next = new Map<number, Assignment>();
    for (const [mask, assignment] of assignments) {
      for (const { finger, score } of [{ finger: 0, score: 8 }, ...candidate.fingers]) {
        const bit = finger ? 1 << (finger - 1) : 0;
        if (mask & bit) continue;
        const key = mask | bit, cost = assignment.score + score;
        if (cost < (next.get(key)?.score ?? Infinity)) next.set(key, { score: cost, fingers: [...assignment.fingers, finger] });
      }
    }
    assignments = next;
  }
  const ordered = [...assignments.values()].reduce((best, option) => option.score < best.score ? option : best);
  ordered.fingers.forEach((finger, index) => {
    if (finger) matches.set(candidates[index].target.string, finger);
  });

  for (const target of targets.filter((target) => target.barre)) {
    if (barreContact(hand, target)) matches.set(target.string, 1);
  }
  return matches;
}

export function chooseFrettingHand(
  hands: Point[][],
  handedness: readonly ({ categoryName: string; score: number } | undefined)[],
  expected: "Left" | "Right",
  distanceToBoard: (point: Point) => number,
  swapLabels = false,
) {
  const expectedLabel = swapLabels ? expected === "Left" ? "Right" : "Left" : expected;
  const candidates = hands.flatMap((hand, index) => {
    const distances = fingertips.slice(1).map((tip) =>
      hand[tip] ? distanceToBoard(hand[tip]) : Infinity).sort((a, b) => a - b);
    // Require two tips near the playable neck. A label alone cannot qualify the strumming hand.
    const distance = distances[1];
    if (!(distance <= 0.32)) return [];
    const category = handedness[index];
    return [{ hand, distance, labelMatches: category?.categoryName === expectedLabel && category.score >= 0.6 }];
  }).sort((a, b) => a.distance - b.distance);
  const nearest = candidates[0];
  if (!nearest) return null;

  // Projected fretboard contact is mirror-invariant. Only override the handedness
  // model when one hand is clearly on the neck; labels break close calls.
  if (nearest.distance <= 0.12 && (!candidates[1] || candidates[1].distance - nearest.distance >= 0.16)) {
    return nearest.hand;
  }
  return candidates.find(({ labelMatches }) => labelMatches)?.hand ?? null;
}
