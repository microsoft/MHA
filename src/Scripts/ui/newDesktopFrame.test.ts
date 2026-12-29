import { readFileSync } from "node:fs";
import { resolve } from "node:path";

interface ComponentManifest {
    modules: { declarations?: { tagName?: string }[] }[];
}

test("desktop controls use supported Fluent components with explicit registration", () => {
    const markup = readFileSync(resolve("src", "Pages", "newDesktopFrame.html"), "utf8");
    const source = readFileSync(resolve("src", "Scripts", "ui", "newDesktopFrame.ts"), "utf8");
    const manifest = JSON.parse(readFileSync(
        resolve("node_modules", "@fluentui", "web-components", "custom-elements.json"), "utf8"
    )) as ComponentManifest;
    const supported = new Set(manifest.modules.flatMap(module =>
        module.declarations?.flatMap(declaration => declaration.tagName ? [declaration.tagName] : []) ?? []
    ));
    const used = new Set(Array.from(markup.matchAll(/<(fluent-[\w-]+)/g), match => match[1]!));

    expect([...used].filter(tag => !supported.has(tag))).toEqual([]);
    for (const tag of used) {
        expect(source).toContain(`import "@fluentui/web-components/${tag.substring("fluent-".length)}.js";`);
    }
});

test("unmapped header names are rendered as text", () => {
    const source = readFileSync(resolve("src", "Scripts", "ui", "newDesktopFrame.ts"), "utf8");

    expect(source).toMatch(
        /if \(row\.url\) \{\s*DomUtils\.setTemplateHTML\(clone, "\.row-header", row\.url\);\s*\} else \{\s*DomUtils\.setTemplateText\(clone, "\.row-header", row\.label \|\| row\.header\);\s*\}/
    );
});
