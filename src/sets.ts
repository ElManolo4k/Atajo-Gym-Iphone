import catalog from './catalog.json';

export const SET_TYPES = ['normal', 'calentamiento', 'dropset'] as const;
export type SetType = (typeof SET_TYPES)[number];

export interface Segment {
  weightKg: number;
  reps: number;
}

export interface SetInput {
  exerciseId: string;
  machineId: string;
  type: SetType;
  segments: Segment[];
}

export interface SetItem extends SetInput {
  PK: string;
  SK: string;
  muscleId: string;
  createdAt: string;
}

const exercises = new Map(catalog.exercises.map((e) => [e.id, e]));

// Devuelve la serie validada o un mensaje de error en español para mostrar en el Atajo.
export function validateSet(body: unknown): { ok: true; value: SetInput } | { ok: false; error: string } {
  if (typeof body !== 'object' || body === null) return { ok: false, error: 'el cuerpo debe ser un objeto JSON' };
  const { exerciseId, machineId, type, segments } = body as Record<string, unknown>;

  const exercise = typeof exerciseId === 'string' ? exercises.get(exerciseId) : undefined;
  if (!exercise) return { ok: false, error: 'exerciseId no existe en el catálogo' };
  if (typeof machineId !== 'string' || !exercise.machines.includes(machineId)) {
    return { ok: false, error: `machineId no válido para ${exercise.id}` };
  }
  if (!SET_TYPES.includes(type as SetType)) return { ok: false, error: `type debe ser: ${SET_TYPES.join(', ')}` };

  if (!Array.isArray(segments) || segments.length < 1 || segments.length > 10) {
    return { ok: false, error: 'segments debe tener entre 1 y 10 elementos' };
  }
  if (type === 'dropset' ? segments.length < 2 : segments.length !== 1) {
    return { ok: false, error: type === 'dropset' ? 'un dropset necesita al menos 2 segmentos' : 'una serie normal o de calentamiento lleva 1 segmento' };
  }
  const clean: Segment[] = [];
  for (const s of segments) {
    const { weightKg, reps } = (s ?? {}) as Record<string, unknown>;
    if (typeof weightKg !== 'number' || !Number.isFinite(weightKg) || weightKg < 0 || weightKg > 1000) {
      return { ok: false, error: 'weightKg debe ser un número entre 0 y 1000' };
    }
    if (!Number.isInteger(reps) || (reps as number) < 1 || (reps as number) > 200) {
      return { ok: false, error: 'reps debe ser un entero entre 1 y 200' };
    }
    clean.push({ weightKg, reps: reps as number });
  }

  return { ok: true, value: { exerciseId: exercise.id, machineId, type: type as SetType, segments: clean } };
}

export function muscleOf(exerciseId: string): string {
  return exercises.get(exerciseId)!.muscle;
}
