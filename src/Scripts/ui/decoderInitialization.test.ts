import { Decoder } from "../2047";
import { Errors } from "../Errors";
import { mhaStrings } from "../mhaStrings";
import { Poster } from "../Poster";
import { Table } from "./Table";

jest.mock("@fluentui/web-components/button.js", () => ({}));
jest.mock("@fluentui/web-components/dialog.js", () => ({}));
jest.mock("../../Content/fluentCommon.css", () => ({}));
jest.mock("../../Content/Office.css", () => ({}));
jest.mock("../../Content/classicDesktopFrame.css", () => ({}));
jest.mock("../fluentTheme", () => ({}));
jest.mock("../Diag", () => ({ diagnostics: { set: jest.fn() } }));
jest.mock("./StandaloneAbout", () => ({ initializeStandaloneAbout: jest.fn() }));

describe("decoder initialization failures", () => {
    test.each(["./mha", "./classicDesktopFrame"])("%s displays a persistent error without becoming ready", async (entry) => {
        document.body.innerHTML = "<section id=\"response\" class=\"hiddenElement\"><div id=\"status\" class=\"hiddenElement\"></div></section>";
        const failure = new Error("Legacy decoder download failed");
        jest.spyOn(Decoder, "initialize").mockRejectedValue(failure);
        jest.spyOn(Errors, "log").mockImplementation(() => {});
        jest.spyOn(Poster, "postMessageToParent").mockImplementation(() => {});
        jest.spyOn(Table.prototype, "initializeTableUI").mockImplementation(() => {});
        jest.spyOn(Table.prototype, "makeResizablePane").mockImplementation(() => {});
        const register = jest.spyOn(document, "addEventListener");
        const consoleError = jest.spyOn(console, "error").mockImplementation(() => {});
        try {
            await import(entry);
            document.dispatchEvent(new Event("DOMContentLoaded"));
            await Promise.resolve();

            expect(document.getElementById("response")?.classList.contains("hiddenElement")).toBe(false);
            expect(document.getElementById("status")?.classList.contains("hiddenElement")).toBe(false);
            expect(document.getElementById("status")?.textContent).toBe(
                entry === "./mha" ? mhaStrings.mhaDecoderFailed : "Failed initializing frame"
            );
            expect(Poster.postMessageToParent).not.toHaveBeenCalledWith("frameActive");
            if (entry === "./mha") {
                expect(Errors.log).toHaveBeenCalledWith(failure, mhaStrings.mhaDecoderFailed);
            } else {
                expect(consoleError).toHaveBeenCalledWith("Error:", failure);
            }
        } finally {
            for (const [type, listener] of register.mock.calls) {
                document.removeEventListener(type, listener);
            }
            jest.restoreAllMocks();
            jest.clearAllMocks();
            document.body.innerHTML = "";
        }
    });
});
