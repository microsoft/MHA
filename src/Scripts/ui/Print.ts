export function initializePrinting(): () => void {
    let temporaryElements: HTMLElement[] = [];
    let openedDetails: HTMLDetailsElement[] = [];

    const cleanup = (): void => {
        temporaryElements.forEach(element => element.remove());
        temporaryElements = [];
        openedDetails.forEach(details => { details.open = false; });
        openedDetails = [];
    };

    const prepare = (): void => {
        cleanup();

        const frame = document.getElementById("uiFrame") as HTMLIFrameElement | null;
        const frameBody = frame?.contentDocument?.body;
        if (frameBody) {
            // A viewport-sized iframe cannot reliably paginate; snapshot into normal flow.
            const snapshot = document.createElement("div");
            snapshot.className = "print-only print-frame";
            Array.from(frameBody.children).forEach(element => {
                if (!element.matches("script, template, .print-only")) {
                    snapshot.appendChild(document.importNode(element, true));
                }
            });
            snapshot.querySelectorAll("script, template, .print-only").forEach(element => element.remove());
            document.body.appendChild(snapshot);
            temporaryElements.push(snapshot);
        }

        document.querySelectorAll("details:not([open])").forEach(details => {
            const disclosure = details as HTMLDetailsElement;
            openedDetails.push(disclosure);
            disclosure.open = true;
        });

        document.querySelectorAll("textarea").forEach(textarea => {
            const text = document.createElement("pre");
            text.className = "print-only print-headers";
            text.textContent = textarea.value;
            textarea.after(text);
            temporaryElements.push(text);
        });
    };

    window.addEventListener("beforeprint", prepare);
    window.addEventListener("afterprint", cleanup);
    return (): void => {
        cleanup();
        window.removeEventListener("beforeprint", prepare);
        window.removeEventListener("afterprint", cleanup);
    };
}
