import { Strings } from "./Strings";

jest.mock("./Diag", () => ({ diagnostics: { trackEvent: jest.fn() } }));

describe("copyToClipboard", () => {
    const clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    const commandDescriptor = Object.getOwnPropertyDescriptor(document, "execCommand");
    const writeText = jest.fn().mockResolvedValue(undefined);
    const execCommand = jest.fn().mockReturnValue(true);

    beforeEach(() => {
        writeText.mockReset().mockResolvedValue(undefined);
        execCommand.mockReset().mockReturnValue(true);
        Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
        Object.defineProperty(document, "execCommand", { configurable: true, value: execCommand });
    });

    afterEach(() => {
        document.body.replaceChildren();
        if (clipboardDescriptor) Object.defineProperty(navigator, "clipboard", clipboardDescriptor);
        else Reflect.deleteProperty(navigator, "clipboard");
        if (commandDescriptor) Object.defineProperty(document, "execCommand", commandDescriptor);
        else Reflect.deleteProperty(document, "execCommand");
    });

    test("waits for the asynchronous fallback before reporting success", async () => {
        execCommand.mockReturnValue(false);
        let finish: (() => void) | undefined;
        writeText.mockImplementation(() => new Promise<void>(resolve => { finish = resolve; }));
        const copying = Strings.copyToClipboard("analysis");
        expect(copying).toBeInstanceOf(Promise);
        expect(writeText).toHaveBeenCalledWith("analysis");
        if (!finish) throw new Error("Clipboard write did not start");
        finish();
        await expect(copying).resolves.toBeUndefined();
    });

    test("rejects when both clipboard methods fail", async () => {
        execCommand.mockReturnValue(false);
        writeText.mockRejectedValue(new Error("Clipboard denied"));
        await expect(Strings.copyToClipboard("analysis")).rejects.toThrow();
    });

    test("cleans up and falls back when execCommand throws", async () => {
        execCommand.mockImplementation(() => { throw new Error("Legacy copy unavailable"); });
        await expect(Strings.copyToClipboard("analysis")).resolves.toBeUndefined();
        expect(writeText).toHaveBeenCalledWith("analysis");
        expect(document.querySelector("textarea")).toBeNull();
    });

    test("restores focus and selection after the textarea fallback", async () => {
        document.body.innerHTML = "<input value=\"selected text\">";
        const input = document.querySelector("input")!;
        input.focus();
        input.setSelectionRange(2, 8);
        await Strings.copyToClipboard("analysis");
        expect(document.activeElement).toBe(input);
        expect([input.selectionStart, input.selectionEnd]).toEqual([2, 8]);
        expect(document.querySelector("textarea")).toBeNull();
        expect(writeText).not.toHaveBeenCalled();
    });

    test("rejects without leaking temporary elements when clipboard APIs are unavailable", async () => {
        Object.defineProperty(document, "execCommand", { configurable: true, value: undefined });
        Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined });
        await expect(Strings.copyToClipboard("analysis")).rejects.toThrow();
        expect(document.querySelector("textarea")).toBeNull();
    });
});

describe("joinArray Tests", () => {
    test("null", () => { expect(Strings.joinArray(null, " : ")).toBe(""); });
    test("[\"1\"]", () => { expect(Strings.joinArray(["1"], " : ")).toBe("1"); });
    test("[\"1\", \"2\"]", () => { expect(Strings.joinArray(["1", "2"], " : ")).toBe("1 : 2"); });
    test("[null, \"2\"]", () => { expect(Strings.joinArray([null, "2"], " : ")).toBe("2"); });
    test("[\"1\", null]", () => { expect(Strings.joinArray(["1", null], " : ")).toBe("1"); });
    test("[\"1\", null, \"3\"]", () => { expect(Strings.joinArray(["1", null, "3"], " : ")).toBe("1 : 3"); });
    test("[1 : 2]", () => { expect(Strings.joinArray([1, 2], " : ")).toBe("1 : 2"); });
});
