import type { CP$Module } from "codepage";

import { Block } from "./Block";

export type DecodeFindingKind = "tooLong" | "whitespace" | "splitMultibyte" | "splitEscape" | "boundary";

export interface DecodeFinding {
    kind: DecodeFindingKind;
    word: string;
}

export class Decoder {
    private static legacyCodepages: CP$Module | undefined;

    public static async initialize(): Promise<void> {
        if (!window.TextDecoder && !Decoder.legacyCodepages) {
            Decoder.legacyCodepages = (await import(/* webpackChunkName: "legacy-codepages" */ "codepage")).default;
        }
    }

    // http://tools.ietf.org/html/rfc2047
    // http://tools.ietf.org/html/rfc2231

    private static getBlock(token: string): Block {
        const matches = token.match(/=\?(.*?)\?(.)\?(.*?)\?=/m);
        if (matches && /^[BQ]$/i.test(matches[2] ?? "")) {
            const charset = matches[1] ?? "";
            const type = matches[2]?.toUpperCase();
            const text = matches[3] ?? "";
            const decoded = type === "B" ? Decoder.decodeBase64(charset, text) : Decoder.decodeQuoted(charset, text);
            if (decoded === "=?" + charset + "?" + type + "?" + text + "?=") {
                return <Block>{ text: token };
            }
            return <Block>{ charset, type, text };
        }

        return <Block>{ text: token, };
    }

    private static checkWord(word: string, block: Block, before: string, after: string, findings: DecodeFinding[]): void {
        if (!block.type) return;
        if (word.length > 75) findings.push({ kind: "tooLong", word });
        if (block.type === "Q" && /\s/.test(block.text)) findings.push({ kind: "whitespace", word });
        if ((before && !/\s/.test(before)) || (after && !/\s/.test(after))) findings.push({ kind: "boundary", word });
    }

    private static splitToBlocks(buffer: string, context: "permissive" | "unstructured", findings: DecodeFinding[]): Block[] {
        const unparsedblocks: Block[] = [];
        const source = buffer;
        let offset = 0;
        //split string into blocks
        while (buffer.length) {
            try {
                const matches = buffer.match(/([\S\s]*?)(=\?.*?\?.\?.*?\?=)([\S\s]*)/m);
                if (matches) {
                    if (matches[1]) {
                        unparsedblocks.push(<Block>{ text: matches[1] });
                    }

                    if (matches[2]) {
                        const start = offset + (matches[1]?.length ?? 0);
                        const end = start + matches[2].length;
                        // Section 8: parentheses are text here, not comment delimiters.
                        // Other missing-boundary recovery remains a compatibility policy.
                        const touchesParenthesis = source.charAt(start - 1) === "(" || source.charAt(end) === ")";
                        const block = context === "permissive" || !touchesParenthesis ?
                            Decoder.getBlock(matches[2]) : <Block>{ text: matches[2] };
                        Decoder.checkWord(matches[2], block, source.charAt(start - 1), source.charAt(end), findings);
                        unparsedblocks.push(block);
                        offset = end;
                    }

                    buffer = matches[3] ?? "";
                } else if (buffer) {
                    // Once we're out of matches, we've parsed the whole string.
                    // Append the rest of the buffer to the result.
                    unparsedblocks.push(<Block>{ text: buffer });
                    break;
                }
            }
            catch {
                // Firefox will throw when passed a large non-matching buffer
                // Such a buffer isn't a match anyway, so we just push it as raw text
                unparsedblocks.push(<Block>{ text: buffer });
                buffer = "";
            }
        }

        return unparsedblocks;
    }

    private static fixCharSet(charSet: string): string {
        switch (charSet.toUpperCase()) {
            case "UTF 8": return "UTF-8";
            default: return charSet;
        }
    }

    private static getCodePage(charSet: string): number {
        // https://msdn.microsoft.com/en-us/library/windows/desktop/dd317756(v=vs.85).aspx
        switch (charSet.toUpperCase()) {
            case "UTF-8": return 65001;
            case "ISO-8859-8": return 28598;
            case "ISO-8859-1": return 28591;
            case "US-ASCII": return 20127;
            case "WINDOWS-1252": return 1252;
            case "GB2312": return 936;
            case "EUC-KR": return 51949;
            default: return 65001;
        }
    }

    public static decodeHexCodepage(charSet: string, hexArray: number[], strict = false): string {
        if (charSet.includes("*")) {
            const language = charSet.match(/^([^*]+)\*([a-z]+(?:-[a-z0-9]+)*)?$/i);
            if (!language?.[1]) throw new RangeError("Invalid encoded-word language");
            charSet = language[1];
            strict = true;
        }
        if (strict && /^(?:US-ASCII|ASCII)$/i.test(charSet) && hexArray.some((byte) => byte > 127)) {
            throw new RangeError("Non-ASCII octet");
        }
        if (window.TextDecoder) {
            return (new TextDecoder(Decoder.fixCharSet(charSet), { fatal: strict })).decode(new Uint8Array(hexArray).buffer);
        }
        else if (Decoder.legacyCodepages) {
            if (strict) {
                if (!/^(UTF-8|ISO-8859-[18]|US-ASCII|WINDOWS-1252|GB2312|EUC-KR)$/i.test(charSet)) {
                    throw new RangeError("Unsupported legacy charset");
                }
                if (/^UTF-8$/i.test(charSet)) {
                    // The legacy dependency replaces invalid UTF-8 rather than reporting it.
                    decodeURIComponent(hexArray.map((byte) => "%" + byte.toString(16).padStart(2, "0")).join(""));
                }
            }
            const result = Decoder.legacyCodepages.utils.decode(Decoder.getCodePage(charSet), hexArray);
            if (strict && result.includes("\uFFFD")) throw new RangeError("Invalid charset sequence");
            if (strict) {
                const roundtrip = Decoder.legacyCodepages.utils.encode(Decoder.getCodePage(charSet), result);
                if (typeof roundtrip === "string" || roundtrip.length !== hexArray.length ||
                    hexArray.some((byte, index) => byte !== roundtrip[index])) {
                    throw new RangeError("Lossy legacy charset conversion");
                }
            }
            return result;
        }

        throw new Error("Character decoder is not initialized; await Decoder.initialize() before decoding");
    }

    // Javascript auto converted from C# implementation + improvements.
    private static base64Chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=";
    public static decodeBase64(charSet: string, input: string): string {
        if (!input && !charSet.includes("*")) {
            return input;
        }

        // Only decode if we think this is valid base64
        if (RegExp(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/).test(input) === true) {
            const $v$0 = [];
            let $v$1, $v$2, $v$3, $v$4, $v$5, $v$6, $v$7;
            let $v$8 = 0;
            while ($v$8 < input.length) {
                $v$4 = Decoder.base64Chars.indexOf(input.charAt($v$8++));
                $v$5 = Decoder.base64Chars.indexOf(input.charAt($v$8++));
                $v$6 = Decoder.base64Chars.indexOf(input.charAt($v$8++));
                $v$7 = Decoder.base64Chars.indexOf(input.charAt($v$8++));
                $v$1 = $v$4 << 2 | $v$5 >> 4;
                $v$2 = ($v$5 & 15) << 4 | $v$6 >> 2;
                $v$3 = ($v$6 & 3) << 6 | $v$7;

                if ($v$7 !== 64) {
                    $v$0.push($v$1, $v$2, $v$3);
                } else if ($v$6 !== 64) {
                    $v$0.push($v$1, $v$2);
                } else {
                    $v$0.push($v$1);
                }
            }

            try {
                return Decoder.decodeHexCodepage(charSet, $v$0);
            }
            catch { /**/ }
        }

        // Since we failed to decode, put it all back
        return "=?" + charSet + "?B?" + input + "?=";
    }

    public static decodeHex(charSet: string, buffer: string): string {
        // Preserve literal non-ASCII text in malformed words rather than truncating it to bytes.
        return buffer.split(/([\u0080-\uffff]+)/).map((part) => {
            if (!/=[0-9a-f]{2}/i.test(part)) return part;
            const bytes = Array.from(part.matchAll(/=([0-9a-f]{2})|([\s\S])/gi),
                (match) => match[1] ? parseInt(match[1], 16) : (match[2] ?? "").charCodeAt(0));
            return Decoder.decodeHexCodepage(charSet, bytes);
        }).join("");
    }

    public static decodeQuoted(charSet: string, buffer: string): string {
        if (!buffer && !charSet.includes("*")) {
            return buffer;
        }

        try {
            // 2047 quoted allows _ as a replacement for space. Fix that first.
            const uriBuffer = buffer.replace(/_/g, " ");
            if (charSet.includes("*")) {
                if (!/^(?:[\x20-\x3c\x3e-\x7e]|=[0-9a-f]{2})*$/i.test(uriBuffer)) {
                    throw new RangeError("Invalid encoded-word octets");
                }
                const bytes = Array.from(uriBuffer.matchAll(/=([0-9a-f]{2})|([\s\S])/gi),
                    (match) => match[1] ? parseInt(match[1], 16) : (match[2] ?? "").charCodeAt(0));
                return Decoder.decodeHexCodepage(charSet, bytes);
            }
            return Decoder.decodeHex(charSet, uriBuffer);
        } catch {
            // Since we failed to decode, put it all back
            return "=?" + charSet + "?Q?" + buffer + "?=";
        }
    }

    // Sample encodings from the RFC:
    ////From: =?US-ASCII?Q?Keith_Moore?= <moore@cs.utk.edu>
    ////To: =?ISO-8859-1?Q?Keld_J=F8rn_Simonsen?= <keld@dkuug.dk>
    ////CC: =?ISO-8859-1?Q?Andr=E9?= Pirard <PIRARD@vm1.ulg.ac.be>
    ////Subject: =?ISO-8859-1?B?SWYgeW91IGNhbiByZWFkIHRoaXMgeW8=?=
    ////    =?ISO-8859-2?B?dSB1bmRlcnN0YW5kIHRoZSBleGFtcGxlLg==?=
    ////From: Nathaniel Borenstein <nsb@thumper.bellcore.com>
    ////    (=?iso-8859-8?b?7eXs+SDv4SDp7Oj08A==?=)
    ////From: =?US-ASCII*EN?Q?Keith_Moore?= <moore@cs.utk.edu>

    public static clean2047Encoding(buffer: string, context: "permissive" | "unstructured" = "permissive", findings: DecodeFinding[] = []): string {
        const blocks = Decoder.splitToBlocks(buffer, context, findings);
        // Ignore whitespace only between recognized encoded words, not literal delimiters.
        const unparsedblocks = blocks.filter((block, index) =>
            !(/^\s+$/.test(block.text) && blocks[index - 1]?.type && blocks[index + 1]?.type));

        const collapsedBlocks: Block[] = [];
        let previousBlock: Block;
        unparsedblocks.forEach((unparsedblock: Block, index: number) => {
            collapsedBlocks.push(unparsedblock);
            // Combine a block with the previous block if the charset matches
            if (index >= 1 &&
                unparsedblock.type === "Q" &&
                unparsedblock.type === previousBlock.type &&
                unparsedblock.charset === previousBlock.charset) {
                const combined = previousBlock.text + unparsedblock.text;
                const separate = Decoder.decodeQuoted(previousBlock.charset, previousBlock.text) +
                    Decoder.decodeQuoted(unparsedblock.charset, unparsedblock.text);
                if (separate !== Decoder.decodeQuoted(unparsedblock.charset, combined)) {
                    findings.push({
                        kind: /=[0-9a-f]?$/i.test(previousBlock.text) ? "splitEscape" : "splitMultibyte",
                        word: "=?" + unparsedblock.charset + "?Q?" + combined + "?="
                    });
                }
                unparsedblock.text = combined;
                // Clear the previous block so we don't process it later
                collapsedBlocks[index - 1] = <Block>{};
            }

            previousBlock = unparsedblock;
        });

        const result: string[] = [];
        collapsedBlocks.forEach(function (block: Block): void {
            if (block.type === "B") {
                result.push(Decoder.decodeBase64(block.charset, block.text));
            }
            else if (block.type === "Q") {
                result.push(Decoder.decodeQuoted(block.charset, block.text));
            }
            else {
                result.push(block.text);
            }
        });

        return result.join("");
    }
}
