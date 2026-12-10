import { DecodeFinding, DecodeFindingKind } from "../2047";
import { RuleViolation, ViolationGroup } from "./types/AnalysisTypes";
import { HeaderSection, IValidationRule } from "./types/interfaces";

export interface FieldFinding extends DecodeFinding {
    field: string;
}

const messages: Record<DecodeFindingKind, string> = {
    tooLong: "Encoded word exceeds the 75-character limit",
    whitespace: "Literal whitespace in encoded word",
    splitMultibyte: "Multibyte character split across encoded words",
    splitEscape: "Q escape split across encoded words",
    boundary: "Encoded word not separated by whitespace"
};

export function buildDecodeFindingGroups(findings: FieldFinding[], rows: HeaderSection[]): ViolationGroup[] {
    const groups: ViolationGroup[] = [];
    (Object.keys(messages) as DecodeFindingKind[]).forEach((kind) => {
        const matching = findings.filter((finding) => finding.kind === kind);
        if (matching.length === 0) return;

        const displayName = messages[kind];
        const rule: IValidationRule = {
            checkSection: "",
            errorMessage: displayName,
            errorReportingSection: [],
            ruleNumber: 0,
            primaryRule: true,
            severity: "info",
            errorPattern: ""
        };
        const fields = new Set(matching.map((finding) => finding.field.toUpperCase()));
        const violation: RuleViolation = {
            rule,
            affectedSections: rows.filter((row) => fields.has(row.header.toUpperCase())),
            highlightPattern: ""
        };
        groups.push({
            groupId: `group-${displayName.replace(/\s+/g, "-").toLowerCase()}`,
            displayName,
            severity: "info",
            isAndRule: false,
            violations: [violation]
        });
    });

    return groups;
}
