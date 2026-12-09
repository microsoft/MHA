import { ViolationUI } from "./ViolationUI";
import { SimpleValidationRule } from "../rules/types/SimpleValidationRule";

describe("ViolationUI", () => {
    afterEach(() => {
        document.body.replaceChildren();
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
