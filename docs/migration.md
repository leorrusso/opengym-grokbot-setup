# Migrating workout history into openGym

This is a generic version of a migration I did from a small legacy workout database (PostgreSQL) into openGym. It is **planning and file generation only**: nothing here writes to openGym or to any database.

## Overview

```mermaid
flowchart LR
  DB[("Legacy workout DB<br/>(PostgreSQL)")] -- "export-readonly.sql" --> Dump["dump.json"]
  Map["mapping.example.json"] --> X["export.mjs"]
  Dump --> X
  X --> W["workouts-opengym.csv"]
  X --> B["peso-opengym.csv"]
  X --> P["opengym-plan-upper-lower.json"]
  W -- "Import from another app" --> OG["openGym (new profile)"]
  B -- "Import from another app" --> OG
  P -- "Plan: Import a plan file" --> OG
```

## Steps

1. **Back up openGym.** Settings → Data & backup → export a backup of the (new, empty) profile.
2. **Export the legacy data read-only** with [`migration/export-readonly.sql`](../migration/export-readonly.sql). Save the JSON result as a file. Adjust table and column names to your schema; the expected dump shape is shown in [`samples/sample-dump.json`](../migration/samples/sample-dump.json).
3. **Map exercises.** In [`mapping.example.json`](../migration/mapping.example.json), match each source exercise to an openGym catalogue id (`exercise_id`). If the equipment is ambiguous, give it a `custom_id` instead of guessing.
4. **Generate the files** (dry run first):
   ```bash
   cd migration
   node export.mjs --input samples/sample-dump.json --mapping mapping.example.json
   node export.mjs --input samples/sample-dump.json --mapping mapping.example.json --out out --write
   ```
5. **Import history:** Settings → Data & backup → **Import from another app** → `workouts-opengym.csv`, then `peso-opengym.csv`. Check the summary before saving.
6. **Import the plan:** Plan → **Import a plan file** → `opengym-plan-upper-lower.json`. The routines are added as new routines.
7. **Validate** with the checklist below, then log new workouts only in openGym.

> **Don't** use a hand-made backup JSON for the first load: *Import backup* replaces the whole profile. The CSV importer is idempotent and shows a summary first.

## Checklist

- [ ] Number of sessions and sets in openGym matches the dump summary (`resumo.json`)
- [ ] Session dates match the legacy `date` column
- [ ] Custom exercises appear with the right names
- [ ] Body-weight log matches
- [ ] Routines in the plan have the expected exercises, sets and reps
- [ ] Re-importing the same CSV does not duplicate sessions

## Notes

- The importer skips a whole day if that date already exists in the profile.
- Set timestamps are turned into session clock times in `MIGRATION_TZ` (default `UTC`). If a set's timestamp falls on another day than the session date, start/end are left empty.
- The sample data in this repository is **fictional**.
