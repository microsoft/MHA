import { readFileSync } from "node:fs";
import { resolve } from "node:path";

interface LockedPackage {
    name?: string;
    version?: string;
    resolved?: string;
}

test("registry tarballs use portable URLs without pinning a specific feed", () => {
    const lock = JSON.parse(readFileSync(resolve("package-lock.json"), "utf8")) as {
        packages: Record<string, LockedPackage>;
    };
    const nonportable = Object.entries(lock.packages).flatMap(([location, entry]) => {
        if (!entry.resolved?.startsWith("https://")) return [];
        const name = entry.name ?? location.split("node_modules/").pop()!;
        const basename = name.split("/").pop()!;
        const expected = `https://registry.npmjs.org/${name}/-/${basename}-${entry.version}.tgz`;
        return entry.resolved === expected ? [] : [location];
    });

    expect(nonportable).toEqual([]);
});
