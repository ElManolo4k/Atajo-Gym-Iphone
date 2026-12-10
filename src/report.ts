import catalog from './catalog.json';
import type { SetItem } from './sets';

export type StoredSet = Pick<SetItem, 'exerciseId' | 'machineId' | 'muscleId' | 'type' | 'segments' | 'createdAt'>;

interface Mark {
  weightKg: number;
  reps: number;
}

export interface ReportSet extends StoredSet {
  time: string; // HH:MM local
  exerciseName: string;
  machineName: string;
  isPR: boolean;
}

export interface WeeklyReport {
  weekStart: string; // lunes, YYYY-MM-DD local
  weekEnd: string; // domingo
  days: { date: string; sets: ReportSet[] }[];
  volumeByMuscle: { muscleId: string; name: string; current: number; previous: number; changePct: number | null }[];
  totals: { sets: number; volume: number; previousSets: number; previousVolume: number; volumeChangePct: number | null };
  prs: { exerciseName: string; machineName: string; date: string; mark: Mark; previous: Mark }[];
}

const names = (list: { id: string; name: string }[]) => new Map(list.map((x) => [x.id, x.name]));
const exerciseNames = names(catalog.exercises);
const machineNames = names(catalog.machines);
const muscleNames = names(catalog.muscles);

const round1 = (n: number) => Math.round(n * 10) / 10;
const changePct = (current: number, previous: number) => (previous === 0 ? null : round1(((current - previous) / previous) * 100));

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function mondayOf(date: string): string {
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay(); // 0 = domingo
  return addDays(date, -((dow + 6) % 7));
}

export function localDate(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
}

const localTime = (iso: string, timeZone: string) =>
  new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));

const volume = (s: StoredSet) => s.segments.reduce((sum, seg) => sum + seg.weightKg * seg.reps, 0);
const better = (a: Mark, b: Mark) => a.weightKg > b.weightKg || (a.weightKg === b.weightKg && a.reps > b.reps);
const topSegment = (s: StoredSet): Mark => s.segments.reduce((best, seg) => (better(seg, best) ? seg : best));
const counts = (s: StoredSet) => s.type !== 'calentamiento';

// weekStart: cualquier día de la semana deseada (YYYY-MM-DD); se normaliza al lunes.
export function weeklyReport(allSets: StoredSet[], weekStart: string, timeZone: string): WeeklyReport {
  const start = mondayOf(weekStart);
  const end = addDays(start, 6);
  const prevStart = addDays(start, -7);

  const withDate = allSets
    .map((s) => ({ s, date: localDate(s.createdAt, timeZone) }))
    .filter((x) => x.date <= end) // lo posterior a la semana no influye en el reporte
    .sort((a, b) => a.s.createdAt.localeCompare(b.s.createdAt));

  const best = new Map<string, Mark>();
  const prsByKey = new Map<string, WeeklyReport['prs'][number]>();
  const days = new Map<string, ReportSet[]>();
  const vol = new Map<string, { current: number; previous: number }>();
  const totals = { sets: 0, volume: 0, previousSets: 0, previousVolume: 0 };

  for (const { s, date } of withDate) {
    const inWeek = date >= start;
    const inPrevWeek = date >= prevStart && date < start;
    let isPR = false;

    if (counts(s)) {
      const key = `${s.exerciseId}|${s.machineId}`;
      const top = topSegment(s);
      const prior = best.get(key);
      if (!prior || better(top, prior)) {
        if (prior && inWeek) {
          isPR = true;
          const firstPrevious = prsByKey.get(key)?.previous ?? prior; // la marca de antes de empezar la semana
          prsByKey.set(key, {
            exerciseName: exerciseNames.get(s.exerciseId) ?? s.exerciseId,
            machineName: machineNames.get(s.machineId) ?? s.machineId,
            date,
            mark: { ...top },
            previous: { ...firstPrevious },
          });
        }
        best.set(key, { ...top });
      }

      if (inWeek || inPrevWeek) {
        const v = volume(s);
        const m = vol.get(s.muscleId) ?? { current: 0, previous: 0 };
        if (inWeek) {
          m.current += v;
          totals.sets++;
          totals.volume += v;
        } else {
          m.previous += v;
          totals.previousSets++;
          totals.previousVolume += v;
        }
        vol.set(s.muscleId, m);
      }
    }

    if (inWeek) {
      const list = days.get(date) ?? [];
      list.push({
        ...s,
        time: localTime(s.createdAt, timeZone),
        exerciseName: exerciseNames.get(s.exerciseId) ?? s.exerciseId,
        machineName: machineNames.get(s.machineId) ?? s.machineId,
        isPR,
      });
      days.set(date, list);
    }
  }

  return {
    weekStart: start,
    weekEnd: end,
    days: [...days].map(([date, sets]) => ({ date, sets })),
    volumeByMuscle: [...vol]
      .map(([muscleId, { current, previous }]) => ({
        muscleId,
        name: muscleNames.get(muscleId) ?? muscleId,
        current: round1(current),
        previous: round1(previous),
        changePct: changePct(current, previous),
      }))
      .sort((a, b) => b.current - a.current),
    totals: {
      sets: totals.sets,
      volume: round1(totals.volume),
      previousSets: totals.previousSets,
      previousVolume: round1(totals.previousVolume),
      volumeChangePct: changePct(totals.volume, totals.previousVolume),
    },
    prs: [...prsByKey.values()],
  };
}
