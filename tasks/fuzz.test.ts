import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { failureReplay, finding, parseOptions, replayCommand } from "./fuzz";
import { reportFindings } from "./reportFuzz";

describe("Fuzz command and reports", () => {
    test.each([
        ["--runs", "0"], ["--minutes", "NaN"], ["--timeout", "0"],
        ["--seed", "2147483648"], ["--seed", "1.5"], ["--runs", "1.5"],
        ["--path", "0:1"], ["--file", "other.test.ts"], ["--property", "ordinary test"]
    ])("rejects invalid CLI options %s %s", (...args: string[]) => {
        expect(() => parseOptions(args)).toThrow();
    });

    test("generates an exact replay command with shell-safe full property names", () => {
        const options = parseOptions(["--seed", "-123", "--runs", "1000"]);
        expect(replayCommand(options, -123, 1000, true, "src/Scripts/2047.test.ts", "RFC fuzz: author's [Q]?", "2:0"))
            .toBe("npm run fuzz -- --seed=-123 --runs 1000 --largeRuns 1000 --timeout 300 --large --file 'src/Scripts/2047.test.ts' --property 'RFC fuzz: author''s [Q]?' --path='2:0'");
        const parsed = parseOptions([
            "--seed", "-123", "--file", "src\\Scripts\\2047.test.ts", "--property", "RFC fuzz: author's [Q]?", "--path", "2:0"
        ]);
        expect(parsed.file).toBe("src/Scripts/2047.test.ts");
        expect(parsed.path).toBe("2:0");
    });

    test("extracts fast-check replay metadata, including an empty path", () => {
        expect(failureReplay("{ seed: -123, path: \"2:0:1\", endOnFailure: true }")).toEqual({ seed: -123, path: "2:0:1" });
        expect(failureReplay("{ seed: 0, path: \"\", endOnFailure: true }")).toEqual({ seed: 0, path: "" });
        expect(failureReplay("ordinary assertion failure")).toBeUndefined();
    });

    test("deduplicates by property rather than random seed or counterexample", () => {
        const first = finding("file.ts", "fuzz: property", "command one", "counterexample one", "revision one");
        const second = finding("file.ts", "fuzz: property", "command two", "counterexample two", "revision two");
        expect(first.key).toBe(second.key);
        expect(first.key).not.toBe(finding("file.ts", "fuzz: other", "command", "detail", "context").key);
        expect(first.body).toContain("command one");
    });

    test("creates an assigned bug once, then comments on repeated findings without evaluating their text", () => {
        const item = finding("file.ts", "fuzz: property", "npm run fuzz -- --seed 1", "$(not a command)", "context");
        const gh = jest.fn()
            .mockReturnValueOnce("[[]]")
            .mockReturnValueOnce(JSON.stringify({ number: 42, body: item.body }))
            .mockReturnValueOnce("{}");
        reportFindings([item, item], "microsoft/MHA", "stephenegriffin", false, gh);
        expect(gh.mock.calls[1]?.[0]).toContain("repos/microsoft/MHA/issues");
        expect(JSON.parse(gh.mock.calls[1]?.[1] as string)).toMatchObject({ assignees: ["stephenegriffin"], labels: ["bug"] });
        expect(gh.mock.calls[2]?.[0]).toContain("repos/microsoft/MHA/issues/42/comments");
    });

    test("finds existing issues across pages and makes no mutations during a dry run", () => {
        const item = finding("file.ts", "fuzz: property", "command", "detail", "context");
        const gh = jest.fn().mockReturnValue(JSON.stringify([[], [{ number: 42, body: item.body }]]));
        reportFindings([item], "microsoft/MHA", "stephenegriffin", true, gh);
        expect(gh).toHaveBeenCalledTimes(1);
        expect(gh.mock.calls[0]?.[0]).toContain("--paginate");
    });
});

describe("Fuzz process integration", () => {
    let directory: string;
    beforeEach(() => {
        directory = mkdtempSync(join(tmpdir(), "mha-fuzz-runner-"));
        mkdirSync(join(directory, "tasks"));
        mkdirSync(join(directory, "node_modules", "jest", "bin"), { recursive: true });
        mkdirSync(join(directory, "node_modules", "fast-check"), { recursive: true });
        writeFileSync(join(directory, "tasks", "fuzz.ts"), readFileSync(resolve("tasks/fuzz.ts")));
        writeFileSync(join(directory, "package-lock.json"), "{}");
        writeFileSync(join(directory, "node_modules", "fast-check", "package.json"), "{\"version\":\"4.11.0\"}");
        for (const args of [
            ["init", "--quiet"],
            ["-c", "user.name=Fuzz Test", "-c", "user.email=fuzz@example.invalid", "commit", "--allow-empty", "--quiet", "-m", "fixture"]
        ]) {
            const result = spawnSync("git", args, { cwd: directory, encoding: "utf8" });
            if (result.error) throw result.error;
            if (result.status !== 0) throw new Error(result.stderr);
        }
    });

    afterEach(() => {
        rmSync(directory, { recursive: true, force: true });
    });

    function run(script: string, args: string[] = []): { status: number | null; stdout: string; stderr: string; report: string } {
        writeFileSync(join(directory, "node_modules", "jest", "bin", "jest.js"), script);
        const child = spawnSync(process.execPath, ["tasks/fuzz.ts", "--seed", "123", ...args], {
            cwd: directory, encoding: "utf8", timeout: 15000
        });
        if (child.error) throw child.error;
        return { status: child.status, stdout: child.stdout, stderr: child.stderr, report: join(directory, "Pages", "fuzz", "report.json") };
    }

    test("preserves a real failed assertion and full replay metadata in the report", () => {
        const result = run(`
const fs = require("node:fs");
const path = require("node:path");
const result = {
    success: false, numPassedTests: 0, numFailedTests: 1,
    testResults: [{
        name: path.resolve("src/Scripts/2047.test.ts"),
        assertionResults: [{
            fullName: "RFC fuzz: literal [Q]?", status: "failed",
            failureMessages: ['Property failed { seed: -123, path: "1:0" } Counterexample: ["x"]']
        }]
    }]
};
fs.writeFileSync(process.argv.find(arg => arg.startsWith("--outputFile=")).slice(13), JSON.stringify(result));
process.exitCode = 1;
`);
        expect(result.status).toBe(1);
        const report = JSON.parse(readFileSync(result.report, "utf8")) as { findings: { body: string }[] };
        expect(report.findings[0]?.body).toContain("--seed=-123");
        expect(report.findings[0]?.body).toContain("--path='1:0'");
        expect(report.findings[0]?.body).toContain("--property 'RFC fuzz: literal [Q]?'");
        expect(report.findings[0]?.body).toContain("Counterexample: [\"x\"]");
        expect(report.findings[0]?.body).toContain("Lockfile SHA-256");
    });

    test("terminates a synchronous hang with an external watchdog and reports a batch replay", () => {
        const result = run("while (true) {}", ["--timeout", "1"]);
        expect(result.status).toBe(1);
        const report = readFileSync(result.report, "utf8");
        expect(report).toContain("External watchdog terminated");
        expect(report).toContain("--seed=123");
        expect(report).toContain("--timeout 1");
    });

    test("does not mistake an empty selection for successful fuzzing or file a parser bug for a tooling failure", () => {
        const result = run(`
require("node:fs").writeFileSync(
    process.argv.find(arg => arg.startsWith("--outputFile=")).slice(13),
    JSON.stringify({ success: true, numPassedTests: 0, numFailedTests: 0, testResults: [] })
);
`);
        expect(result.status).not.toBe(0);
        expect(result.stderr).toContain("selected no properties");
        expect(readFileSync(result.report, "utf8")).toContain("\"findings\": []");
    });

    test("reproduces a real fast-check counterexample by executing the report's complete npm command", () => {
        writeFileSync(join(directory, "package.json"), JSON.stringify({
            name: "fuzz-replay-fixture",
            type: "module",
            scripts: { fuzz: "node tasks/fuzz.ts" },
            jest: { testEnvironment: "node", transform: {}, cache: false }
        }));
        mkdirSync(join(directory, "src", "Scripts"), { recursive: true });
        const fastCheck = resolve("node_modules/fast-check/lib/cjs/fast-check.js");
        writeFileSync(join(directory, "src", "Scripts", "2047.test.ts"), `
const fc = require(${JSON.stringify(fastCheck)});
test("fuzz: deliberate replay probe [Q]?", () => {
    fc.assert(fc.property(fc.integer({ min: 0, max: 100 }), value => {
        expect(value).toBe(0);
    }), {
        numRuns: Number(process.env.FUZZ_RUNS),
        seed: Number(process.env.FUZZ_SEED),
        ...(process.env.FUZZ_PATH === undefined ? {} : { path: process.env.FUZZ_PATH })
    });
});
`);
        const result = run(`import(${JSON.stringify(pathToFileURL(resolve("node_modules/jest-cli/build/index.js")).href)}).then(cli => cli.run());`, [
            "--runs", "200", "--file", "src/Scripts/2047.test.ts", "--property", "fuzz: deliberate replay probe [Q]?"
        ]);
        expect(result.status).toBe(1);
        const report = JSON.parse(readFileSync(result.report, "utf8")) as { findings: { body: string }[] };
        const body = report.findings[0]?.body ?? "";
        const command = body.split("\n").find((line) => line.startsWith("npm run fuzz --"));
        if (!command) throw new Error(`Missing replay command: ${result.stderr}\n${body}`);
        const replay = spawnSync("pwsh", ["-NoProfile", "-NonInteractive", "-Command", `${command}; exit $LASTEXITCODE`], {
            cwd: directory, encoding: "utf8", timeout: 20000
        });
        if (replay.error) throw replay.error;
        expect(replay.status).toBe(1);
        const replayReport = JSON.parse(readFileSync(result.report, "utf8")) as { findings: { body: string }[] };
        expect(replayReport.findings[0]?.body).toContain("Counterexample: [1]");
        expect(body).toContain("Counterexample: [1]");
        expect(body).toContain("--path='");
    }, 30000);
});
