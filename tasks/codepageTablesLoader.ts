import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";

import type { LoaderContext } from "webpack";

export default function codepageTablesLoader(
    this: Pick<LoaderContext<object>, "resourcePath" | "addDependency">,
    source: string
): string {
    const directory = dirname(this.resourcePath);
    const packagePath = join(directory, "package.json");
    this.addDependency(packagePath);
    const metadata = JSON.parse(readFileSync(packagePath, "utf8")) as { version: string };
    // UTF-8 and ASCII are implemented by cputils, without mapping tables.
    const tables = [1252, 28591, 28598, 936, 51949].map((codepage) => {
        const tablePath = join(directory, "bits", `${codepage}.js`);
        this.addDependency(tablePath);
        return readFileSync(tablePath, "utf8");
    });

    return `${source.slice(0, source.indexOf("\n"))}
var cptable = {version: ${JSON.stringify(metadata.version)}};
${tables.join("\n")}
module.exports = cptable;
`;
}
