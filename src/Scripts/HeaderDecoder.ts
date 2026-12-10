import { DecodeFinding, Decoder } from "./2047";

interface HeaderToken {
    text: string;
    kind: "text" | "literal" | "comment" | "special";
}

export class HeaderDecoder {
    public static decode(name: string, value: string, findings: DecodeFinding[] = []): string {
        if (/^received$/i.test(name)) return value;
        const address = /^(?:resent-)?(?:from|sender|reply-to|to|cc|bcc)$/i.test(name);
        const keywords = /^keywords$/i.test(name);
        const structured = address || keywords ||
            /^(?:(?:resent-)?(?:date|message-id)|in-reply-to|references|return-path|content-id|mime-version|content-transfer-encoding)$/i.test(name);
        if (!structured) return Decoder.clean2047Encoding(value, "unstructured", findings);

        const tokens = HeaderDecoder.tokenize(value);
        if (!tokens) return value;
        const phrases = HeaderDecoder.findPhrases(tokens, address);
        if (!phrases) return value;
        if (keywords) {
            tokens.forEach((token, index) => {
                if (token.kind === "text") phrases.add(index);
            });
        }
        return tokens.map((token, index) => {
            if (token.kind === "comment") return HeaderDecoder.decodeComment(token.text, findings);
            return phrases.has(index) ? Decoder.clean2047Encoding(token.text, "permissive", findings) : token.text;
        }).join("");
    }

    private static delimitedEnd(value: string, start: number, close: string): number {
        let depth = 1;
        for (let index = start + 1; index < value.length; index++) {
            const char = value.charAt(index);
            if (char === "\\") index++;
            else if (char === close && --depth === 0) return index + 1;
            else if (close === ")" && char === "(") depth++;
        }
        return -1;
    }

    private static tokenize(value: string): HeaderToken[] | undefined {
        const tokens: HeaderToken[] = [];
        let index = 0;
        while (index < value.length) {
            const start = index;
            const char = value.charAt(index);
            if (char === "(" || char === "\"" || char === "[") {
                const close = char === "(" ? ")" : char === "[" ? "]" : "\"";
                index = HeaderDecoder.delimitedEnd(value, start, close);
                if (index < 0) return undefined;
                tokens.push({ text: value.slice(start, index), kind: char === "(" ? "comment" : "literal" });
            } else if (/[<>,:;)]/.test(char)) {
                tokens.push({ text: char, kind: "special" });
                index++;
            } else if (char === "\\") {
                tokens.push({ text: value.slice(index, index + 2), kind: "literal" });
                index += 2;
            } else {
                index = HeaderDecoder.textEnd(value, index);
                tokens.push({ text: value.slice(start, index), kind: "text" });
            }
        }
        return tokens;
    }

    private static textEnd(value: string, start: number): number {
        let index = start;
        while (index < value.length && !/[()<>[":,;\\]/.test(value.charAt(index))) {
            // Encoded punctuation is display data, never address-list syntax.
            const word = value.startsWith("=?", index) ?
                value.slice(index).match(/^=\?[^?]*\?.\?[^?]*\?=/)?.[0] : undefined;
            index += word?.length ?? 1;
        }
        return index;
    }

    private static findPhrases(tokens: HeaderToken[], address: boolean): Set<number> | undefined {
        const phrases = new Set<number>();
        let start = 0;
        let angle = false;
        for (const [index, token] of tokens.entries()) {
            if (token.kind !== "special") continue;
            if (token.text === ")") return undefined;
            if (token.text === "<") {
                if (angle) return undefined;
                if (address) HeaderDecoder.markPhrase(tokens, start, index, phrases);
                angle = true;
            } else if (token.text === ">") {
                if (!angle) return undefined;
                angle = false;
                start = index + 1;
            } else if (!angle) {
                if (address && token.text === ":") HeaderDecoder.markPhrase(tokens, start, index, phrases);
                start = index + 1;
            }
        }
        return angle ? undefined : phrases;
    }

    private static markPhrase(tokens: HeaderToken[], start: number, end: number, phrases: Set<number>): void {
        const region = tokens.slice(start, end);
        // An ambiguous bare addr-spec before '<' or ':' is not a display name.
        if (region.some((token) => token.kind === "text" &&
            token.text.replace(/=\?[^?]*\?.\?[^?]*\?=/g, "").includes("@"))) return;
        for (let index = start; index < end; index++) {
            if (tokens[index]?.kind === "text") phrases.add(index);
        }
    }

    private static decodeComment(value: string, findings: DecodeFinding[]): string {
        const parts = ["("];
        let start = 1;
        for (let index = 1; index < value.length - 1; index++) {
            const char = value.charAt(index);
            if (char === "\\") index++;
            else if (char === "(" || char === ")") {
                parts.push(Decoder.clean2047Encoding(value.slice(start, index), "permissive", findings), char);
                start = index + 1;
            }
        }
        parts.push(Decoder.clean2047Encoding(value.slice(start, -1), "permissive", findings), ")");
        return parts.join("");
    }
}
