import { initializePrinting } from "./Print";

describe("printing", () => {
    let dispose: () => void;

    beforeEach(() => {
        document.body.innerHTML = "";
        dispose = initializePrinting();
    });

    afterEach(() => {
        dispose();
        document.body.innerHTML = "";
    });

    test("prints complete current textarea values as text without changing collapsed screen content", () => {
        document.body.innerHTML = `
            <div class="collapsibleWrapper">
                <button aria-expanded="false">Original Headers</button>
                <textarea id="originalHeaders" class="collapsibleElement hiddenElement"></textarea>
            </div>`;
        const textarea = document.querySelector("textarea")!;
        textarea.value = "Subject: <img src=x onerror=alert(1)>\n" + "Long header\n".repeat(100);
        const screenMarkup = document.body.innerHTML;

        window.dispatchEvent(new Event("beforeprint"));

        const printable = document.querySelector("pre.print-only");
        expect(printable?.textContent).toBe(textarea.value);
        expect(printable?.querySelector("img")).toBeNull();
        expect(textarea.className).toBe("collapsibleElement hiddenElement");
        expect(document.querySelector("button")?.getAttribute("aria-expanded")).toBe("false");

        window.dispatchEvent(new Event("afterprint"));
        expect(document.body.innerHTML).toBe(screenMarkup);
    });

    test("prints the iframe analysis in normal document flow without modifying the live frame", () => {
        document.body.innerHTML = "<div class=\"frame-row\"><iframe id=\"uiFrame\"></iframe></div>";
        const frame = document.querySelector("iframe")!;
        const frameDocument = frame.contentDocument!;
        frameDocument.body.innerHTML = `
            <div class="header-view" data-content="other-view" style="display: none">
                <div class="code-box"><pre>Last Other header</pre></div>
                <textarea>Original headers</textarea>
            </div>
            <pre class="print-only">Stale mirror from the frame's beforeprint event</pre>
            <template><div>Unused template</div></template>
            <script type="application/json">{}</script>`;
        frameDocument.querySelector("textarea")!.value = "Current headers";
        const constructInFrame = jest.fn();
        frameDocument.defaultView!.customElements.define("print-test-component", class extends frameDocument.defaultView!.HTMLElement {
            public constructor() {
                super();
                constructInFrame();
            }
        });
        frameDocument.body.appendChild(frameDocument.createElement("print-test-component"));
        const screenMarkup = frameDocument.body.innerHTML;

        window.dispatchEvent(new Event("beforeprint"));

        const snapshot = document.querySelector(".print-frame")!;
        expect(snapshot).not.toBeNull();
        expect(snapshot.parentElement).toBe(document.body);
        expect(snapshot.textContent).toContain("Last Other header");
        expect(snapshot.querySelector("pre.print-only")?.textContent).toBe("Current headers");
        expect(snapshot.querySelectorAll("pre.print-only")).toHaveLength(1);
        expect(snapshot.textContent).not.toContain("Stale mirror");
        expect(snapshot.querySelector("script, template")).toBeNull();
        expect(constructInFrame).toHaveBeenCalledTimes(1);
        expect(frameDocument.body.innerHTML).toBe(screenMarkup);

        window.dispatchEvent(new Event("afterprint"));
        expect(document.querySelector(".print-frame")).toBeNull();
        expect(frameDocument.body.innerHTML).toBe(screenMarkup);
    });

    test("expands closed raw disclosures for printing and restores their prior state", () => {
        document.body.innerHTML = `
            <details><summary>Closed report</summary><pre>Raw report</pre></details>
            <details open><summary>Open report</summary><pre>Another report</pre></details>`;
        const details = Array.from(document.querySelectorAll("details"));

        window.dispatchEvent(new Event("beforeprint"));
        expect(details.map(disclosure => disclosure.open)).toEqual([true, true]);
        window.dispatchEvent(new Event("beforeprint"));
        expect(details.map(disclosure => disclosure.open)).toEqual([true, true]);
        window.dispatchEvent(new Event("afterprint"));
        expect(details.map(disclosure => disclosure.open)).toEqual([false, true]);
    });

    test("repeated previews use fresh values and disposal removes temporary content and listeners", () => {
        document.body.innerHTML = "<textarea>First message</textarea>";
        window.dispatchEvent(new Event("beforeprint"));
        window.dispatchEvent(new Event("beforeprint"));
        expect(document.querySelectorAll("pre.print-only")).toHaveLength(1);

        document.querySelector("textarea")!.value = "Second message";
        window.dispatchEvent(new Event("beforeprint"));
        expect(document.querySelector("pre.print-only")?.textContent).toBe("Second message");

        dispose();
        expect(document.querySelector(".print-only")).toBeNull();
        window.dispatchEvent(new Event("beforeprint"));
        expect(document.querySelector(".print-only")).toBeNull();
    });
});
