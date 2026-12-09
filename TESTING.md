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

Stack comparison tests assert application frames and their order, not optional
Node-internal scheduling frames. The test-only `stacksEqual` matcher normalizes
those runtime frames alongside Jest internals; production stack capture is
unchanged. Its regression tests ensure missing, changed, or reordered application
frames still fail comparisons.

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

## Parser property tests

`npm test` runs fast-check properties in the existing Jest suite, locally and in CI:

- Header extraction: RFC-valid punctuation in names, literal values, order and duplicates, CRLF/LF/CR,
  continuation whitespace, NUL removal, and the header/body boundary.
- RFC 2047: UTF-8 Base64 and Q decoding against independently encoded source
  text, mixed literal/escaped Q payloads, adjacent words, invalid Base64,
  unterminated words, unsupported transfer encodings, and literal delimiter-like
  text. Native and legacy UTF-8 decoding cover Unicode scalar values, controls,
  and NULs; U+FEFF is excluded because native decoding consumes a leading BOM.
- Received timestamps: valid calendar dates including leap days, explicit numeric
  and RFC named timezone offsets, and fractional seconds, checked against UTC arithmetic
  without assuming a display timezone. Delivery-duration properties include the
  Unix epoch and verify hop ordering and progress proportions. Generated source
  and destination hostnames must survive parsing unchanged.

Each property runs 200 cases by default. Inputs are bounded: at most 12 headers
with 96-character values, eight 32-character continuation parts, and ordinary
sequences of eight encoded words. Stress properties additionally exercise up to
256 folded words and 8,192 delimiter-like characters. Encoded words stay below
the RFC's 75-character limit. Timestamps cover 1900-2099 with at most six fractional
digits; delivery sequences have at most six hops.
These limits bound synchronous parser work; a Jest timeout cannot interrupt a
synchronous parser hang. fast-check shrinks failures and reports the counterexample,
seed, and replay path in the normal Jest failure output.

### Repeated campaigns and nightly automation

`npm run fuzz` repeatedly runs fresh random seeds for 30 minutes. Every fourth
batch exercises the large-input properties separately. Ordinary batches use
100,000 cases per property; large batches use 1,000. Each batch runs in its own
Jest process with a five-minute external watchdog, so a synchronous parser hang
cannot stall the campaign indefinitely. The runner stops on the first failing
batch. Duration is checked between batches; the last batch can overrun by its
watchdog budget.

```powershell
npm run fuzz -- --minutes 120
npm run fuzz -- --minutes 5 --runs 10000 --largeRuns 100
```

`.github/workflows/fuzz.yml` runs daily at 08:37 UTC on the default branch and
supports manual runs of 1-120 minutes on that branch. Schedules are best effort:
GitHub can delay runs. A concurrency group prevents overlapping campaigns.
PRs still run the short properties through the existing `npm test` workflow.
The same runner works locally with the configured internal registry and needs
no additional service or package.

On a property failure or watchdog timeout, the workflow saves batch logs and
Jest JSON as a `fuzz-results` artifact for 30 days. A separate reporting job
opens a `bug` issue assigned to `stephenegriffin`, or comments on the existing
open issue for the same file/property. Closed issues do not suppress a new
recurrence. Only that job has issue-write permission; the fuzz process is
read-only. Installation/tooling failures fail the workflow but do not file
misleading parser bugs. A timeout report is a candidate hang, not proof of one.

### Copy-paste failure replay

Reports include the **complete PowerShell command**, exact full Jest property
name, seed, shrinking path when available, iteration count, watchdog limit,
revision, lockfile SHA-256, runtime information, and workflow link. In a separate
clean checkout, switch to the reported revision, run `npm ci`, then paste the
command. For example (substitute the actual report's values):

```powershell
npm run fuzz -- --seed=-935607617 --runs 100000 --largeRuns 100000 --timeout 300 --file 'src/Scripts/table/Received.time.test.ts' --property 'Received timestamp properties fuzz: honors RFC named timezone offsets' --path='3:0'
```

A supplied `--seed` runs exactly one batch. `--property` matches the full name
literally, including punctuation. `--file` selects one of the three parser test
files. `--path` requires all three options. Timeouts instead include a full-batch
replay command, with `--large` when applicable. Do not mix in other `FUZZ_*`
environment settings: CLI options control the child process independently.

Local results live under ignored `Pages/fuzz`, with a separate directory per
invocation and the latest report at `Pages/fuzz/report.json`. Preserve that
directory when sharing a local failure; reports flag uncommitted changes because
the recorded commit alone cannot reproduce those. Issue-reporting behavior can
be previewed without writes using:

```powershell
node tasks/reportFuzz.ts --report Pages/fuzz/report.json --dryRun
```

That preview requires authenticated `gh` read access; it does not file issues.
Scheduling and automatic reporting take effect after the workflow is merged
to the default branch. The assignee must remain assignable and the `bug` label
must exist.

For a larger single sample directly through Jest:

```powershell
$env:FUZZ_RUNS = "10000"
npm test -- --testNamePattern="fuzz:"
Remove-Item Env:\FUZZ_RUNS
```

To replay a direct Jest failure, copy its seed and path, retain its original `FUZZ_RUNS`
value, and select exactly the failing property by file and full test name:

```powershell
$env:FUZZ_RUNS = "200"
$env:FUZZ_SEED = "-123456789" # Replace with the reported seed.
$env:FUZZ_PATH = "12:0:3" # Replace with the reported path.
npm test -- --runTestsByPath src\Scripts\2047.test.ts -t "fuzz: round-trips UTF-8 B encoded words"
Remove-Item Env:\FUZZ_RUNS, Env:\FUZZ_SEED, Env:\FUZZ_PATH
```

Without `FUZZ_SEED`, each run uses a new random seed. Replay depends on the same
generators and fast-check version, so preserve the failing revision and lockfile.
Reduce a discovered bug to a focused regression before changing production code.

The expanded header-name generator found that legal punctuation-bearing names
(for example, `X-Trace+Id`) were appended to the preceding header's value instead
of being parsed separately. The focused regression in `HeaderModel.test.ts`
protects the fix and the existing unindented folded-time compatibility heuristic.
Further generated cases found lost whitespace in plain delimiter-like text,
stripped unsupported-encoding wrappers, and missing delivery duration when the
first hop was exactly the Unix epoch. Focused decoder and Received regressions
also protect UTC-containing hostnames/identifiers from date repair and ensure
named timezones retain their offsets.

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
