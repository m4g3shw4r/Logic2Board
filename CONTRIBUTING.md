# Contributing to Logic2Board

## Development contract

Use Node 20 or later. Install exactly from the tracked lockfile, then run the
release checks:

```sh
npm ci --ignore-scripts
npm run check
npm test
npm run verify:boundary
```

Changes to adapters must declare their KiCad capability and include a product-neutral fixture plus an observed compatibility result. A mutation change must include preview, failure, round-trip, native-validation, and rollback coverage.

## Repository boundary

Do not add customer or product schematics, PCBs, manufacturing files, confidential requirements, credentials, fixed machine paths, or copied proprietary standards tables. Use synthetic fixtures and source citations instead.

## Claims

Describe observed behavior precisely. Do not infer manufacturing readiness, electrical safety, certification, component suitability, or cross-version support from a partial check.
