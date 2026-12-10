import { mhaStrings } from "./mhaStrings";
import { ParentFrame } from "./ParentFrame";
import { Poster } from "./Poster";
import { Strings } from "./Strings";
import { GetHeaders } from "./ui/getHeaders/GetHeaders";
import { ParentFrameUtils } from "./utils/ParentFrameUtils";

jest.mock("./Diag", () => ({
    diagnostics: { set: jest.fn(), trackEvent: jest.fn(), initSendTelemetry: jest.fn(), clear: jest.fn() }
}));
jest.mock("./Errors");
jest.mock("./TabNavigation");
jest.mock("./ui/getHeaders/GetHeaders");
jest.mock("./utils/ParentFrameUtils");

describe("parent clipboard state", () => {
    const loaded: Array<(headers: string, apiUsed: string) => void> = [];
    let itemChanged: () => void;
    let frame: Window;
    let copy: jest.SpyInstance;
    let registerWindow: jest.SpyInstance;
    let registerDocument: jest.SpyInstance;
    const officeDescriptor = Object.getOwnPropertyDescriptor(globalThis, "Office");

    function receiveModel(headers: string, text: string): void {
        window.dispatchEvent(new MessageEvent("message", {
            origin: Poster.site(), source: frame, data: { eventName: "modelToString", data: { headers, text } }
        }));
    }

    async function clickCopy(): Promise<void> {
        document.getElementById("copyButton")!.click();
        await Promise.resolve();
        await Promise.resolve();
    }

    beforeEach(async () => {
        jest.useFakeTimers();
        loaded.length = 0;
        document.body.innerHTML = `
            <header class="header-row"></header>
            <div id="dialog-Settings"></div><div id="dialog-Diagnostics"></div>
            <button id="copyButton">Copy</button><div id="statusMessage"></div>
            <iframe id="uiFrame"></iframe>`;
        Object.defineProperty(globalThis, "Office", {
            configurable: true,
            value: {
                context: {
                    roamingSettings: { get: (): object => ({ label: "new", url: "about:blank", checked: true }), set: jest.fn(), saveAsync: jest.fn() },
                    mailbox: { item: { itemId: "first" }, addHandlerAsync: (event: string, handler: () => void): void => { if (event === "itemChanged") itemChanged = handler; } }
                }
            }
        });
        Object.defineProperty(Office, "EventType", { value: Object.fromEntries([["ItemChanged", "itemChanged"]]) });
        jest.mocked(ParentFrameUtils.getQueryVariable).mockReturnValue("new");
        jest.mocked(ParentFrameUtils.getSettingsKey).mockReturnValue("frame");
        jest.mocked(GetHeaders.send).mockImplementation(async callback => { loaded.push(callback); });
        copy = jest.spyOn(Strings, "copyToClipboard").mockImplementation(() => Promise.resolve());
        jest.spyOn(Poster, "postMessageToFrame").mockImplementation(() => {});
        registerWindow = jest.spyOn(window, "addEventListener");
        registerDocument = jest.spyOn(document, "addEventListener");
        await ParentFrame.initUI();
        frame = document.querySelector("iframe")!.contentWindow!;
        window.dispatchEvent(new MessageEvent("message", {
            origin: Poster.site(), source: frame, data: { eventName: "frameActive" }
        }));
    });

    afterEach(() => {
        for (const [type, listener] of registerWindow.mock.calls) window.removeEventListener(type, listener);
        for (const [type, listener] of registerDocument.mock.calls) document.removeEventListener(type, listener);
        jest.restoreAllMocks();
        jest.clearAllTimers();
        jest.useRealTimers();
        document.body.replaceChildren();
        if (officeDescriptor) Object.defineProperty(globalThis, "Office", officeDescriptor);
        else Reflect.deleteProperty(globalThis, "Office");
    });

    test("does not copy empty data while headers are loading", async () => {
        await clickCopy();
        expect(copy).not.toHaveBeenCalled();
        expect(document.getElementById("statusMessage")!.textContent).toBe(mhaStrings.mhaNothingToCopy);
    });

    test("copies only an analysis matching the current headers and frame", async () => {
        loaded[0]!("Subject: first", "API");
        receiveModel("Subject: first", "First analysis");
        await clickCopy();
        expect(copy).toHaveBeenLastCalledWith("First analysis");

        copy.mockClear();
        itemChanged();
        receiveModel("Subject: first", "Old analysis");
        await clickCopy();
        expect(copy).not.toHaveBeenCalled();

        loaded[1]!("Subject: second", "API");
        receiveModel("Subject: first", "Late old analysis");
        await clickCopy();
        expect(copy).not.toHaveBeenCalled();
        receiveModel("Subject: second", "Second analysis");
        await clickCopy();
        expect(copy).toHaveBeenLastCalledWith("Second analysis");
    });

    test("ignores an older header retrieval finishing after a newer one", async () => {
        itemChanged();
        loaded[1]!("Subject: second", "API");
        receiveModel("Subject: second", "Second analysis");
        jest.mocked(Poster.postMessageToFrame).mockClear();
        loaded[0]!("Subject: first", "API");
        expect(Poster.postMessageToFrame).not.toHaveBeenCalled();
        receiveModel("Subject: first", "First analysis");
        await clickCopy();
        expect(copy).toHaveBeenLastCalledWith("Second analysis");
    });

    test("ignores analysis from a different frame even when its input matches", async () => {
        loaded[0]!("Subject: first", "API");
        window.dispatchEvent(new MessageEvent("message", {
            origin: Poster.site(), source: window, data: { eventName: "modelToString", data: { headers: "Subject: first", text: "Wrong frame" } }
        }));
        await clickCopy();
        expect(copy).not.toHaveBeenCalled();
    });

    test("clears copy data when no item remains selected", async () => {
        loaded[0]!("Subject: first", "API");
        receiveModel("Subject: first", "First analysis");
        Object.defineProperty(Office.context.mailbox, "item", { value: null });
        itemChanged();
        await clickCopy();
        expect(copy).not.toHaveBeenCalled();
    });

    test("reports clipboard rejection instead of success", async () => {
        loaded[0]!("Subject: first", "API");
        receiveModel("Subject: first", "First analysis");
        const rejected = Promise.reject(new Error("Clipboard denied"));
        void rejected.catch(() => {});
        copy.mockReturnValue(rejected);
        await clickCopy();
        expect(document.getElementById("statusMessage")!.textContent).not.toBe(mhaStrings.mhaCopied);
        expect(document.getElementById("statusMessage")!.textContent).toMatch(/copy|clipboard/i);
    });
});
