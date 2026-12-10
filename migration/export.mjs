#!/usr/bin/env node
/**
 * Builds files ready for openGym's importers from a read-only JSON dump of a
 * legacy workout database (exercises, workouts, sets, body-weight log).
 * It never connects to any database.
 *
 * Usage (dry-run by default, prints a summary only):
 *   node export.mjs
 *   node export.mjs --input samples/sample-dump.json --mapping mapping.example.json --out out --write
 *
 * Environment:
 *   MIGRATION_TZ   time zone used to turn set timestamps into session clocks (default UTC)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const WRITE = args.includes('--write');
const inputPath = path.resolve(here, flag('--input', 'samples/sample-dump.json'));
const mappingPath = path.resolve(here, flag('--mapping', 'mapping.example.json'));
const outDir = path.resolve(here, flag('--out', 'out'));
const TZ = process.env.MIGRATION_TZ || 'UTC';

const dump = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
const mapping = JSON.parse(fs.readFileSync(mappingPath, 'utf8'));
const byExId = new Map(mapping.exercises.map((e) => [e.source_id, e]));

function csvField(v) {
  if (v == null) return '';
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) || /^\s|\s$/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function csvText(header, rows) {
  // BOM + CRLF, como frontend/src/lib/export-csv.js
  return '\ufeff' + [header, ...rows].map((r) => r.map(csvField).join(',')).join('\r\n') + '\r\n';
}
function num(v) {
  if (v == null || v === '') return '';
  const n = Number(v);
  if (!Number.isFinite(n)) return '';
  return String(Math.round(n * 1e6) / 1e6);
}
function p2(n) {
  return String(n).padStart(2, '0');
}
function formatInZone(iso, timeZone) {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d);
  const get = (t) => parts.find((p) => p.type === t)?.value;
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    clock: `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`,
  };
}

const exercicios = [...(dump.exercicios || [])].sort((a, b) =>
  String(a.treino).localeCompare(String(b.treino)) || (a.ordem ?? 0) - (b.ordem ?? 0) || a.id - b.id,
);
const treinos = [...(dump.treinos || [])].sort((a, b) =>
  String(a.data).localeCompare(String(b.data)) || a.id - b.id,
);
const series = [...(dump.series || [])].sort((a, b) =>
  a.treino_id - b.treino_id || a.id - b.id,
);
const pesos = [...(dump.peso_corporal || [])].sort((a, b) =>
  String(a.data).localeCompare(String(b.data)) || a.id - b.id,
);
const exById = new Map(exercicios.map((e) => [e.id, e]));

const sessionMeta = new Map();
for (const t of treinos) {
  const sets = series.filter((s) => s.treino_id === t.id);
  const stamps = sets.map((s) => s.created_at).filter(Boolean).sort();
  let start = null;
  let end = null;
  let timesOk = false;
  if (stamps.length) {
    const a = formatInZone(stamps[0], TZ);
    const b = formatInZone(stamps[stamps.length - 1], TZ);
    if (a && b && a.date === t.data && b.date === t.data) {
      start = a.clock;
      end = b.clock;
      timesOk = true;
    }
  }
  const volume = sets.reduce((acc, s) => acc + Number(s.peso_kg) * Number(s.repeticoes), 0);
  sessionMeta.set(t.id, { sets, start, end, timesOk, volume });
}

const WORKOUT_COLUMNS = [
  'date', 'start_time', 'end_time', 'workout', 'workout_note', 'exercise', 'exercise_id', 'body_part',
  'superset_id', 'set', 'set_type', 'side', 'weight', 'unit', 'reps', 'rpe', 'rir', 'distance_km',
  'seconds', 'incline', 'note', 'set_note',
];


function workoutNote(text) {
  const s = String(text || '').trim();
  // Drop the placeholder note some legacy apps add when a session date is uncertain.
  if (/data aproximada/i.test(s) || /data real n[aã]o informada/i.test(s)) return '';
  return s;
}

const workoutRows = [];
const unmatched = [];
const mapped = [];
for (const t of treinos) {
  const meta = sessionMeta.get(t.id);
  const sets = [...meta.sets].sort((a, b) => {
    const ea = exById.get(a.exercicio_id);
    const eb = exById.get(b.exercicio_id);
    return (ea?.ordem ?? 0) - (eb?.ordem ?? 0) || a.exercicio_id - b.exercicio_id || (a.numero_serie ?? 0) - (b.numero_serie ?? 0) || a.id - b.id;
  });
  for (const s of sets) {
    const src = exById.get(s.exercicio_id);
    const map = byExId.get(s.exercicio_id) || {
      source_name: src?.nome || `exercicio ${s.exercicio_id}`,
      export_name: src?.nome || `exercicio ${s.exercicio_id}`,
      exercise_id: null,
      strategy: 'custom',
      reason: 'No entry in the mapping file; becomes a custom exercise.',
    };
    if (!map.exercise_id) unmatched.push(map.export_name);
    else mapped.push(map.export_name);
    const note = '';
    workoutRows.push([
      t.data,
      meta.timesOk ? meta.start : '',
      meta.timesOk ? meta.end : '',
      t.nome || '',
      workoutNote(t.observacoes),
      map.export_name,
      map.exercise_id || '',
      map.body_part || '',
      '',
      s.numero_serie ?? '',
      'normal',
      '',
      num(s.peso_kg),
      'kg',
      num(s.repeticoes),
      '', '', '', '', '',
      note,
      '',
    ]);
  }
}

const GENERIC_COLUMNS = ['workout name', 'exercise', 'date', 'start time', 'end time', 'category', 'weight kg', 'reps', 'set type', 'note'];
const genericRows = workoutRows.map((r) => [
  r[3], r[5], r[0], r[1], r[2], r[7], r[12], r[14], r[10], r[4],
]);

const bodyRows = pesos.map((p) => [p.data, num(p.peso_kg)]);
const strongRows = pesos.map((p) => [p.data, 'Weight', num(p.peso_kg), 'kg', 'legacy-db']);

const byMonth = {};
for (const t of treinos) {
  const mes = String(t.data).slice(0, 7);
  const meta = sessionMeta.get(t.id);
  if (!byMonth[mes]) byMonth[mes] = { sessoes: 0, series: 0, volume_kg: 0, pesagens: 0 };
  byMonth[mes].sessoes += 1;
  byMonth[mes].series += meta.sets.length;
  byMonth[mes].volume_kg += meta.volume;
}
for (const p of pesos) {
  const mes = String(p.data).slice(0, 7);
  if (!byMonth[mes]) byMonth[mes] = { sessoes: 0, series: 0, volume_kg: 0, pesagens: 0 };
  byMonth[mes].pesagens += 1;
}

const prs = [];
for (const [id, src] of exById) {
  const sets = series.filter((s) => s.exercicio_id === id);
  if (!sets.length) continue;
  const best = sets.reduce((a, b) => (Number(b.peso_kg) > Number(a.peso_kg) ? b : a));
  const map = byExId.get(id);
  prs.push({
    source: src.nome,
    export_name: map?.export_name || src.nome,
    exercise_id: map?.exercise_id || null,
    max_kg: Number(best.peso_kg),
    reps_at_max: best.repeticoes,
    sets: sets.length,
  });
}


function parseRangeHigh(text, { asRest = false } = {}) {
  const nums = String(text || '').match(/\d+/g)?.map(Number) || [];
  if (!nums.length) return null;
  if (nums.length === 1) return nums[0];
  return asRest ? Math.round((nums[0] + nums[1]) / 2) : nums[nums.length - 1];
}
function parseReps(text) {
  const nums = String(text || '').match(/\d+/g)?.map(Number) || [];
  if (!nums.length) return { reps: 10 };
  if (nums.length === 1) return { reps: nums[0] };
  const lo = nums[0], hi = nums[1];
  return lo < hi ? { repsMin: lo, reps: hi } : { reps: hi };
}
function latestWeight(exId) {
  const withEx = treinos.filter((t) => series.some((s) => s.treino_id === t.id && s.exercicio_id === exId));
  if (!withEx.length) return null;
  const last = withEx[withEx.length - 1];
  const sets = series.filter((s) => s.treino_id === last.id && s.exercicio_id === exId);
  return Math.max(...sets.map((s) => Number(s.peso_kg)));
}
function planNote(src) {
  const bits = [];
  if (src.opcional) bits.push('Optional.');
  if (src.observacao) bits.push(String(src.observacao).replace(/\.+$/, '') + '.');
  const descanso = String(src.descanso || '');
  if (descanso.includes('-')) bits.push('Rest ' + descanso + '.');
  return bits.join(' ').slice(0, 280);
}
function plannedEx(src) {
  const map = byExId.get(src.id);
  const id = map?.exercise_id || map?.custom_id;
  if (!id) throw new Error('Exercise has neither a catalogue id nor a custom_id: ' + src.nome);
  const sets = parseRangeHigh(src.series_alvo) || 3;
  const reps = parseReps(src.reps_alvo);
  const restSec = parseRangeHigh(src.descanso, { asRest: true });
  const weight = latestWeight(src.id);
  const note = planNote(src);
  return {
    id,
    sets,
    ...reps,
    ...(weight ? { weight } : {}),
    ...(restSec ? { restSec } : {}),
    ...(note ? { note } : {}),
  };
}
function cleanCustomForPlan(src) {
  // Any source exercise mapped with a custom_id becomes a custom exercise in the plan file.
  const map = byExId.get(src.id);
  if (!map?.custom_id) return null;
  const c = map.custom || {};
  return {
    id: map.custom_id,
    n: map.export_name,
    bp: c.bp || map.body_part || '',
    eq: 'custom',
    ...(c.desc ? { desc: c.desc } : {}),
    ...(c.tg ? { tg: c.tg } : {}),
    ...(c.primaries ? { primaries: c.primaries } : {}),
    ...(c.secondaries ? { secondaries: c.secondaries } : {}),
    ...(c.muscleGroups ? { muscleGroups: c.muscleGroups } : {}),
  };
}
const upperSrc = exercicios.filter((e) => e.treino === 'Upper').sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0) || a.id - b.id);
const lowerSrc = exercicios.filter((e) => e.treino === 'Lower').sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0) || a.id - b.id);
const planBundle = {
  opengym_plan: 1,
  exported: String(dump.exported_at || '').slice(0, 10) || '2026-11-10',
  name: mapping.plan?.name || 'Upper / Lower',
  unit: 'kg',
  week: {},
  routines: [
    { id: 'r-upper', name: mapping.plan?.upper_name || 'Upper Body', prog: 'double', ex: upperSrc.map(plannedEx) },
    { id: 'r-lower', name: mapping.plan?.lower_name || 'Lower Body', prog: 'double', ex: lowerSrc.map(plannedEx) },
  ],
  customEx: exercicios.map(cleanCustomForPlan).filter(Boolean).sort((a, b) => a.id.localeCompare(b.id)),
};
const planIds = new Set([
  ...planBundle.routines.flatMap((r) => r.ex.map((e) => e.id)),
]);
const knownCustom = new Set(planBundle.customEx.map((c) => c.id));
const CATALOGUE_IDS = new Set(mapping.exercises.map((e) => e.exercise_id).filter(Boolean));
const planDropped = [...planIds].filter((id) => !knownCustom.has(id) && !CATALOGUE_IDS.has(id));

const summary = {
  generated_at: new Date().toISOString(),
  timezone: TZ,
  source: {
    exported_at: dump.exported_at,
    exercicios: exercicios.length,
    treinos: treinos.length,
    series: series.length,
    peso_corporal: pesos.length,
    primeira_sessao: treinos[0]?.data || null,
    ultima_sessao: treinos[treinos.length - 1]?.data || null,
    volume_kg: series.reduce((a, s) => a + Number(s.peso_kg) * Number(s.repeticoes), 0),
  },
  by_month: byMonth,
  mapping: mapping.exercises.map((e) => ({
    source_id: e.source_id,
    source_name: e.source_name,
    export_name: e.export_name,
    exercise_id: e.exercise_id,
    strategy: e.strategy,
  })),
  custom_or_unmatched: [...new Set(unmatched)].sort(),
  catalogue_matched: [...new Set(mapped)].sort(),
  sessions_without_clock: treinos.filter((t) => !sessionMeta.get(t.id).timesOk).map((t) => ({
    id: t.id,
    data: t.data,
    reason: 'The sets\' created_at does not fall on the workout date in the chosen time zone; start/end are left empty (openGym then assumes 18:00 on that day).',
  })),
  prs: prs.sort((a, b) => a.source.localeCompare(b.source)),
  files: {
    workouts_opengym: 'workouts-opengym.csv',
    workouts_generic: 'workouts-generic.csv',
    body_opengym: 'peso-opengym.csv',
    body_strong: 'peso-strong-measurements.csv',
    plan: 'opengym-plan-upper-lower.json',
  },
  plan: {
    name: planBundle.name,
    routines: planBundle.routines.map((r) => ({ id: r.id, name: r.name, exercises: r.ex.length, prog: r.prog })),
    customEx: planBundle.customEx.map((c) => c.n),
    dropped: planDropped,
  },
  import_notes: {
    recommended: '1) Settings > Data & backup > Import from another app: workouts-opengym.csv, then peso-opengym.csv. 2) Plan > Import a plan file: opengym-plan-upper-lower.json. Do not enable a weekly schedule (the file has no weekdays).',
    body_formats_that_work: [
      'openGym body-weight CSV: date,weight_kg (generated by this script)',
      'Simple CSV with columns date + weight / weight kg / weight lbs',
      'Strong measurements CSV: Date,Measurement Type,Value,Unit (also generated by this script)',
      'Apple Health export.xml (HKQuantityTypeIdentifierBodyMass)',
    ],
    idempotency: 'mergeImport skips any workout whose date already exists in the profile (the whole day, not the name). Weigh-ins without a time: a day that already has a weight is skipped.',
    backup_json: 'Import backup replaces the whole profile. Do not hand-craft a backup for the first load; prefer the CSVs on a new profile, then export a backup from the app.',
  },
};

const files = {
  'workouts-opengym.csv': csvText(WORKOUT_COLUMNS, workoutRows),
  'workouts-generic.csv': csvText(GENERIC_COLUMNS, genericRows),
  'peso-opengym.csv': csvText(['date', 'weight_kg'], bodyRows),
  'peso-strong-measurements.csv': csvText(['Date', 'Measurement Type', 'Value', 'Unit', 'Source'], strongRows),
  'opengym-plan-upper-lower.json': JSON.stringify(planBundle, null, 2) + '\n',
  'resumo.json': JSON.stringify(summary, null, 2) + '\n',
};

console.log(JSON.stringify({
  dry_run: !WRITE,
  input: inputPath,
  rows_workouts: workoutRows.length,
  rows_peso: bodyRows.length,
  sessoes: treinos.length,
  volume_kg: summary.source.volume_kg,
  custom_or_unmatched: summary.custom_or_unmatched,
  sessions_without_clock: summary.sessions_without_clock,
  by_month: byMonth,
  plan: summary.plan,
}, null, 2));

if (WRITE) {
  fs.mkdirSync(outDir, { recursive: true });
  for (const [name, body] of Object.entries(files)) {
    fs.writeFileSync(path.join(outDir, name), body);
    console.log('wrote', path.join(outDir, name));
  }
} else {
  console.log('dry-run: pass --write to write the files to', outDir);
}
