import "@fluentui/web-components/button.js";
import "@fluentui/web-components/dialog.js";
import "../fluentTheme";
import "../../Content/fluentCommon.css";
import "../../Content/Office.css";
import "../../Content/classicDesktopFrame.css";

import { Decoder } from "../2047";
import { diagnostics } from "../Diag";
import { Errors } from "../Errors";
import { HeaderModel } from "../HeaderModel";
import { mhaStrings } from "../mhaStrings";
import { Strings } from "../Strings";
import { DomUtils } from "./domUtils";
import { initializePrinting } from "./Print";
import { initializeStandaloneAbout } from "./StandaloneAbout";
import { Table } from "./Table";

let viewModel: HeaderModel | null = null;
let analysisRequest = 0;
let table: Table;

function enableSpinner() {
    const responseElement = document.getElementById("response");
    if (responseElement) {
        responseElement.style.backgroundImage = "url(../Resources/loader.gif)";
        responseElement.style.backgroundRepeat = "no-repeat";
        responseElement.style.backgroundPosition = "center";
    }
}

function disableSpinner() {
    const responseElement = document.getElementById("response");
    if (responseElement) {
        responseElement.style.background = "none";
    }
}

const statusMessageTimeouts: Map<string, NodeJS.Timeout> = new Map();

function updateStatus(statusText: string) {
    DomUtils.setText("#status", statusText);
    if (viewModel !== null) {
        viewModel.status = statusText;
    }

    table.recalculateVisibility();
}

function dismissAllStatusMessages() {
    // Clear all pending timeouts
    statusMessageTimeouts.forEach(timeoutId => {
        clearTimeout(timeoutId);
    });
    statusMessageTimeouts.clear();

    // Find all status overlay elements and hide them
    document.querySelectorAll(".status-overlay-inline.show").forEach(element => {
        element.classList.remove("show");
        // Clear text content so next announcement is detected as a change
        element.textContent = "";
    });
}

function showStatusMessage(elementId: string, message: string, duration = 2000) {
    // Dismiss any currently showing status messages first
    dismissAllStatusMessages();

    const statusElement = document.getElementById(elementId);
    if (statusElement) {
        // Update the message text
        statusElement.textContent = message;
        statusElement.classList.add("show");

        // Hide after specified duration and track the timeout
        if (duration <= 0) return;
        const timeoutId = setTimeout(() => {
            statusElement.classList.remove("show");
            statusElement.textContent = "";
            statusMessageTimeouts.delete(elementId);
        }, duration);

        statusMessageTimeouts.set(elementId, timeoutId);
    }
}

// Do our best at recognizing RFC 2822 headers:
// http://tools.ietf.org/html/rfc2822
async function analyze() {
    diagnostics.trackEvent({ name: "analyzeHeaders" });
    const headerText = DomUtils.getValue("#inputHeaders");

    if (!headerText.trim()) {
        showStatusMessage("analyzeStatusMessage", mhaStrings.mhaNoHeaders);
        return;
    }

    const requestId = ++analysisRequest;
    viewModel = null;
    dismissAllStatusMessages();
    const model = await HeaderModel.create(headerText);
    if (requestId !== analysisRequest) return;
    viewModel = model;

    // Clear UI before rebuilding to ensure clean state
    table.rebuildSections(null);

    table.resetArrows();

    enableSpinner();
    updateStatus(mhaStrings.mhaLoading);

    table.initializeTableUI(viewModel);
    updateStatus("");

    disableSpinner();

    showStatusMessage("analyzeStatusMessage", mhaStrings.mhaAnalyzed);
}

function clear() {
    analysisRequest++;
    viewModel = null;
    DomUtils.setValue("#inputHeaders", "");

    table.rebuildSections(null);

    showStatusMessage("clearStatusMessage", mhaStrings.mhaCleared);

    // Delay focus to allow screen reader to fully announce status message
    setTimeout(() => {
        document.getElementById("inputHeaders")?.focus();
    }, 1000);
}

async function copy(): Promise<void> {
    if (!viewModel || !viewModel.hasData) {
        showStatusMessage("copyStatusMessage", mhaStrings.mhaNothingToCopy);
        return;
    }

    document.getElementById("copyButton")?.focus();
    const requestId = analysisRequest;
    try {
        await Strings.copyToClipboard(viewModel.toString());
        if (requestId === analysisRequest) showStatusMessage("copyStatusMessage", mhaStrings.mhaCopied);
    } catch {
        Errors.logMessage(mhaStrings.mhaCopyFailed);
        if (requestId === analysisRequest) showStatusMessage("copyStatusMessage", mhaStrings.mhaCopyFailed, 0);
    }
}

document.addEventListener("DOMContentLoaded", async function(): Promise<void> {
    initializePrinting();
    diagnostics.set("API used", "standalone");
    initializeStandaloneAbout();
    table = new Table();
    table.initializeTableUI();
    table.makeResizablePane("inputHeaders", "sectionHeader", mhaStrings.mhaPrompt, () => true);

    try {
        await Decoder.initialize();
    } catch (error) {
        Errors.log(error, mhaStrings.mhaDecoderFailed);
        DomUtils.setText("#status", mhaStrings.mhaDecoderFailed);
        DomUtils.removeClass("#response", "hiddenElement");
        DomUtils.removeClass("#status", "hiddenElement");
        return;
    }

    (document.querySelector("#analyzeButton") as HTMLButtonElement).onclick = analyze;
    (document.querySelector("#clearButton") as HTMLButtonElement).onclick = clear;
    (document.querySelector("#copyButton") as HTMLButtonElement).onclick = copy;
});
