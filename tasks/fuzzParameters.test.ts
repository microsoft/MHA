import { fuzzParameters } from "./fuzzParameters";

describe("Fuzz replay parameters", () => {
    beforeEach(() => {
        jest.replaceProperty(process, "env", {});
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    test("uses bounded defaults and accepts a reproducible larger run", () => {
        expect(fuzzParameters()).toEqual({ numRuns: 200 });
        process.env["FUZZ_RUNS"] = "10000";
        process.env["FUZZ_SEED"] = "-2147483648";
        process.env["FUZZ_PATH"] = "12:0:3";
        expect(fuzzParameters()).toEqual({ numRuns: 10000, seed: -2147483648, path: "12:0:3" });
    });

    test.each(["0", "-1", "abc", "Infinity", "1.5"])("rejects invalid iteration count %s", (value: string) => {
        process.env["FUZZ_RUNS"] = value;
        expect(fuzzParameters).toThrow("FUZZ_RUNS must be a positive safe integer");
    });

    test.each(["", "abc", "1.5", "2147483648", "-2147483649"])("rejects invalid seed %s", (value: string) => {
        process.env["FUZZ_SEED"] = value;
        expect(fuzzParameters).toThrow("FUZZ_SEED must be a signed 32-bit integer");
    });

    test("does not replay a shrinking path with a random seed", () => {
        process.env["FUZZ_PATH"] = "12:0:3";
        expect(fuzzParameters).toThrow("FUZZ_PATH requires FUZZ_SEED");
    });
});
