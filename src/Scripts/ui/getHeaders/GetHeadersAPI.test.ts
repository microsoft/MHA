import { GetHeaders } from "./GetHeaders";
import { GetHeadersAPI } from "./GetHeadersAPI";
import { GetHeadersRest } from "./GetHeadersRest";

jest.mock("../../Diag");
jest.mock("../../Errors");
jest.mock("../../ParentFrame");

describe("Direct header capability", () => {
    const originalOffice = Object.getOwnPropertyDescriptor(globalThis, "Office");
    const rawHeaders = "Received: first\r\n\tcontinued\r\nReceived: second\r\nX-Test: one\r\nX-Test: two\r\n";

    function setupOffice(): {
        mailbox: {
            item: {
                itemId: string;
                getAllInternetHeadersAsync?: (callback: (result: Office.AsyncResult<string>) => void) => void;
            };
            getCallbackTokenAsync?: () => void;
            initialData?: { permissionLevel: number };
        };
        requirements: { isSetSupported: jest.Mock<boolean, [string, string]> };
        } {
        const context = {
            mailbox: {
                item: {
                    itemId: "test-item",
                    getAllInternetHeadersAsync: (callback: (result: Office.AsyncResult<string>) => void): void => {
                        callback({ status: Office.AsyncResultStatus.Succeeded, value: rawHeaders } as Office.AsyncResult<string>);
                    }
                }
            },
            requirements: { isSetSupported: jest.fn<boolean, [string, string]>(() => true) }
        };
        Object.defineProperty(globalThis, "Office", {
            configurable: true,
            value: { context, ["AsyncResultStatus"]: { ["Succeeded"]: "succeeded" } }
        });
        return context;
    }

    afterEach(() => {
        jest.clearAllMocks();
        if (originalOffice) Object.defineProperty(globalThis, "Office", originalOffice);
        else Reflect.deleteProperty(globalThis, "Office");
    });

    test("reads unmodified headers without legacy token APIs or private permission metadata", async () => {
        const context = setupOffice();

        expect(GetHeadersAPI.canUseAPI()).toBe(true);
        expect(await GetHeadersAPI.send()).toBe(rawHeaders);
        expect(context.requirements.isSetSupported).toHaveBeenCalledWith("Mailbox", "1.8");
    });

    test("supports the documented Mailbox 1.8 minimum", () => {
        const context = setupOffice();
        context.mailbox.initialData = { permissionLevel: 1 };
        context.mailbox.getCallbackTokenAsync = jest.fn();
        context.requirements.isSetSupported.mockImplementation((name, version) => name === "Mailbox" && version === "1.8");

        expect(GetHeadersAPI.canUseAPI()).toBe(true);
    });

    test("does not attempt a missing direct header method", () => {
        const context = setupOffice();
        context.mailbox.initialData = { permissionLevel: 1 };
        context.mailbox.getCallbackTokenAsync = jest.fn();
        delete context.mailbox.item.getAllInternetHeadersAsync;

        expect(GetHeadersAPI.canUseAPI()).toBe(false);
    });

    test("retains requirement-set and explicit permission checks", () => {
        const context = setupOffice();
        context.mailbox.initialData = { permissionLevel: 0 };
        expect(GetHeadersAPI.canUseAPI()).toBe(false);

        context.mailbox.initialData.permissionLevel = 1;
        context.requirements.isSetSupported.mockReturnValue(false);
        expect(GetHeadersAPI.canUseAPI()).toBe(false);
    });

    test("retains legacy REST token and strict permission requirements", () => {
        const context = setupOffice();
        expect(GetHeadersRest.canUseRest()).toBe(false);

        context.mailbox.initialData = { permissionLevel: 1 };
        expect(GetHeadersRest.canUseRest()).toBe(false);

        context.mailbox.getCallbackTokenAsync = jest.fn();
        expect(GetHeadersRest.canUseRest()).toBe(true);
        expect(GetHeaders.sufficientPermission(true)).toBe(true);
    });
});
