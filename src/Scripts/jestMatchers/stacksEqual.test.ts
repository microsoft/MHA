import "./stacksEqual";
import { expect } from "@jest/globals";

describe("application stack comparison", () => {
    const applicationStack = [
        "capture (src\\Scripts\\Errors.test.ts)",
        "caller (src\\Scripts\\Errors.test.ts)"
    ];

    test.each([
        "processTicksAndRejections (node:internal/process/task_queues:95:5)",
        "processTicksAndRejections (node:internal/process/task_queues)",
        "AsyncResource.runInAsyncScope (node:internal/async_hooks:214:14)"
    ])("ignores optional runtime frame %s", (frame) => {
        expect([...applicationStack, frame]).stacksEqual(applicationStack);
        expect(applicationStack).stacksEqual([frame, ...applicationStack]);
    });

    test("rejects a missing application frame", () => {
        expect(applicationStack.slice(0, 1)).not.stacksEqual(applicationStack);
    });

    test("rejects a changed application frame", () => {
        expect([
            "differentCaller (src\\Scripts\\Errors.test.ts)",
            ...applicationStack.slice(1),
            "processTicksAndRejections (node:internal/process/task_queues)"
        ]).not.stacksEqual(applicationStack);
    });

    test("rejects reordered application frames", () => {
        expect([...applicationStack].reverse()).not.stacksEqual(applicationStack);
    });
});
