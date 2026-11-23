export const EAT_OFFSET_MS = 3 * 60 * 60 * 1000;

export function nextMidnightEat(now = new Date()): Date {
  const eatNow = new Date(now.getTime() + EAT_OFFSET_MS);
  return new Date(
    Date.UTC(eatNow.getUTCFullYear(), eatNow.getUTCMonth(), eatNow.getUTCDate() + 1) - EAT_OFFSET_MS,
  );
}

export function startOfCurrentEatDay(now = new Date()): Date {
  const eatNow = new Date(now.getTime() + EAT_OFFSET_MS);
  return new Date(
    Date.UTC(eatNow.getUTCFullYear(), eatNow.getUTCMonth(), eatNow.getUTCDate()) - EAT_OFFSET_MS,
  );
}
