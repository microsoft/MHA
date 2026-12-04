import type { StackFrame } from "stacktrace-js";

jest.mock("./Diag", () => ({ diagnostics: { trackEvent: jest.fn() } }));

describe("conditional stack processing", () => {
    afterEach(() => {
        jest.dontMock("stacktrace-js");
        jest.resetModules();
    });

    test("loads the processor only when needed and preserves the original error", async () => {
        const fromError = jest.fn<Promise<StackFrame[]>, [Error]>().mockResolvedValue([]);
        const load = jest.fn(() => ({ fromError }));
        jest.doMock("stacktrace-js", load);
        const { Stack: processor } = await import("./stacks");

        expect(load).not.toHaveBeenCalled();
        const failure = new Error("Original failure");
        await new Promise<void>((resolve) => {
            processor.parse(failure, "context", (eventName, stack) => {
                expect(eventName).toBe("context : Original failure");
                expect(stack).toEqual([]);
                resolve();
            });
        });
        expect(fromError).toHaveBeenCalledWith(failure, processor.options);
        expect(load).toHaveBeenCalledTimes(1);
    });

    test("captures non-Error call sites before loading the processor", async () => {
        const fromError = jest.fn<Promise<StackFrame[]>, [Error]>().mockResolvedValue([]);
        jest.doMock("stacktrace-js", () => ({
            fromError,
            get: (): Promise<StackFrame[]> => Promise.resolve([])
        }));
        const { Stack: processor } = await import("./stacks");
        function requestStackBeforeLoading(): Promise<void> {
            return new Promise((resolve) => {
                processor.parse("Thrown string", null, () => resolve());
            });
        }

        await requestStackBeforeLoading();
        const captured = fromError.mock.calls[0]?.[0];
        expect(captured).toBeInstanceOf(Error);
        expect(captured?.stack).toContain("requestStackBeforeLoading");
    });

    test("reports a download failure while retaining the original error and stack", async () => {
        jest.doMock("stacktrace-js", () => { throw new Error("Stack processor download failed"); });
        const { Stack: processor } = await import("./stacks");
        const { diagnostics } = await import("./Diag");
        const failure = new Error("Original failure");

        const result = await new Promise<{ name: string; stack: string[] }>((resolve) => {
            processor.parse(failure, "context", (name, stack) => resolve({ name, stack }));
        });

        expect(result.name).toBe("context : Original failure");
        expect(result.stack.join("\n")).toContain("Original failure");
        expect(result.stack.join("\n")).toContain(failure.stack);
        expect(result.stack.join("\n")).toContain("Stack processor download failed");
        expect(diagnostics.trackEvent).toHaveBeenCalledWith({ name: "Errors.parse errback" });
    });
});
