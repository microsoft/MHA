import { ViolationUI } from "./ViolationUI";
import { SimpleValidationRule } from "../rules/types/SimpleValidationRule";

describe("ViolationUI", () => {
    afterEach(() => {
        document.body.replaceChildren();
    });

    it.each([
        { view: "classic", layoutTemplate: "", finding: "Warning", keepCardHeading: false },
        { view: "desktop", layoutTemplate: "<template id=\"diagnostics-accordion-template\"><fluent-accordion></fluent-accordion></template>", finding: "Warning", keepCardHeading: true },
        { view: "mobile", layoutTemplate: "<template id=\"diagnostics-section-template\"><div><div class=\"diagnostics-accordion\"></div></div></template>", finding: "Warning", keepCardHeading: true },
        { view: "classic with a distinct finding", layoutTemplate: "", finding: "Different finding", keepCardHeading: true }
    ])("avoids redundant classic headings while retaining other headings: $view", ({ layoutTemplate, finding, keepCardHeading }) => {
        document.body.innerHTML = `
            ${layoutTemplate}
            <template id="diagnostic-accordion-item-template">
                <div>
                    <div class="violation-card-header">
                        <span class="severity-badge"></span>
                        <span class="violation-message"></span>
                    </div>
                    <div class="diagnostic-content"></div>
                </div>
            </template>
            <template id="violation-card-template">
                <div class="violation-card">
                    <div class="violation-card-header">
                        <span class="severity-badge"></span>
                        <span class="violation-message"></span>
                    </div>
                    <div class="violation-rule"></div>
                    <div class="violation-parent-message"></div>
                </div>
            </template>`;
        const section = ViolationUI.buildDiagnosticsSection([{
            groupId: "test",
            displayName: "Warning",
            severity: "warning",
            isAndRule: false,
            violations: [{
                rule: new SimpleValidationRule("Subject", "urgent", finding, "Subject", "warning"),
                affectedSections: [],
                highlightPattern: ""
            }]
        }])!;

        expect(section.querySelector(".violation-card .violation-card-header") !== null).toBe(keepCardHeading);
        expect(section.querySelector(".violation-message")?.textContent).toBe("Warning");
        expect(section.querySelector(".violation-rule")?.textContent).toBe("Subject / urgent");
    });

    it.each([
        ["From / Reply-To", "", "From / Reply-To"],
        ["Subject", "urgent", "Subject / urgent"],
        ["", "urgent", "urgent"]
    ])("formats rule details without dangling separators: %s / %s", (section, pattern, expected) => {
        document.body.innerHTML = `
            <template id="violation-card-template">
                <div>
                    <div class="violation-card-header">
                        <span class="severity-badge"></span>
                        <span class="violation-message"></span>
                    </div>
                    <div class="violation-rule"></div>
                    <div class="violation-parent-message"></div>
                </div>
            </template>`;
        const card = ViolationUI.createViolationCard({
            rule: new SimpleValidationRule(section, pattern, "Warning", section, "warning"),
            affectedSections: [],
            highlightPattern: ""
        });

        expect(card.querySelector(".violation-rule")?.textContent).toBe(expected);
    });
});
