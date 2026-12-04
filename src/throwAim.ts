// Turns a swipe on the screen into an Illini Ball throw, and decides whether it hits the animal.
// All positions are screen pixels, with y growing downward.

export interface ScreenSpot {
  x: number;
  y: number;
}

export interface Swipe {
  start: ScreenSpot;
  end: ScreenSpot;
}

// A swipe has to travel this far upward to count as a throw, so taps and small wiggles don't waste balls.
export const MIN_THROW_PIXELS = 60;
// Throws are forgiving: they hit if they pass within the card's width plus this much.
const AIM_SLACK_PIXELS = 24;
const AIM_SLACK_SHARE = 0.3;

export function isThrow({ start, end }: Swipe): boolean {
  return start.y - end.y >= MIN_THROW_PIXELS;
}

// How far the throw's straight path passes from the target, in pixels. Negative means the target is to
// the left of the path (the ball goes by on its right); positive means the target is to the right.
export function missDistance({ start, end }: Swipe, target: ScreenSpot): number {
  const directionX = end.x - start.x;
  const directionY = end.y - start.y;
  const length = Math.hypot(directionX, directionY);
  const toTargetX = target.x - start.x;
  const toTargetY = target.y - start.y;
  // The cross product gives the sideways distance from the throw's straight line to the target.
  return (directionX * toTargetY - directionY * toTargetX) / length;
}

export function throwHits(swipe: Swipe, target: ScreenSpot, targetHalfWidth: number): boolean {
  if (!isThrow(swipe)) {
    return false;
  }
  const directionX = swipe.end.x - swipe.start.x;
  const directionY = swipe.end.y - swipe.start.y;
  const isTowardTarget = directionX * (target.x - swipe.start.x) + directionY * (target.y - swipe.start.y) > 0;
  const allowedMiss = targetHalfWidth * (1 + AIM_SLACK_SHARE) + AIM_SLACK_PIXELS;
  return isTowardTarget && Math.abs(missDistance(swipe, target)) <= allowedMiss;
}
