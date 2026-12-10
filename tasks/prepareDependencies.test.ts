import { type SpawnSyncReturns, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const script = resolve("tasks/prepareDependencies.ts");
const original = "setBreakpoint(el?: HTMLElement | CSSSelector, breakpoint: number): Sheet;";
const corrected = "setBreakpoint(el: HTMLElement | CSSSelector | undefined, breakpoint: number): Sheet;";
let directory: string;
let declarationPath: string;

function runPreparation(): SpawnSyncReturns<string> {
    const result = spawnSync(process.execPath, [script], { cwd: directory, encoding: "utf8" });
    if (result.error) throw result.error;
    return result;
}

beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), "mha-framework-types-"));
    const frameworkDirectory = join(directory, "node_modules", "framework7");
    const sheetDirectory = join(frameworkDirectory, "components", "sheet");
    mkdirSync(sheetDirectory, { recursive: true });
    writeFileSync(join(frameworkDirectory, "package.json"), JSON.stringify({ version: "9.4.0" }));
    declarationPath = join(sheetDirectory, "sheet.d.ts");
});

afterEach(() => {
    rmSync(directory, { recursive: true });
});

test("corrects the known declaration without changing surrounding types and is idempotent", () => {
    writeFileSync(declarationPath, `before\n${original}\nafter\n`);
    const first = runPreparation();
    expect(first.stderr).toBe("");
    expect(first.status).toBe(0);
    expect(readFileSync(declarationPath, "utf8")).toBe(`before\n${corrected}\nafter\n`);
    expect(runPreparation().status).toBe(0);
});

test("rejects unexpected declaration content without modifying it", () => {
    writeFileSync(declarationPath, "changed upstream declaration");
    const result = runPreparation();
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("Unexpected Framework7 sheet declaration");
    expect(readFileSync(declarationPath, "utf8")).toBe("changed upstream declaration");
});

test("requires review when the Framework7 version changes", () => {
    writeFileSync(join(directory, "node_modules", "framework7", "package.json"), JSON.stringify({ version: "9.5.0" }));
    writeFileSync(declarationPath, original);
    const result = runPreparation();
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("Review the Framework7 declaration correction");
    expect(readFileSync(declarationPath, "utf8")).toBe(original);
});
