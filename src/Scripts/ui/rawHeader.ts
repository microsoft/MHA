import { mhaStrings } from "../mhaStrings";

export function createRawHeader(headerName: string, value: string): HTMLDetailsElement {
    const details = document.createElement("details");
    details.className = "raw-header";
    const summary = document.createElement("summary");
    summary.textContent = `${mhaStrings.mhaRawHeader}: ${headerName}`;
    const pre = document.createElement("pre");
    const code = document.createElement("code");
    code.textContent = `${headerName}: ${value}`;
    pre.appendChild(code);
    details.append(summary, pre);
    return details;
}
