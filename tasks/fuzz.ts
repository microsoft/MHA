import { spawn, spawnSync } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";

interface Options {
    minutes: number;
    runs: number;
    largeRuns: number;
    timeout: number;
    output: string;
    large: boolean;
    seed?: number;
    path?: string;
    property?: string;
    file?: string;
}

interface Assertion {
    fullName: string;
    status: string;
    failureMessages: string[];
}

interface JestResults {
    success: boolean;
    numPassedTests: number;
    numFailedTests: number;
    testResults: { name: string; assertionResults: Assertion[] }[];
}

interface Finding {
    key: string;
    title: string;
    body: string;
}

interface Batch {
    seed: number;
    runs: number;
    large: boolean;
    log: string;
    result: string;
    outcome: string;
    passedProperties: number;
}

const testFiles = [
    "src/Scripts/HeaderModel.test.ts",
    "src/Scripts/2047.test.ts",
    "src/Scripts/table/Received.time.test.ts"
];

export function parseOptions(args: string[]): Options {
    const normalized = [...args];
    const seedIndex = normalized.indexOf("--seed");
    const seedValue = normalized[seedIndex + 1];
    if (seedIndex >= 0 && seedValue && /^-\d+$/.test(seedValue)) {
        normalized.splice(seedIndex, 2, `--seed=${seedValue}`);
    }
    const { values } = parseArgs({
        args: normalized,
        options: {
            minutes: { type: "string", default: "30" },
            runs: { type: "string", default: "100000" },
            largeRuns: { type: "string", default: "1000" },
            timeout: { type: "string", default: "300" },
            output: { type: "string", default: "Pages/fuzz" },
            seed: { type: "string" },
            path: { type: "string" },
            property: { type: "string" },
            file: { type: "string" },
            large: { type: "boolean", default: false }
        }
    });
    const result: Options = {
        minutes: Number(values.minutes),
        runs: Number(values.runs),
        largeRuns: Number(values.largeRuns),
        timeout: Number(values.timeout),
        output: values.output,
        large: values.large
    };
    for (const [name, value] of Object.entries({
        minutes: result.minutes, runs: result.runs, largeRuns: result.largeRuns, timeout: result.timeout
    })) {
        if (!Number.isFinite(value) || value <= 0 || value > 2147483) {
            throw new Error(`--${name} must be positive and at most 2147483`);
        }
        if (name !== "minutes" && !Number.isSafeInteger(value)) throw new Error(`--${name} must be an integer`);
    }
    if (values.seed !== undefined) {
        if (!/^-?\d+$/.test(values.seed) || Number(values.seed) < -2147483648 || Number(values.seed) > 2147483647) {
            throw new Error("--seed must be a signed 32-bit integer");
        }
        result.seed = Number(values.seed);
    }
    if (values.property !== undefined) {
        if (!values.property.includes("fuzz:")) throw new Error("--property must be a full Jest property name containing fuzz:");
        result.property = values.property;
    }
    if (values.file !== undefined) {
        const file = values.file.replace(/\\/g, "/");
        if (!testFiles.includes(file)) throw new Error("--file must name one of the three parser property test files");
        result.file = file;
    }
    if (values.path !== undefined) {
        if (result.seed === undefined || !result.property || !result.file || !/^(?:\d+(?::\d+)*)?$/.test(values.path)) {
            throw new Error("--path requires --seed, --file, --property, and a colon-separated numeric replay path");
        }
        result.path = values.path;
    }
    return result;
}

export function replayCommand(options: Options, seed: number, runs: number, large: boolean, file?: string, property?: string, path?: string): string {
    const quote = (value: string): string => `'${value.replace(/'/g, "''")}'`;
    const parts = ["npm run fuzz --", `--seed=${seed}`, `--runs ${runs}`, `--largeRuns ${runs}`, `--timeout ${options.timeout}`];
    if (large) parts.push("--large");
    if (file) parts.push(`--file ${quote(file)}`);
    if (property) parts.push(`--property ${quote(property)}`);
    if (path !== undefined) parts.push(`--path=${quote(path)}`);
    return parts.join(" ");
}

export function failureReplay(message: string): { seed: number; path: string } | undefined {
    const match = /seed:\s*(-?\d+), path:\s*"([\d:]*)"/.exec(message);
    if (!match?.[1] || match[2] === undefined) return undefined;
    return { seed: Number(match[1]), path: match[2] };
}

function git(args: string[]): string {
    const child = spawnSync("git", args, { encoding: "utf8" });
    if (child.error) throw child.error;
    if (child.status !== 0) throw new Error(`git ${args.join(" ")} failed: ${child.stderr}`);
    return child.stdout.trim();
}

function block(text: string): string {
    const fence = "`".repeat(Math.max(3, ...Array.from(text.matchAll(/`+/g), (match) => match[0].length + 1)));
    return `${fence}\n${text}\n${fence}`;
}

export function finding(file: string, property: string, command: string, detail: string, context: string): Finding {
    const key = createHash("sha256").update(`${file}\n${property}`).digest("hex");
    return {
        key,
        title: `Fuzz failure: ${property}`.slice(0, 180),
        body: [
            `<!-- mha-fuzz:${key} -->`,
            `Parser: ${file}\nProperty: ${property}`,
            context,
            "### Reproduce locally (PowerShell)",
            block(command),
            "### Failure",
            block(detail.slice(0, 20000)),
            "The workflow artifact includes the complete batch log and Jest JSON. Confirm the counterexample before changing parser behavior."
        ].join("\n\n")
    };
}

async function runBatch(batch: Batch, options: Options): Promise<{ code: number; timedOut: boolean }> {
    const output = openSync(batch.log, "w");
    const pattern = options.property ? `^${options.property.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$` :
        batch.large ? "fuzz: large " : "fuzz: (?!large )";
    const environment = { ...process.env };
    delete environment["FUZZ_PATH"];
    environment["FUZZ_RUNS"] = String(batch.runs);
    environment["FUZZ_SEED"] = String(batch.seed);
    if (options.path !== undefined) environment["FUZZ_PATH"] = options.path;
    let timedOut = false;
    try {
        const code = await new Promise<number>((resolveExit, reject) => {
            const child = spawn(process.execPath, [
                resolve("node_modules/jest/bin/jest.js"), "--runTestsByPath",
                ...(options.file ? [options.file] : testFiles),
                `--testNamePattern=${pattern}`, "--runInBand", "--coverage=false", "--silent",
                "--json", `--outputFile=${batch.result}`
            ], { env: environment, stdio: ["ignore", output, output] });
            const timer = setTimeout(() => {
                timedOut = true;
                child.kill("SIGKILL");
            }, options.timeout * 1000);
            child.once("error", (error: Error) => {
                clearTimeout(timer);
                reject(error);
            });
            child.once("exit", (value: number | null) => {
                clearTimeout(timer);
                resolveExit(value ?? 1);
            });
        });
        return { code, timedOut };
    } finally {
        closeSync(output);
    }
}

export async function main(args: string[]): Promise<void> {
    const options = parseOptions(args);
    const directory = resolve(options.output, `${new Date().toISOString().replace(/[:.]/g, "-")}-${randomUUID()}`);
    mkdirSync(directory, { recursive: true });
    const commit = git(["rev-parse", "HEAD"]);
    const lockHash = createHash("sha256").update(readFileSync("package-lock.json")).digest("hex");
    const fastCheck = JSON.parse(readFileSync("node_modules/fast-check/package.json", "utf8")) as { version: string };
    const dirty = git(["status", "--porcelain", "--untracked-files=normal"]) !== "";
    const runUrl = process.env["GITHUB_RUN_ID"] ?
        `${process.env["GITHUB_SERVER_URL"]}/${process.env["GITHUB_REPOSITORY"]}/actions/runs/${process.env["GITHUB_RUN_ID"]}` : "Local run";
    const context = [
        `Revision: ${commit}\nLockfile SHA-256: ${lockHash}`,
        `Node: ${process.version}; platform: ${process.platform}/${process.arch}; fast-check: ${fastCheck.version}`,
        `Package manager: ${process.env["npm_config_user_agent"] ?? "not invoked through npm"}`,
        `Run: ${runUrl}`,
        `In a clean checkout: \`git switch --detach ${commit}\`, then \`npm ci\`, then the command below.`,
        dirty ? "**Uncommitted changes were present: also preserve/apply the failing working-tree changes; the commit alone is insufficient.**" : ""
    ].filter(Boolean).join("\n\n");
    const report = { commit, lockHash, startedAt: new Date().toISOString(), completedAt: "", batches: [] as Batch[], findings: [] as Finding[] };
    const save = (): void => {
        writeFileSync(join(directory, "report.json"), JSON.stringify(report, null, 2));
        writeFileSync(join(options.output, "report.json"), JSON.stringify(report, null, 2));
    };
    const deadline = Date.now() + options.minutes * 60000;
    console.log(`Fuzz artifacts: ${directory}`);
    do {
        const large = options.large || (options.seed === undefined && report.batches.length % 4 === 3);
        const batch: Batch = {
            seed: options.seed ?? randomBytes(4).readInt32LE(),
            runs: large ? options.largeRuns : options.runs,
            large,
            log: join(directory, `batch-${report.batches.length + 1}.log`),
            result: join(directory, `batch-${report.batches.length + 1}.json`),
            outcome: "running",
            passedProperties: 0
        };
        report.batches.push(batch);
        save();
        const result = await runBatch(batch, options);
        batch.outcome = result.timedOut ? "timeout" : result.code === 0 ? "passed" : "failed";
        const batchCommand = replayCommand(options, batch.seed, batch.runs, large, options.file, options.property, options.path);
        if (result.timedOut) {
            report.findings.push(finding(options.file ?? "parser batch", options.property ?? `fuzz: ${large ? "large" : "standard"} batch timeout`,
                batchCommand, `External watchdog terminated the batch after ${options.timeout} seconds. Replay this batch to investigate; this is not yet a confirmed parser hang.`, context));
        } else {
            if (!existsSync(batch.result)) throw new Error(`Jest produced no JSON result. Inspect ${batch.log}`);
            const results = JSON.parse(readFileSync(batch.result, "utf8")) as JestResults;
            batch.passedProperties = results.numPassedTests;
            for (const suite of results.testResults) {
                for (const assertion of suite.assertionResults.filter((item) => item.status === "failed")) {
                    const file = relative(process.cwd(), suite.name).replace(/\\/g, "/");
                    const detail = assertion.failureMessages.join("\n");
                    const replay = failureReplay(detail);
                    report.findings.push(finding(file, assertion.fullName,
                        replayCommand(options, replay?.seed ?? batch.seed, batch.runs, large, file, assertion.fullName, replay?.path),
                        detail, context));
                }
            }
            if (!results.success || result.code !== 0 || batch.passedProperties === 0) {
                if (!report.findings.length) throw new Error(`Jest failed or selected no properties; inspect ${batch.log}`);
            }
        }
        save();
        console.log(`Seed ${batch.seed}: ${batch.outcome}, ${batch.passedProperties} properties (${batch.runs} runs each)`);
        if (report.findings.length) {
            for (const item of report.findings) console.error(item.body);
            process.exitCode = 1;
            break;
        }
    } while (options.seed === undefined && Date.now() < deadline);
    report.completedAt = new Date().toISOString();
    save();
}

if (process.argv[1] && resolve(process.argv[1]) === resolve("tasks/fuzz.ts")) {
    void main(process.argv.slice(2));
}
