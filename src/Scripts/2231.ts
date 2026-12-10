import { Decoder } from "./2047";

interface Parameter {
    name: string;
    section: string | undefined;
    encoded: boolean;
    extended: boolean;
    value: string;
    position: number;
}

export class MimeDecoder {
    private static readonly attribute = "[!#$&+.^_`|~{}0-9A-Za-z-]";

    private static split(value: string): string[] | undefined {
        const parts: string[] = [];
        let start = 0;
        let quoted = false;
        let escaped = false;
        for (let index = 0; index < value.length; index++) {
            const char = value[index];
            if (escaped) escaped = false;
            else if (quoted && char === "\\") escaped = true;
            else if (char === "\"") quoted = !quoted;
            else if (!quoted && char === ";") {
                parts.push(value.slice(start, index));
                start = index + 1;
            }
        }
        if (quoted || escaped) return undefined;
        parts.push(value.slice(start));
        return parts;
    }

    private static parse(part: string, position: number): Parameter | undefined {
        const match = part.match(new RegExp("^\\s*(" + MimeDecoder.attribute + "+)(?:\\*([0-9]+))?(\\*)?\\s*=\\s*(.*?)\\s*$"));
        if (!match?.[1] || match[4] === undefined) return undefined;
        const raw = match[4];
        let value: string;
        if (/^"(?:[\x20-\x21\x23-\x5b\x5d-\x7e]|\\[\x20-\x7e])*"$/.test(raw)) {
            value = raw.slice(1, -1).replace(/\\([\s\S])/g, "$1");
        } else if (/^[!#$%&'*+.^_`|~{}0-9A-Za-z-]+$/.test(raw)) {
            value = raw;
        } else {
            return undefined;
        }
        return {
            name: match[1],
            section: match[2],
            encoded: !!match[3],
            extended: match[2] !== undefined || !!match[3],
            value,
            position
        };
    }

    private static bytes(value: string, encoded: boolean): number[] | undefined {
        if (encoded && !new RegExp("^(?:" + MimeDecoder.attribute + "|%[0-9a-fA-F]{2})*$").test(value)) {
            return undefined;
        }
        return Array.from(value.matchAll(encoded ? /%([0-9a-f]{2})|([\s\S])/gi : /([\s\S])/g),
            (match) => encoded && match[1] ? parseInt(match[1], 16) : (match[encoded ? 2 : 1] ?? "").charCodeAt(0));
    }

    private static decode(parameters: Parameter[]): string | undefined {
        if (parameters.some((parameter) => !parameter.extended)) return undefined;
        const single = parameters.some((parameter) => parameter.section === undefined);
        if (single && parameters.length !== 1) return undefined;
        const ordered = [...parameters].sort((a, b) => Number(a.section) - Number(b.section));
        if (!single && ordered.some((parameter, index) => parameter.section !== String(index))) return undefined;
        const first = ordered[0];
        if (!first) return undefined;
        let charset = "";
        let initialValue = first.value;
        if (first.encoded) {
            const initial = initialValue.match(/^([^']*)'([a-z]*(?:-[a-z0-9]+)*)'(.*)$/i);
            if (!initial) return undefined;
            charset = initial[1] ?? "";
            initialValue = initial[3] ?? "";
            if (charset && !new RegExp("^" + MimeDecoder.attribute + "+$").test(charset)) return undefined;
        } else if (ordered.some((parameter) => parameter.encoded)) {
            return undefined;
        }
        const bytes: number[] = [];
        for (const [index, parameter] of ordered.entries()) {
            const octets = MimeDecoder.bytes(index === 0 ? initialValue : parameter.value, parameter.encoded);
            if (!octets) return undefined;
            for (const byte of octets) bytes.push(byte);
        }
        // An omitted charset is usable only for invariant ASCII, never an inferred 8-bit charset.
        if (!charset && bytes.some((byte) => byte > 127)) return undefined;
        try {
            const decoded = charset ? Decoder.decodeHexCodepage(charset, bytes, true) :
                bytes.map((byte) => String.fromCharCode(byte)).join("");
            if (Array.from(decoded).some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)) return undefined;
            return decoded;
        } catch {
            return undefined;
        }
    }

    public static decodeParameters(value: string): string {
        if (value.length > 65536) return value;
        const parts = MimeDecoder.split(value);
        if (!parts || parts.length > 257) return value;
        const parameters: Parameter[] = [];
        for (let position = 1; position < parts.length; position++) {
            const parameter = MimeDecoder.parse(parts[position] ?? "", position);
            if (!parameter) return value;
            parameters.push(parameter);
        }
        const groups = new Map<string, Parameter[]>();
        for (const parameter of parameters) {
            const key = parameter.name.toLowerCase();
            const group = groups.get(key) ?? [];
            group.push(parameter);
            groups.set(key, group);
        }
        const removed = new Set<number>();
        for (const group of groups.values()) {
            const decoded = MimeDecoder.decode(group);
            const first = group[0];
            if (decoded === undefined || !first) continue;
            const whitespace = parts[first.position]?.match(/^\s*/)?.[0] ?? "";
            parts[first.position] = whitespace + first.name + "=\"" + decoded.replace(/["\\]/g, "\\$&") + "\"";
            for (const parameter of group.slice(1)) removed.add(parameter.position);
        }
        return parts.flatMap((part, index) => removed.has(index) ? [] : [part]).join(";");
    }
}
