import { getBuildInfo, getCommitUrl, isLocalBuild } from "../BuildInfo";

interface FluentDialog extends HTMLElement {
    show(): void;
    hide(): void;
}

export function initializeAbout(): void {
    const dialog = document.getElementById("aboutDialog") as FluentDialog;
    const aboutButton = document.getElementById("aboutButton") as HTMLButtonElement;
    const closeButton = document.getElementById("aboutCloseButton") as HTMLButtonElement;
    const buildElement = document.getElementById("aboutBuild") as HTMLElement;
    const commitLabel = document.getElementById("aboutCommitLabel") as HTMLElement | null;
    const commitLink = document.getElementById("aboutCommit") as HTMLAnchorElement;
    const builtAtElement = document.getElementById("aboutBuiltAt") as HTMLTimeElement;
    const buildInfo = getBuildInfo();

    buildElement.textContent = isLocalBuild() ? "Local" : buildInfo.buildNumber;
    if (commitLabel) commitLabel.textContent = isLocalBuild() ? "Base commit" : "Commit";
    commitLink.textContent = buildInfo.commit;
    commitLink.href = getCommitUrl();
    builtAtElement.textContent = buildInfo.builtAt;
    builtAtElement.dateTime = buildInfo.builtAt;
    dialog.hidden = false;

    const settings = document.getElementById("dialog-Settings") as FluentDialog | null;
    const closeAbout = (): void => {
        dialog.hide();
        if (settings) {
            settings.addEventListener("toggle", (): void => aboutButton.focus(), { once: true });
            settings.show();
        }
    };
    aboutButton.onclick = (): void => {
        settings?.hide();
        dialog.show();
    };
    closeButton.onclick = closeAbout;
    dialog.addEventListener("click", (event: Event): void => {
        if (event.target === dialog) closeAbout();
    });
    dialog.addEventListener("keydown", (event: KeyboardEvent): void => {
        if (event.key === "Escape") {
            event.preventDefault();
            closeAbout();
        }
    });
}
import "../../Content/about.css";
