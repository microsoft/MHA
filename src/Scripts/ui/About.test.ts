import { readFileSync } from "node:fs";
import { join } from "node:path";

import { initializeAbout } from "./About";

jest.mock("../../Content/about.css", () => ({}));

describe("About", () => {
    beforeEach(() => {
        document.body.innerHTML = readFileSync(join(process.cwd(), "src", "Pages", "about.html"), "utf8")
            + "<button id=\"aboutButton\">About</button>";
    });

    test("opens About from Outlook Settings and restores Settings on Escape", () => {
        const settings = document.createElement("div") as HTMLDivElement & { show: jest.Mock; hide: jest.Mock };
        settings.id = "dialog-Settings";
        settings.append(document.getElementById("aboutButton") as HTMLElement);
        document.body.append(settings);
        const about = document.getElementById("aboutDialog") as HTMLElement & { show: jest.Mock; hide: jest.Mock };
        about.show = jest.fn();
        about.hide = jest.fn();
        settings.show = jest.fn(() => settings.dispatchEvent(new CustomEvent("toggle", { detail: { newState: "open" } })));
        settings.hide = jest.fn();
        initializeAbout();
        document.getElementById("aboutButton")?.click();
        expect(settings.hide).toHaveBeenCalledTimes(1);
        expect(about.show).toHaveBeenCalledTimes(1);
        about.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        expect(about.hide).toHaveBeenCalledTimes(1);
        expect(settings.show).toHaveBeenCalledTimes(1);
        expect(document.activeElement?.id).toBe("aboutButton");
    });

    test("renders local build metadata and opens and closes About", () => {
        const dialog = document.getElementById("aboutDialog") as HTMLElement & { show: jest.Mock; hide: jest.Mock };
        dialog.show = jest.fn();
        dialog.hide = jest.fn();

        initializeAbout();

        expect(document.getElementById("aboutBuild")?.textContent).toBe("Local");
        expect(document.getElementById("aboutCommit")?.textContent).toBe("0".repeat(40));
        expect((document.getElementById("aboutCommit") as HTMLAnchorElement).href)
            .toBe(`https://github.com/microsoft/MHA/commit/${"0".repeat(40)}`);
        expect(document.getElementById("aboutBuiltAt")?.textContent).toBe("1970-01-01T00:00:00.000Z");
        expect(dialog.hidden).toBe(false);

        document.getElementById("aboutButton")?.click();
        expect(dialog.show).toHaveBeenCalledTimes(1);
        document.getElementById("aboutCloseButton")?.click();
        expect(dialog.hide).toHaveBeenCalledTimes(1);
    });
});
