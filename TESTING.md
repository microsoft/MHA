# TESTING

This document describes MHA testing policy, local test execution, coverage requirements, and CI validation.

## Test policy

- Major functionality changes must include or update automated Jest tests in the same pull request.
- When behavior changes, contributors are expected to add or update tests that validate the new behavior.
- Automated tests must include assertion checks (Jest `expect(...)`) for behavior verification.
- Pull requests are validated by CI running `npm test`.
- Global minimum coverage thresholds are enforced in `jest.config.ts`:
  - branches: 35
  - functions: 40
  - lines: 40
  - statements: 40

## Local testing workflow

1. Use the supported Node.js/npm versions documented in [README.md](./README.md).
2. Install committed dependencies: `npm ci`
3. Start local development server when validating UI behavior: `npm run dev-server`
4. Run lint and fix issues: `npm run lint`
5. Run tests: `npm test`
6. Check TypeScript, including dependency declarations: `npx tsc --noEmit`

Dependency changes must also pass `npm ci` using an empty npm cache in a separate
checkout with the normal internal registry configuration. This is local/internal
validation, not a separate external build requirement. Do not copy installed
dependencies, disable lifecycle scripts, or use force/legacy-peer-deps to make
the clean-install check pass.

Registry tarball URLs in the lockfile use npm's portable
`https://registry.npmjs.org/` form, which npm maps to the configured registry.
Do not commit feed-specific tarball URLs or relax `allow-remote` to install them.
Check fresh installations with `--allow-remote=none` as well as the normal
internal registry configuration. `tasks/packageLock.test.ts` protects this
registry portability.

The install-time Framework7 declaration correction has focused regression tests
in `tasks/prepareDependencies.test.ts`. These check exact correction, idempotency,
and explicit failure when upstream declarations or the package version change.

The codepage bundling tests in `tasks/codepageTablesLoader.test.ts` compare every
retained encoding-table entry with the original package. The decoder tests in
`src/Scripts/2047.test.ts` also exercise all legacy charset mappings and the
UTF-8 default with native `TextDecoder` unavailable.

`Decoder.initialize()` loads those tables only when native `TextDecoder` is
unavailable. `HeaderModel.create()` awaits initialization before parsing; direct
synchronous decoder callers must initialize first in that environment. UI frames
wait before signaling readiness and display initialization failures.
`src/Scripts/ui/decoderInitialization.test.ts` protects standalone/classic error
visibility when the legacy decoder cannot load.

Production smoke checks should cover native and fallback decoding, a failed
fallback download, and mobile tabs, accordions, and popovers with both platform
themes. Production uses Framework7 lite and its shipped minified core CSS;
neither platform theme nor dynamically generated styles are removed.

Desktop smoke checks should also cover its loading spinner, hop progress bars,
diagnostics accordions, and error display. Fluent components are registered
individually; shared JavaScript is split by its consumers, while the shared
stylesheet cascade is retained to preserve inherited typography and spacing.
Stack processing loads only when an error needs it. Verify the original error
and stack remain available when that download fails, without unhandled rejections.

## Test outputs

- Local unit test runner page: <https://localhost:44336/Pages/test/>
- Local coverage report page: <https://localhost:44336/Pages/coverage/lcov-report/>
- Hosted unit test report: <https://mha.azurewebsites.net/Pages/test>
- Hosted code coverage report: <https://mha.azurewebsites.net/Pages/coverage/lcov-report>

## CI test validation

- Workflow: `.github/workflows/jest.yml`
- Triggered on pull requests, merge groups, workflow dispatch, and pushes to `main`.
- CI executes:
  - Node.js 26.13.0 with npm 12.0.2, matching the validated internal toolchain
  - `npm ci`
  - `npm test`
