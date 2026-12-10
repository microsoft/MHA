export function fuzzParameters(): { numRuns: number; seed?: number; path?: string } {
    const numRuns = Number(process.env["FUZZ_RUNS"] ?? 200);
    if (!Number.isSafeInteger(numRuns) || numRuns < 1) {
        throw new Error("FUZZ_RUNS must be a positive safe integer");
    }

    const seedText = process.env["FUZZ_SEED"];
    const seed = seedText === undefined ? undefined : Number(seedText);
    if (seedText !== undefined &&
        (!/^-?\d+$/.test(seedText) || !Number.isInteger(seed) || Number(seed) < -2147483648 || Number(seed) > 2147483647)) {
        throw new Error("FUZZ_SEED must be a signed 32-bit integer");
    }

    const path = process.env["FUZZ_PATH"];
    if (path !== undefined && seed === undefined) {
        throw new Error("FUZZ_PATH requires FUZZ_SEED; select a single property with Jest -t when replaying");
    }

    return {
        numRuns,
        ...(seed === undefined ? {} : { seed }),
        ...(path === undefined ? {} : { path })
    };
}
