import { Decoder } from "../2047";
import { HeaderModel } from "../HeaderModel";
import { mhaStrings } from "../mhaStrings";
import { Strings } from "../Strings";
import { Table } from "./Table";

jest.mock("@fluentui/web-components/button.js", () => ({}));
jest.mock("@fluentui/web-components/dialog.js", () => ({}));
jest.mock("../../Content/fluentCommon.css", () => ({}));
jest.mock("../../Content/Office.css", () => ({}));
jest.mock("../../Content/classicDesktopFrame.css", () => ({}));
jest.mock("../fluentTheme", () => ({}));
jest.mock("../Diag", () => ({ diagnostics: { set: jest.fn(), trackEvent: jest.fn() } }));
jest.mock("../Errors");
jest.mock("./StandaloneAbout", () => ({ initializeStandaloneAbout: jest.fn() }));
jest.mock("./Table");

describe("standalone clipboard", () => {
    let initialize: (event: Event) => void;
    let copy: jest.SpyInstance;

    beforeAll(async () => {
        const register = jest.spyOn(document, "addEventListener");
        await import("./mha");
        const ready = register.mock.calls.find(([type]) => type === "DOMContentLoaded");
        if (!ready) throw new Error("Standalone initialization was not registered");
        initialize = ready[1] as (event: Event) => void;
        document.removeEventListener("DOMContentLoaded", initialize);
        register.mockRestore();
    });

    beforeEach(async () => {
        jest.useFakeTimers();
        document.body.innerHTML = `
            <textarea id="inputHeaders"></textarea>
            <button id="analyzeButton"></button><button id="clearButton"></button><button id="copyButton"></button>
            <div id="analyzeStatusMessage" class="status-overlay-inline"></div>
            <div id="clearStatusMessage" class="status-overlay-inline"></div>
            <div id="copyStatusMessage" class="status-overlay-inline"></div>`;
        jest.spyOn(Decoder, "initialize").mockResolvedValue(undefined);
        copy = jest.spyOn(Strings, "copyToClipboard").mockResolvedValue(undefined);
        await initialize(new Event("DOMContentLoaded"));
        document.getElementById("clearButton")!.click();
        const model = await HeaderModel.create();
        model.parseHeaders("Subject: Clipboard regression\nX-Trace: first");
        jest.spyOn(HeaderModel, "create").mockResolvedValue(model);
        document.querySelector("textarea")!.value = "Subject: Clipboard regression\nX-Trace: first";
        document.getElementById("analyzeButton")!.click();
        await Promise.resolve();
        await Promise.resolve();
    });

    afterEach(() => {
        jest.restoreAllMocks();
        jest.clearAllTimers();
        jest.useRealTimers();
        document.body.replaceChildren();
        jest.mocked(Table).mockClear();
    });

    test("announces success only after the clipboard write finishes", async () => {
        let finish: (() => void) | undefined;
        copy.mockImplementation(() => new Promise<void>(resolve => { finish = resolve; }));
        document.getElementById("copyButton")!.click();
        expect(document.getElementById("copyStatusMessage")!.textContent).not.toBe(mhaStrings.mhaCopied);
        if (!finish) throw new Error("Clipboard write did not start");
        finish();
        await Promise.resolve();
        expect(document.getElementById("copyStatusMessage")!.textContent).toBe(mhaStrings.mhaCopied);
        expect(copy).toHaveBeenCalledWith(expect.stringContaining("X-Trace: first"));
    });

    test("keeps copy failures visible instead of announcing success", async () => {
        copy.mockRejectedValue(new Error("Clipboard denied"));
        document.getElementById("copyButton")!.click();
        await Promise.resolve();
        expect(document.getElementById("copyStatusMessage")!.textContent).toBe(mhaStrings.mhaCopyFailed);
        jest.advanceTimersByTime(5000);
        expect(document.getElementById("copyStatusMessage")!.textContent).toBe(mhaStrings.mhaCopyFailed);
    });

    test("does not copy cleared analysis", () => {
        document.getElementById("clearButton")!.click();
        document.getElementById("copyButton")!.click();
        expect(copy).not.toHaveBeenCalled();
        expect(document.getElementById("copyStatusMessage")!.textContent).toBe(mhaStrings.mhaNothingToCopy);
    });

    test("does not copy an older analysis while a new one is pending", () => {
        jest.mocked(HeaderModel.create).mockReturnValue(new Promise<HeaderModel>(() => {}));
        document.querySelector("textarea")!.value = "Subject: Loading";
        document.getElementById("analyzeButton")!.click();
        document.getElementById("copyButton")!.click();
        expect(copy).not.toHaveBeenCalled();
        expect(document.getElementById("copyStatusMessage")!.textContent).toBe(mhaStrings.mhaNothingToCopy);
    });

    test("does not restore copy data when an analysis finishes after Clear", async () => {
        const model = await HeaderModel.create();
        let finish: ((result: HeaderModel) => void) | undefined;
        jest.mocked(HeaderModel.create).mockReturnValue(new Promise<HeaderModel>(resolve => { finish = resolve; }));
        document.getElementById("analyzeButton")!.click();
        document.getElementById("clearButton")!.click();
        if (!finish) throw new Error("Analysis did not start");
        finish(model);
        await Promise.resolve();
        document.getElementById("copyButton")!.click();
        expect(copy).not.toHaveBeenCalled();
        expect(document.getElementById("copyStatusMessage")!.textContent).toBe(mhaStrings.mhaNothingToCopy);
    });
});
