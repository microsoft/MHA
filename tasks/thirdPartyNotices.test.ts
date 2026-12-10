import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { collectThirdPartyNotices, generateThirdPartyNotices } from "./thirdPartyNotices";

describe("third-party notice inventory", () => {
    let root: string;
    let overrides: string;

    beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), "mha-notices-"));
        overrides = join(root, "licenses");
        mkdirSync(overrides);
        writeFileSync(join(overrides, "overrides.json"), "[]");
    });

    afterEach(() => rmSync(root, { recursive: true, force: true }));

    function dependency(name: string, license: string | null): string {
        const directory = join(root, "node_modules", name);
        mkdirSync(directory, { recursive: true });
        writeFileSync(join(directory, "package.json"), JSON.stringify({ name, version: "1.0.0", license: "MIT" }));
        if (license !== null) writeFileSync(join(directory, "LICENSE"), license);
        return join(directory, "index.js");
    }

    test("includes transitive packages, copyright and NOTICE text, deduplicating modules", () => {
        const first = dependency("example", "Copyright example\nFull license text");
        const nested = dependency("example\\node_modules\\nested", "Nested license");
        writeFileSync(join(root, "node_modules", "example", "NOTICE.txt"), "Required attribution");
        const tracked = jest.fn();
        const notices = collectThirdPartyNotices([first, first, nested], overrides, tracked);
        expect(notices).toHaveLength(2);
        expect(notices[0]?.notices.map(notice => notice.text))
            .toEqual(["Copyright example\nFull license text", "Required attribution"]);
        expect(tracked).toHaveBeenCalledWith(join(root, "node_modules", "example", "NOTICE.txt"));
    });

    test("fails for missing license text and only accepts reviewed exact-version overrides", () => {
        const resource = dependency("example", null);
        writeFileSync(join(root, "node_modules", "example", "NOTICE"), "Attribution without license text");
        expect(() => collectThirdPartyNotices([resource], overrides, jest.fn())).toThrow("Missing license text for example@1.0.0");
        writeFileSync(join(overrides, "example.txt"), "Reviewed upstream license");
        writeFileSync(join(overrides, "overrides.json"), JSON.stringify([{
            name: "example", version: "1.0.0", source: "https://example.test/LICENSE", file: "example.txt"
        }]));
        expect(collectThirdPartyNotices([resource], overrides, jest.fn())[0]?.notices.map(notice => notice.text))
            .toContain("Reviewed upstream license");
        writeFileSync(join(root, "node_modules", "example", "package.json"),
            JSON.stringify({ name: "example", version: "2.0.0" }));
        expect(() => collectThirdPartyNotices([resource], overrides, jest.fn())).toThrow("Missing license text for example@2.0.0");
    });

    test("generates repository Markdown from locked runtime dependencies, not development tools", () => {
        dependency("example", "Copyright example\nFull license with ``` inside");
        dependency("development-tool", "Not shipped");
        writeFileSync(join(root, "package-lock.json"), JSON.stringify({
            packages: Object.fromEntries([
                ["", { name: "mha" }],
                ["node_modules/example", { version: "1.0.0" }],
                ["node_modules/development-tool", { version: "1.0.0", dev: true }]
            ])
        }));
        generateThirdPartyNotices(root, root, overrides);
        const markdown = readFileSync(join(root, "THIRD-PARTY-NOTICES.md"), "utf8");
        expect(markdown).toContain("## example 1.0.0");
        expect(markdown).toContain("Copyright example\nFull license with ``` inside");
        expect(markdown).toContain("````text");
        expect(markdown).not.toContain("development-tool");
        writeFileSync(join(root, "node_modules", "example", "package.json"),
            JSON.stringify({ name: "example", version: "2.0.0" }));
        expect(() => generateThirdPartyNotices(root, root, overrides)).toThrow("does not match package-lock.json");
    });
});
