/* Единственный источник потолков и нормировки объёма памяти. */
export const VOLUME_MIN = { partiya: 1, sborka: 3, raskladka: 3 };
export const VOLUME_MAX = { partiya: 3, sborka: 8, raskladka: 8 };

/** Доля объёма от потолка, 0..1. */
export function volumeShare(exerciseId, volume) {
  const max = VOLUME_MAX[exerciseId];
  if (!max || !Number.isFinite(volume) || volume <= 0) return 0;
  return Math.min(1, volume / max);
}

/** Индекс одной сессии 0..100 по её собственному объёму (не по рекордам). */
export function sessionIndexOf(session) {
  if (!session || typeof session !== "object") return 0;
  if (session.mode === "daily" && Array.isArray(session.parts) && session.parts.length) {
    const avg = session.parts.reduce((sum, part) => sum + volumeShare(part.exerciseId, part.volume), 0)
      / session.parts.length;
    return Math.round(avg * 100);
  }
  return Math.round(volumeShare(session.exerciseId, session.volume) * 100);
}
