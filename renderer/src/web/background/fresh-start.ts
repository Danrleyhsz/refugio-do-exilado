// The Riverbank (g1_1) is where every new character starts, at level 1. Entering it
// while the app still believes in a higher-level character means that character was
// deleted (or switched out): the saved/backscanned level line is stale, and the log
// stays silent about the new character until it reaches level 2. Pure: tested by
// `npm run test:fresh-start`.
export function forgetsStaleCharacter(areaId: string | null, level: number | null): boolean {
  return areaId === 'g1_1' && (level ?? 0) > 2;
}
