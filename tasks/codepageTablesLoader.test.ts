import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { runInNewContext } from "node:vm";

import cptable, { type CP$Module } from "codepage";

import codepageTablesLoader from "./codepageTablesLoader";

describe("codepage table bundling", () => {
    test("preserves every legacy mapping and the original decoding utilities", () => {
        const resourcePath = resolve("node_modules", "codepage", "cptable.js");
        const directory = dirname(resourcePath);
        const source = codepageTablesLoader.call({
            resourcePath,
            addDependency: jest.fn()
        }, readFileSync(resourcePath, "utf8"));
        const tables = runInNewContext(`${source}\nmodule.exports;`, {
            module: { exports: {} }
        }) as Omit<CP$Module, "utils">;
        const reduced = runInNewContext(
            `${readFileSync(join(directory, "cputils.js"), "utf8")}\nmodule.exports;`,
            {
                module: { exports: {} },
                require: (request: string): Omit<CP$Module, "utils"> => {
                    if (request !== "./cptable") {
                        throw new Error(`Unexpected codepage utility dependency: ${request}`);
                    }
                    return tables;
                }
            }
        ) as CP$Module;

        for (const codepage of [1252, 28591, 28598, 936, 51949]) {
            expect(reduced[codepage]).toEqual(cptable[codepage]);
        }
        expect(reduced.version).toBe(cptable.version);
        expect(reduced.utils.decode(65001, [0xc3, 0xa9])).toBe("é");
        expect(reduced.utils.decode(20127, [0x41])).toBe("A");
        expect(source.length).toBeLessThan(readFileSync(resourcePath, "utf8").length / 4);
    });
});
