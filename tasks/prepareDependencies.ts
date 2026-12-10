import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const frameworkDirectory = join(process.cwd(), "node_modules", "framework7");
const frameworkPackage = JSON.parse(readFileSync(join(frameworkDirectory, "package.json"), "utf8")) as { version: string };
if (frameworkPackage.version !== "9.4.0") {
    throw new Error("Review the Framework7 declaration correction for the installed version");
}

const declarationPath = join(frameworkDirectory, "components", "sheet", "sheet.d.ts");
const original = "setBreakpoint(el?: HTMLElement | CSSSelector, breakpoint: number): Sheet;";
const corrected = "setBreakpoint(el: HTMLElement | CSSSelector | undefined, breakpoint: number): Sheet;";
const declaration = readFileSync(declarationPath, "utf8");
const occurrences = declaration.split(original).length - 1;

if (occurrences === 1) {
    writeFileSync(declarationPath, declaration.replace(original, corrected));
} else if (occurrences !== 0 || declaration.split(corrected).length !== 2) {
    throw new Error("Unexpected Framework7 sheet declaration; review the declaration correction");
}
