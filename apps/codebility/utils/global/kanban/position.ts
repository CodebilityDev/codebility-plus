export const POSITION_GAP = 1000;

interface PositionPlan {
  position: number;
  renumber: boolean;
}

function toPositionNumber(value: number | string | null): number | null {
  if (value === null) return null;

  const numeric = Number(value);

  return Number.isFinite(numeric) ? numeric : null;
}

export function resolvePosition(
  prev: number | string | null,
  next: number | string | null,
): PositionPlan {
  const previous = toPositionNumber(prev);
  const following = toPositionNumber(next);

  if (previous !== null && following !== null) {
    if (following - previous <= 1) {
      return { position: 0, renumber: true };
    }

    return { position: Math.floor((previous + following) / 2), renumber: false };
  }
  if (previous !== null) {
    return { position: previous + POSITION_GAP, renumber: false };
  }
  if (following !== null) {
    return { position: following - POSITION_GAP, renumber: false };
  }
  return { position: POSITION_GAP, renumber: false };
}

export function assignPositions(
  orderedIds: string[],
): { id: string; position: number }[] {
  return orderedIds.map((id, index) => ({
    id,
    position: (index + 1) * POSITION_GAP,
  }));
}

export function resolveIndex(
  ids: string[],
  beforeTaskId: string | null,
  afterTaskId: string | null,
): number {
  const afterIndex = afterTaskId ? ids.indexOf(afterTaskId) : -1;

  if (afterIndex >= 0) return afterIndex;

  const beforeIndex = beforeTaskId ? ids.indexOf(beforeTaskId) : -1;

  return beforeIndex >= 0 ? beforeIndex + 1 : ids.length;
}
