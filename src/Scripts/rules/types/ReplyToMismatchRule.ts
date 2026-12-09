import { HeaderSection, IComplexValidationRule } from "./interfaces";

function mailboxSet(value: string): Set<string> | null {
    if (!value.trim() || value.length > 8192 || /,\s*$/.test(value)) return null;

    const atom = "[a-z0-9!#$%&'*+/=?^_`{|}~-]+";
    const label = "[a-z0-9](?:[a-z0-9-]*[a-z0-9])?";
    const address = `${atom}(?:\\.${atom})*@${label}(?:\\.${label})*`;
    const display = String.raw`(?:"(?:[^"\\\r\n]|\\[ -~])*"|[^<>@,;:()[\]"\\\x00-\x1f]+)`;
    const mailbox = new RegExp(`\\s*(?:${display}\\s*)?<(${address})>\\s*(?:,|$)|\\s*(${address})\\s*(?:,|$)`, "iy");
    const addresses = new Set<string>();
    let position = 0;
    let count = 0;

    // Consume the entire list; partial extraction could turn malformed input into an advisory.
    while (position < value.length) {
        const match = mailbox.exec(value);
        const parsedAddress = match?.[1] ?? match?.[2];
        if (!parsedAddress || ++count > 50) return null;
        addresses.add(parsedAddress.toLowerCase());
        position = mailbox.lastIndex;
        if (!value.slice(position).trim()) break;
    }

    return addresses;
}

export class ReplyToMismatchRule implements IComplexValidationRule {
    public checkSection = "From / Reply-To";
    public errorMessage = "From and Reply-To mailboxes differ. Replies may go to different recipients. This can be legitimate and is not proof of phishing; verify the reply destination before responding.";
    public errorReportingSection = ["From", "Reply-To"];
    public ruleNumber = 0;
    public primaryRule = true;
    public severity = "warning" as const;
    public errorPattern = "";

    public violatesComplexRule(setOfSections: HeaderSection[][]): boolean {
        const sections = setOfSections.flat();
        const from = sections.filter(section => section.header?.toLowerCase() === "from");
        const replyTo = sections.filter(section => section.header?.toLowerCase() === "reply-to");
        if (from.length !== 1 || replyTo.length !== 1) return false;

        const senders = mailboxSet(from[0]!.value);
        const replies = mailboxSet(replyTo[0]!.value);
        if (!senders || !replies) return false;

        return senders.size !== replies.size || [...senders].some(sender => !replies.has(sender));
    }
}
