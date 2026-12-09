import { TextDecoder, TextEncoder } from "util";

import fc from "fast-check";

import { Decoder } from "./2047";
import { HeaderModel } from "./HeaderModel";
import { fuzzParameters } from "../../tasks/fuzzParameters";

// Polyfill missing TextEncoder - https://stackoverflow.com/questions/68468203/why-am-i-getting-textencoder-is-not-defined-in-jest
// TODO: Move this to a global setup file
Object.assign(global, { TextDecoder, TextEncoder }); // eslint-disable-line @typescript-eslint/naming-convention

describe("Header extraction properties", () => {
    const newline = fc.constantFrom("\r\n", "\n", "\r");
    const literal = fc.string({
        unit: fc.constantFrom(..." abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789:;@<>._-\t"),
        maxLength: 96
    });
    const header = fc.record({
        header: fc.stringMatching(/^[\x21-\x39\x3b-\x7e]{1,21}$/).filter((name) => !/^\d{1,2}$/.test(name)),
        value: literal
    });

    test("fuzz: preserves literal headers, order, and duplicates without parsing the body", () => {
        fc.assert(fc.property(header, fc.array(header, { maxLength: 10 }), newline, fc.boolean(),
            (first, rest, eol, insertNuls) => {
                const expected = [first, ...rest, first];
                const lines = expected.map((entry) => {
                    const value = insertNuls ? entry.value.split("").join("\0") : entry.value;
                    return `${entry.header}: ${value}`;
                });
                const message = `${lines.join(eol)}${eol}${eol}X-Body-Only: not a header${eol}Subject: body`;
                expect(HeaderModel.getHeaderList(message)).toEqual(expected);
            }), fuzzParameters());
    });

    test("fuzz: unfolds whitespace-prefixed continuation lines", () => {
        const word = fc.string({
            unit: fc.constantFrom(..."abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789._-"),
            minLength: 1,
            maxLength: 32
        });
        fc.assert(fc.property(fc.array(word, { minLength: 2, maxLength: 8 }), newline, fc.constantFrom(" ", "\t", " \t  "),
            (parts, eol, indent) => {
                const message = `Subject: ${parts.join(eol + indent)}${eol}X-End: done`;
                expect(HeaderModel.getHeaderList(message)).toEqual([
                    { header: "Subject", value: parts.join(" ") },
                    { header: "X-End", value: "done" }
                ]);
            }), fuzzParameters());
    });
});

describe("GetHeaderList Tests", () => {
    test("retains every folded DKIM signature in order through the model", async () => {
        const headers = [
            "DKIM-Signature: v=1; a=rsa-sha256; d=sender.example;",
            "\ts=primary; b=firstSignature",
            "Authentication-Results: receiver.example; dkim=pass header.d=sender.example",
            "dkim-signature: v=1; a=rsa-sha256; d=relay.example;",
            "\ts=secondary; b=secondSignature",
            "DKIM-Signature: v=1; a=rsa-sha256; d=sender.example;",
            "\ts=primary; b=firstSignature"
        ].join("\r\n");
        const model = await HeaderModel.create(headers);
        const signatures = model.otherHeaders.rows.filter(row => row.header.toLowerCase() === "dkim-signature");

        expect(signatures.map(row => row.value)).toEqual([
            "v=1; a=rsa-sha256; d=sender.example; s=primary; b=firstSignature",
            "v=1; a=rsa-sha256; d=relay.example; s=secondary; b=secondSignature",
            "v=1; a=rsa-sha256; d=sender.example; s=primary; b=firstSignature"
        ]);
        expect(new Set(signatures.map(row => row.id)).size).toBe(signatures.length);
        expect(model.originalHeaders).toBe(headers.replace(/\r\n/g, "\n"));
    });

    test("preserves punctuation-bearing header names and their duplicates", () => {
        expect(HeaderModel.getHeaderList(
            "Subject: original\r\n" +
            "X-Trace+Id: first\r\n" +
            "X-Trace+Id: second\r\n\r\n" +
            "Subject: body"
        )).toEqual([
            { header: "Subject", value: "original" },
            { header: "X-Trace+Id", value: "first" },
            { header: "X-Trace+Id", value: "second" }
        ]);
    });

    test("keeps an unindented folded time in the previous header", () => {
        expect(HeaderModel.getHeaderList(
            "Received: from sender.example;\r\n" +
            "16:20:05 -0400\r\n" +
            "Subject: sample"
        )).toEqual([
            { header: "Received", value: "from sender.example; 16:20:05 -0400" },
            { header: "Subject", value: "sample" }
        ]);
    });

    test("waits for decoder initialization before parsing headers", async () => {
        let release: (() => void) | undefined;
        const ready = new Promise<void>((resolve) => {
            release = resolve;
        });
        const initialize = jest.spyOn(Decoder, "initialize").mockReturnValue(ready);
        const parse = jest.spyOn(HeaderModel.prototype, "parseHeaders");
        try {
            const pending = HeaderModel.create("Subject: =?UTF-8?B?w6k=?=");
            expect(parse).not.toHaveBeenCalled();
            if (!release) throw new Error("Decoder initialization gate was not created");
            release();
            const model = await pending;
            expect(model.toString()).toContain("é");
        } finally {
            initialize.mockRestore();
            parse.mockRestore();
        }
    });

    test("propagates decoder initialization failure without parsing headers", async () => {
        const failure = new Error("Legacy decoder download failed");
        const initialize = jest.spyOn(Decoder, "initialize").mockRejectedValue(failure);
        const parse = jest.spyOn(HeaderModel.prototype, "parseHeaders");
        try {
            await expect(HeaderModel.create("Subject: example")).rejects.toBe(failure);
            expect(parse).not.toHaveBeenCalled();
        } finally {
            initialize.mockRestore();
            parse.mockRestore();
        }
    });

    test("h1", () => {
        const headerList = HeaderModel.getHeaderList(
            "Subject: =?UTF-8?B?8J+PiCAgMjAxOSdzIE5vLjEgUmVjcnVpdCwgVGhlIFdvcmxkJ3Mg?=\n" +
            " =?UTF 8?B?VGFsbGVzdCBUZWVuYWdlciwgVG9wIFBsYXlzIG9mIHRoZSBXZWVrICYgbW9y?=\n" +
            " =?UTF-8?B?ZQ==?=\n" +
            "Date: Fri, 26 Jan 2018 15:54:11 - 0600\n");
        expect(headerList).toEqual([
            {
                "header": "Subject",
                "value": "🏈  2019's No.1 Recruit, The World's Tallest Teenager, Top Plays of the Week & more"
            },
            {
                "header": "Date",
                "value": "Fri, 26 Jan 2018 15:54:11 - 0600"
            }
        ]);
    });

    test("h2", () => {
        const headerList = HeaderModel.getHeaderList(
            "X-Microsoft-Antispam-Mailbox-Delivery:\n" +
            "\tabwl:0;wl:0;pcwl:0;kl:0;iwl:0;ijl:0;dwl:0;dkl:0;rwl:0;ex:0;auth:1;dest:I;ENG:(400001000128)(400125000095)(5062000261)(5061607266)(5061608174)(4900095)(4920089)(6250004)(4950112)(4990090)(400001001318)(400125100095)(61617190)(400001002128)(400125200095);");
        expect(headerList).toEqual([
            {
                "header": "X-Microsoft-Antispam-Mailbox-Delivery",
                "value": "abwl:0;wl:0;pcwl:0;kl:0;iwl:0;ijl:0;dwl:0;dkl:0;rwl:0;ex:0;auth:1;dest:I;ENG:(400001000128)(400125000095)(5062000261)(5061607266)(5061608174)(4900095)(4920089)(6250004)(4950112)(4990090)(400001001318)(400125100095)(61617190)(400001002128)(400125200095);"
            }
        ]);
    });

    test("h3", () => {
        const headerList = HeaderModel.getHeaderList(
            "Content-Type: multipart/alternative;\n" +
            "\tboundary=\"ErclWH56b6W5=_?:\"");
        expect(headerList).toEqual([
            {
                "header": "Content-Type",
                "value": "multipart/alternative; boundary=\"ErclWH56b6W5=_?:\""
            }
        ]);
    });
});
