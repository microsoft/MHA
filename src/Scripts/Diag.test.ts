import type { IEventTelemetry, ITelemetryItem } from "@microsoft/applicationinsights-web";
import type { StackFrame } from "stacktrace-js";

const mockClient = {
    addTelemetryInitializer: jest.fn<void, [(envelope: ITelemetryItem) => boolean]>(),
    loadAppInsights: jest.fn(),
    trackPageView: jest.fn(),
    trackEvent: jest.fn<void, [IEventTelemetry]>()
};

jest.mock("@microsoft/applicationinsights-web", () => Object.fromEntries([
    ["ApplicationInsights", jest.fn(() => mockClient)]
]));
jest.mock("./ParentFrame", () => ({}));
jest.mock("./ui/getHeaders/GetHeaders", () => ({}));
jest.mock("./ui/getHeaders/GetHeadersAPI", () => ({}));
jest.mock("./ui/getHeaders/GetHeadersRest", () => ({}));

describe("conditional exception details", () => {
    afterEach(() => {
        jest.dontMock("stacktrace-js");
        jest.resetModules();
        jest.clearAllMocks();
    });

    test.each([false, true])("loads only for exceptions and reports download failure=%s", async (failDownload) => {
        const fromError = jest.fn<Promise<StackFrame[]>, [Error]>().mockResolvedValue([]);
        const failure = new Error("Stack processor download failed");
        const load = jest.fn(() => {
            if (failDownload) throw failure;
            return { fromError };
        });
        jest.doMock("stacktrace-js", load);
        await import("./Diag");
        expect(load).not.toHaveBeenCalled();

        const initializer = mockClient.addTelemetryInitializer.mock.calls[0]![0];
        initializer({ name: "Ordinary event", baseType: "EventData", data: {} });
        expect(load).not.toHaveBeenCalled();

        const original = new Error("Original exception");
        const reported = new Promise<IEventTelemetry>((resolveEvent) => {
            mockClient.trackEvent.mockImplementationOnce(resolveEvent);
        });
        initializer({
            name: "Exception", baseType: "ExceptionData", data: {},
            baseData: { exceptions: [original] }
        });
        const event = await reported;
        if (failDownload) {
            expect(event.name).toBe("Exception Details failed");
            expect(event.properties?.["message"]).toBe(failure.message);
            expect(event.properties?.["stack"]).toBe(failure.stack);
        } else {
            expect(fromError).toHaveBeenCalledWith(original);
            expect(event.name).toBe("Exception Details");
            expect(event.properties?.["error"]).toBe(original);
        }
    });
});
