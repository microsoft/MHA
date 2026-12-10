import { Buffer } from "node:buffer";
import { TextDecoder, TextEncoder } from "util";

import fc from "fast-check";

import { DecodeFinding, Decoder } from "./2047";
import { fuzzParameters } from "../../tasks/fuzzParameters";

// Polyfill missing TextEncoder - https://stackoverflow.com/questions/68468203/why-am-i-getting-textencoder-is-not-defined-in-jest
Object.assign(global, { TextDecoder, TextEncoder }); // eslint-disable-line @typescript-eslint/naming-convention

describe("RFC 2047 decoding properties", () => {
    const text = fc.string({
        // Native UTF-8 decoding consumes a leading U+FEFF as a BOM.
        unit: fc.oneof(
            fc.integer({ min: 0, max: 0xd7ff }),
            fc.integer({ min: 0xe000, max: 0xfefe }),
            fc.integer({ min: 0xff00, max: 0x10ffff })
        ).map((codepoint) => String.fromCodePoint(codepoint)),
        minLength: 1,
        maxLength: 5
    });

    function encodeWord(source: string, encoding: string, literalAscii = false): string {
        const bytes = Buffer.from(source, "utf8");
        const payload = encoding.toUpperCase() === "B" ? bytes.toString("base64") :
            Array.from(bytes, (byte) => {
                if (byte === 32) return "_";
                if (literalAscii && /[A-Za-z0-9]/.test(String.fromCharCode(byte))) return String.fromCharCode(byte);
                return `=${byte.toString(16).padStart(2, "0").toUpperCase()}`;
            }).join("");
        return `=?UTF-8?${encoding}?${payload}?=`;
    }

    const word = fc.record({ text, encoding: fc.constantFrom("B", "b", "Q", "q") });

    test.each(["B", "Q"])("fuzz: round-trips UTF-8 %s encoded words", (encoding: string) => {
        fc.assert(fc.property(text, (source) => {
            expect(Decoder.clean2047Encoding(encodeWord(source, encoding))).toBe(source);
        }), fuzzParameters());
    });

    test("fuzz: decodes adjacent mixed encoded words and ignores separating whitespace", () => {
        fc.assert(fc.property(fc.array(word, { minLength: 2, maxLength: 8 }), fc.constantFrom("", " ", "\t", "\r\n ", "\n\t"),
            (words, separator) => {
                const encoded = words.map((entry) => encodeWord(entry.text, entry.encoding)).join(separator);
                expect(Decoder.clean2047Encoding(encoded)).toBe(words.map((entry) => entry.text).join(""));
            }), fuzzParameters());
    });

    test("fuzz: large delimiter-like literal inputs retain every character", () => {
        fc.assert(fc.property(fc.integer({ min: 1, max: 4096 }), fc.constantFrom("=?", "?=", "=", "?"),
            (count, fragment) => {
                const value = `begin ${fragment.repeat(count)} end`;
                expect(Decoder.clean2047Encoding(value)).toBe(value);
            }), fuzzParameters());
    });

    test("fuzz: large folded sequences decode every encoded word", () => {
        const words = fc.integer({ min: 1, max: 256 }).chain((length) => fc.array(word, { minLength: length, maxLength: length }));
        fc.assert(fc.property(words, (entries) => {
            const value = entries.map((entry) => encodeWord(entry.text, entry.encoding)).join("\r\n ");
            expect(Decoder.clean2047Encoding(value)).toBe(entries.map((entry) => entry.text).join(""));
        }), fuzzParameters());
    });

    test("fuzz: decodes Q words mixing literal ASCII and escaped UTF-8 bytes", () => {
        fc.assert(fc.property(text, fc.stringMatching(/^[A-Za-z0-9]$/), (source, ascii) => {
            const value = ascii + source + ascii;
            expect(Decoder.clean2047Encoding(encodeWord(value, "Q", true))).toBe(value);
        }), fuzzParameters());
    });

    test("fuzz: preserves literal delimiter-like text that is not an encoded word", () => {
        const literal = fc.stringMatching(/^[A-Za-z0-9]{0,32}$/);
        fc.assert(fc.property(literal, literal, fc.constantFrom(" ", "\t", " \t ", "\r\n "),
            (left, right, whitespace) => {
                const value = `${left}?=${whitespace}=?${right}`;
                expect(Decoder.clean2047Encoding(value)).toBe(value);
            }), fuzzParameters());
    });

    test("fuzz: preserves words with unsupported transfer encodings", () => {
        fc.assert(fc.property(text, fc.constantFrom("X", "R", "0", "!"), (source, encoding) => {
            const value = encodeWord(source, encoding);
            expect(Decoder.clean2047Encoding(value)).toBe(value);
        }), fuzzParameters());
    });

    test("fuzz: round-trips valid UTF-8 through the legacy fallback", async () => {
        const decoder = window.TextDecoder;
        Object.defineProperty(window, "TextDecoder", { value: undefined, configurable: true });
        try {
            await Decoder.initialize();
            fc.assert(fc.property(text, (source) => {
                expect(Decoder.clean2047Encoding(encodeWord(source, "B"))).toBe(source);
                expect(Decoder.clean2047Encoding(encodeWord(source, "Q"))).toBe(source);
            }), fuzzParameters());
        } finally {
            Object.defineProperty(window, "TextDecoder", { value: decoder, configurable: true });
        }
    });

    test("fuzz: preserves invalid Base64 and unterminated encoded words", () => {
        fc.assert(fc.property(text, (source) => {
            const invalidBase64 = `=?UTF-8?B?${Buffer.from(source, "utf8").toString("base64")}!?=`;
            expect(Decoder.clean2047Encoding(invalidBase64)).toBe(invalidBase64);
            const unterminated = encodeWord(source, "Q").slice(0, -2);
            expect(Decoder.clean2047Encoding(unterminated)).toBe(unterminated);
        }), fuzzParameters());
    });
});

describe("RFC 2231 extensions to RFC 2047 encoded words", () => {
    test("decodes the RFC 2231 section 5 From example", () => {
        expect(Decoder.clean2047Encoding("From: =?US-ASCII*EN?Q?Keith_Moore?= <moore@cs.utk.edu>"))
            .toBe("From: Keith Moore <moore@cs.utk.edu>");
    });

    test.each([
        ["=?US-ASCII*EN?Q?Keith_Moore?=", "Keith Moore"],
        ["=?UTF-8*fr?B?w6k=?=", "é"],
        ["=?UTF-8*fr?Q?caf=C3=A9?=", "café"]
    ])("decodes language-tagged encoded word %s", (source, expected) => {
        expect(Decoder.clean2047Encoding(source)).toBe(expected);
    });

    test.each([
        "=?not-a-charset*en?Q?=C3=A9?=",
        "=?UTF-8*en?Q?=C3?=",
        "=?UTF-8*en?Q?bad=GG?=",
        "=?UTF-8*en?B?!!!!?=",
        "=?bogus*en?q?=C3=A9?=",
        "=?UTF-8*en?b?!!!!?=",
        "=?UTF-8*en*fr?Q?text?="
    ])("preserves invalid encoded word %s", (source) => {
        expect(Decoder.clean2047Encoding(source)).toBe(source);
    });

    test("retains whitespace around failed language-tagged words", () => {
        const source = "=?bogus*en?Q?=C3=A9?=  =?bogus*en?Q?=C3=A9?=";
        expect(Decoder.clean2047Encoding(source)).toBe(source);
    });

    test("preserves language-tagged words when charset conversion fails", () => {
        const decode = jest.spyOn(Decoder, "decodeHexCodepage").mockImplementation(() => {
            throw new RangeError("Charset unavailable");
        });
        try {
            const source = "=?UTF-8*fr?Q?=C3=A9?=";
            expect(Decoder.clean2047Encoding(source)).toBe(source);
        } finally {
            decode.mockRestore();
        }
    });

    test("decodes valid language-tagged words and preserves invalid ones with the legacy decoder", async () => {
        const native = window.TextDecoder;
        Object.defineProperty(window, "TextDecoder", { value: undefined, configurable: true });
        try {
            await Decoder.initialize();
            expect(Decoder.clean2047Encoding("=?UTF-8*fr?Q?caf=C3=A9?=")).toBe("café");
            expect(Decoder.clean2047Encoding("=?UTF-8*fr?B?w6k=?=")).toBe("é");
            expect(Decoder.clean2047Encoding("=?bogus*en?Q?=C3=A9?=")).toBe("=?bogus*en?Q?=C3=A9?=");
            expect(Decoder.clean2047Encoding("=?GB2312*zh?Q?=D6?=")).toBe("=?GB2312*zh?Q?=D6?=");
        } finally {
            Object.defineProperty(window, "TextDecoder", { value: native, configurable: true });
        }
    });
});

describe("2047 Tests", () => {
    test.each([
        [`=?UTF-8?Q?${"a".repeat(63)}?=`, "a".repeat(63)],
        [`=?UTF-8?Q?${"a".repeat(64)}?=`, "a".repeat(64)],
        ["=?UTF-8?Q?literal space\tand_tab?=", "literal space\tand tab"],
        ["=?UTF-8?Q?=C3?= =?UTF-8?Q?=A9?=", "é"],
        ["=?UTF-8?Q?=?= =?UTF-8?Q?41?=", "A"]
    ])("retains compatibility pending strict-recognition approval: %s", (source, expected) => {
        expect(Decoder.clean2047Encoding(source)).toBe(expected);
    });

    test("does not repair split Base64 octets across words", () => {
        const source = "=?UTF-8?B?w?= =?UTF-8?B?6k=?=";
        expect(Decoder.clean2047Encoding(source)).toBe(source);
    });

    test.each(["ISO-2022-JP", "ISO-2022-JP*ja"])("decodes complete Q-word byte streams for %s", (charset) => {
        const source = "=1B$BF|K\\8l=1B(B";

        expect(Decoder.decodeQuoted(charset, source)).toBe("日本語");
        expect(Decoder.clean2047Encoding(`=?${charset}?Q?${source}?=`)).toBe("日本語");
    });

    test.each([
        ["=?UTF-8?B?!!!!?= =?UTF-8?Q?next?=", "=?UTF-8?B?!!!!?= next"],
        ["=?UTF-8?Q?first?=\r\n =?UTF-8?b?!!!!?=", "first\r\n =?UTF-8?b?!!!!?="],
        ["=?UTF-8?b?!!!!?=\t =?UTF-8?B?!!!!?=", "=?UTF-8?b?!!!!?=\t =?UTF-8?B?!!!!?="],
        ["=?bogus?q?=41?=  =?UTF-8?B?bmV4dA==?=", "=?bogus?q?=41?=  next"]
    ])("preserves failed words and their separating whitespace: %s", (source, expected) => {
        expect(Decoder.clean2047Encoding(source)).toBe(expected);
    });

    test("preserves literal Unicode when tolerating malformed Q words", () => {
        expect(Decoder.clean2047Encoding("=?UTF-8?Q?caf\u00e9_=E2=82=AC?=")).toBe("café €");
    });

    test("preserves spaces between literal encoded-word delimiters", () => {
        expect(Decoder.clean2047Encoding("status?= =?pending")).toBe("status?= =?pending");
        expect(Decoder.clean2047Encoding("?= =?UTF-8?Q?done?=")).toBe("?= done");
        expect(Decoder.clean2047Encoding("=?UTF-8?Q?done?= =?pending")).toBe("done =?pending");
    });

    test("preserves unsupported transfer encodings instead of stripping their wrappers", () => {
        expect(Decoder.clean2047Encoding("=?UTF-8?X?=EF=BC=80?=")).toBe("=?UTF-8?X?=EF=BC=80?=");
        expect(Decoder.clean2047Encoding("=?UTF-8?X?raw?= =?UTF-8?Q?done?=")).toBe("=?UTF-8?X?raw?= done");
        expect(Decoder.clean2047Encoding("=?UTF-8?Q?done?= =?UTF-8?X?raw?=")).toBe("done =?UTF-8?X?raw?=");
    });

    test("decodes the supported legacy charsets when TextDecoder is unavailable", async () => {
        const decoder = window.TextDecoder;
        Object.defineProperty(window, "TextDecoder", { value: undefined, configurable: true });
        try {
            await Decoder.initialize();
            expect(Decoder.decodeHexCodepage("UTF-8", [0xc3, 0xa9])).toBe("é");
            expect(Decoder.decodeHexCodepage("US-ASCII", [0x41])).toBe("A");
            expect(Decoder.decodeHexCodepage("ISO-8859-1", [0xe9])).toBe("é");
            expect(Decoder.decodeHexCodepage("ISO-8859-8", [0xf9, 0xec, 0xe5, 0xed])).toBe("שלום");
            expect(Decoder.decodeHexCodepage("WINDOWS-1252", [0x80])).toBe("€");
            expect(Decoder.decodeHexCodepage("GB2312", [0xd6, 0xd0])).toBe("中");
            expect(Decoder.decodeHexCodepage("EUC-KR", [0xb0, 0xa1])).toBe("가");
            expect(Decoder.decodeHexCodepage("unrecognized-charset", [0xc3, 0xa9])).toBe("é");
        } finally {
            Object.defineProperty(window, "TextDecoder", { value: decoder, configurable: true });
        }
    });

    test("does not load legacy codepages when native TextDecoder is available", async () => {
        const loadCodepages = jest.fn(() => {
            throw new Error("Legacy codepages must not be loaded");
        });
        jest.doMock("codepage", loadCodepages);
        try {
            await jest.isolateModulesAsync(async () => {
                const { Decoder: isolatedDecoder } = await import("./2047");
                await isolatedDecoder.initialize();
                expect(isolatedDecoder.decodeHexCodepage("UTF-8", [0xc3, 0xa9])).toBe("é");
                expect(loadCodepages).not.toHaveBeenCalled();
            });
        } finally {
            jest.dontMock("codepage");
        }
    });

    test("propagates legacy codepage loading failures", async () => {
        const decoder = window.TextDecoder;
        const failure = new Error("Legacy decoder download failed");
        Object.defineProperty(window, "TextDecoder", { value: undefined, configurable: true });
        jest.doMock("codepage", () => {
            throw failure;
        });
        try {
            await jest.isolateModulesAsync(async () => {
                const { Decoder: isolatedDecoder } = await import("./2047");
                await expect(isolatedDecoder.initialize()).rejects.toBe(failure);
            });
        } finally {
            jest.dontMock("codepage");
            Object.defineProperty(window, "TextDecoder", { value: decoder, configurable: true });
        }
    });

    test("RFC 2047 Tests", function () {
        // Tests from https://tools.ietf.org/html/rfc2047
        expect(Decoder.clean2047Encoding("=?US-ASCII?Q?Keith_Moore?= <moore@cs.utk.edu>")).toBe("Keith Moore <moore@cs.utk.edu>");
        expect(Decoder.clean2047Encoding("=?US-ASCII?Q?Keith_Moore?= <moore@cs.utk.edu>")).toBe("Keith Moore <moore@cs.utk.edu>");
        expect(Decoder.clean2047Encoding("=?ISO-8859-1?Q?Keld_J=F8rn_Simonsen?= <keld@dkuug.dk>")).toBe("Keld Jørn Simonsen <keld@dkuug.dk>");
        expect(Decoder.clean2047Encoding("=?ISO-8859-1?Q?Andr=E9?= Pirard <PIRARD@vm1.ulg.ac.be>")).toBe("André Pirard <PIRARD@vm1.ulg.ac.be>");
        expect(
            Decoder.clean2047Encoding(
                "=?ISO-8859-1?B?SWYgeW91IGNhbiByZWFkIHRoaXMgeW8=?=\n" +
                "    =?ISO-8859-2?B?dSB1bmRlcnN0YW5kIHRoZSBleGFtcGxlLg==?="))
            .toBe("If you can read this you understand the example.");
        expect(Decoder.clean2047Encoding("=?ISO-8859-1?Q?Olle_J=E4rnefors?= <ojarnef@admin.kth.se>")).toBe("Olle Järnefors <ojarnef@admin.kth.se>");
        expect(Decoder.clean2047Encoding("ietf-822@dimacs.rutgers.edu, ojarnef@admin.kth.se")).toBe("ietf-822@dimacs.rutgers.edu, ojarnef@admin.kth.se");
        expect(Decoder.clean2047Encoding("Time for ISO 10646?")).toBe("Time for ISO 10646?");
        expect(Decoder.clean2047Encoding("Dave Crocker <dcrocker@mordor.stanford.edu>")).toBe("Dave Crocker <dcrocker@mordor.stanford.edu>");
        expect(Decoder.clean2047Encoding("ietf-822@dimacs.rutgers.edu, paf@comsol.se")).toBe("ietf-822@dimacs.rutgers.edu, paf@comsol.se");
        expect(Decoder.clean2047Encoding("=?ISO-8859-1?Q?Patrik_F=E4ltstr=F6m?= <paf@nada.kth.se>")).toBe("Patrik Fältström <paf@nada.kth.se>");
        expect(Decoder.clean2047Encoding("Re: RFC-HDR care and feeding")).toBe("Re: RFC-HDR care and feeding");

        expect(
            Decoder.clean2047Encoding(
                "Nathaniel Borenstein <nsb@thumper.bellcore.com>\n" +
                "    (=?iso-8859-8?b?7eXs+SDv4SDp7Oj08A==?=)"))
            .toBe(
                "Nathaniel Borenstein <nsb@thumper.bellcore.com>\n" +
                "    (םולש ןב ילטפנ)");

        expect(
            Decoder.clean2047Encoding(
                "Greg Vaudreuil <gvaudre@NRI.Reston.VA.US>, Ned Freed\n" +
                "    < ned@innosoft.com>, Keith Moore < moore@cs.utk.edu>"))
            .toBe( "Greg Vaudreuil <gvaudre@NRI.Reston.VA.US>, Ned Freed\n" +
                "    < ned@innosoft.com>, Keith Moore < moore@cs.utk.edu>");

        expect(Decoder.clean2047Encoding("Test of new header generator")).toBe("Test of new header generator");
        expect(Decoder.clean2047Encoding("=?utf-8?Q?=00=41?=test1")).toBe("\0Atest1");
        expect(Decoder.clean2047Encoding("=?utf-8?Q?=0A=41?=test2")).toBe("\nAtest2");
        expect(Decoder.clean2047Encoding("=?utf-8?Q?=00=0A=41?=test3")).toBe("\0\nAtest3");
        expect(Decoder.clean2047Encoding("From: =?utf-8?Q?=00=0A=41?=test4")).toBe("From: \0\nAtest4");
        expect(Decoder.clean2047Encoding("From: =?utf-8?Q?=41?=\r\ntest5")).toBe("From: A\r\ntest5");
        expect(
            Decoder.clean2047Encoding(
                "=?UTF-8?B?8J+PiCAgMjAxOSdzIE5vLjEgUmVjcnVpdCwgVGhlIFdvcmxkJ3Mg?=\n" +
                " =?UTF-8?B?VGFsbGVzdCBUZWVuYWdlciwgVG9wIFBsYXlzIG9mIHRoZSBXZWVrICYgbW9y?=\n" +
                " =?UTF-8?B?ZQ==?="))
            .toBe(
                "🏈  2019's No.1 Recruit, The World's Tallest Teenager, Top Plays of the Week & more");
        expect(
            Decoder.clean2047Encoding(
                "Subject: =?Windows-1251?Q?Fwd:_Scam_Alert_from_a_neighbor_on_NextDoor_-_Don=92t_re?=\n" +
                " =?Windows-1251?Q?ad_out_your_2_factored_authentication_code_to_anyone_on_?=\n" +
                "=?Windows-1251?Q?the_phone?="))
            .toBe("Subject: Fwd: Scam Alert from a neighbor on NextDoor - Don’t read out your 2 factored authentication code to anyone on the phone");
        expect(
            Decoder.clean2047Encoding(
                "Subject: =?gb2312?B?RndkOiDT67DCwu3SqdK119y+rcDto6ywosDvsM2wzdfcvOCjrMu5sdi/y9fc?=" +
                " =?gb2312?B?ssOjrNK7xvDR0L6/yc/K0Lmry762rcrCu+HD2Mrp?="))
            .toBe("Subject: Fwd: 与奥马药业总经理，阿里巴巴总监，斯必克总裁，一起研究上市公司董事会秘书");
        expect(
            Decoder.clean2047Encoding(
                "Subject: =?gb2312?Q?=D3=EB=B0=C2=C2=ED=D2=A9=D2=B5=D7=DC=BE=AD=C0=ED=A3?=" +
                "=?gb2312?Q?=AC=B0=A2=C0=EF=B0=CD=B0=CD=D7=DC=BC=E0=A3=AC=CB=B9=B1=D8?=" +
                "=?gb2312?Q?=BF=CB=D7=DC=B2=C3=A3=AC=D2=BB=C6=F0=D1=D0=BE=BF=C9=CF=CA?=" +
                "=?gb2312?Q?=D0=B9=AB=CB=BE=B6=AD=CA=C2=BB=E1=C3=D8=CA=E9?="))
            .toBe("Subject: 与奥马药业总经理，阿里巴巴总监，斯必克总裁，一起研究上市公司董事会秘书");
        expect(Decoder.clean2047Encoding("To: \"=?utf-8?q?=E3=82=A2=E3=83=A1=E3=83=AA=E3=82=AB    =E3=82=A2=E3=83=A1=E3=83=AA=E3=82=AB?=\" <test@example.com>")).toBe("To: \"アメリカ    アメリカ\" <test@example.com>");
        expect(Decoder.clean2047Encoding("=?utf-8?B?VE9EQVk6IFdlc3QgSGFtIHYuIE5ld2Nhc3RsZSBhdCAzUE0gRVQ=?==?utf-8?B?4pq9?=")).toBe("TODAY: West Ham v. Newcastle at 3PM ET⚽");
    });

    test("Mailsploit Tests", function () {
        // Tests drawn from posts/discussions of Mailsploit
        expect(Decoder.clean2047Encoding(
            "=?utf-8?Q?=42=45=47=49=4E=20=2F=20=20=2F=20=00=20=50=41=53=53=45=44=20=4E=55=4C=4C=20=42=59=54=45=20=2F=20=0D=0A=20=50=41=53=53=45=44=20=43=52=4C=46=20=2F=20=45=4E=44?="))
            .toBe("BEGIN /  / \0 PASSED NULL BYTE / \r\n PASSED CRLF / END");
        expect(Decoder.clean2047Encoding(
            "<=?utf-8?Q?=42=45=47=49=4E=20=2F=20=20=2F=20=00=20=50=41=53=53=45=44=20=4E=55=4C=4C=20=42=59=54=45=20=2F=20=0D=0A=20=50=41=53=53=45=44=20=43=52=4C=46=20=2F=20=45=4E=44?=@example.com>"))
            .toBe("<BEGIN /  / \0 PASSED NULL BYTE / \r\n PASSED CRLF / END@example.com>");
        expect(Decoder.clean2047Encoding(
            "=?utf-8?b?c2VydmljZUBwYXlwYWwuY29tPGlmcmFtZSBvbmxvYWQ9YWxlcnQoZG9jdW1lbnQuY29va2llKSBzcmM9aHR0cHM6Ly93d3cuaHVzaG1haWwuY29tIHN0eWxlPSJkaXNwbGF5Om5vbmUi?==?utf-8?Q?=0A=00?=@mailsploit.com"))
            .toBe("service@paypal.com<iframe onload=alert(document.cookie) src=https://www.hushmail.com style=\"display:none\"\n\0@mailsploit.com");

        // Tests from actual Mailsploit mails
        // macOS  ≤ 10.13.1 / iOS ≤ 11  .2 Mail.app / Open-Xchange < 7.1  0.0 / CloudMagic Newton ≤ 9.8.79-like
        expect(
            Decoder.clean2047Encoding(
                "=?utf-8?b?cG90dXNAd2hpdGVob3VzZS5nb3Y=?==?utf-8?Q?=00?==?utf-8?b?KHBvdHVzQHdoaXRlaG91c2UuZ292KQ==?=@mailsploit.com"))
            .toBe("potus@whitehouse.gov\0(potus@whitehouse.gov)@mailsploit.com");
        // Mozilla-Thunderbird ≤ 52.5.0-like
        expect(
            Decoder.clean2047Encoding(
                "\"=?utf-8?b?cG90dXNAd2hpdGVob3VzZS5nb3Y=?==?utf-8?Q?=0A=00?=\"\r\n <=?utf-8?b?cG90dXNAd2hpdGVob3VzZS5nb3Y=?==?utf-8?Q?=0A=00?=@mailsploit.com>"))
            .toBe("\"potus@whitehouse.gov\n\0\"\r\n <potus@whitehouse.gov\n\0@mailsploit.com>");
        // Variation #1
        expect(
            Decoder.clean2047Encoding(
                "=?utf-8?b?cG90dXNAd2hpdGVob3VzZS5nb3Y=?==?utf-8?Q?=00=0A?=@mailsploit.com"))
            .toBe("potus@whitehouse.gov\0\n@mailsploit.com");
        // Variation #2
        expect(
            Decoder.clean2047Encoding(
                "\"=?utf-8?b?cG90dXNAd2hpdGVob3VzZS5nb3YiIDxwb3R1c0B3aGl0ZWhvdXNlLmdvdj4=?==?utf-8?Q?=00=0A?=\"\r\n <demo@mailsploit.com>"))
            .toBe("\"potus@whitehouse.gov\" <potus@whitehouse.gov>\0\n\"\r\n <demo@mailsploit.com>");
        // Variation #2.1
        expect(
            Decoder.clean2047Encoding(
                "\"=?utf-8?b?cG90dXNAd2hpdGVob3VzZS5nb3YiIDx0ZXN0Pg==?==?utf-8?Q?=00=0A?=\"\r\n <demo@mailsploit.com>"))
            .toBe("\"potus@whitehouse.gov\" <test>\0\n\"\r\n <demo@mailsploit.com>");
        // Variation #2.2
        expect(
            Decoder.clean2047Encoding(
                "\"=?utf-8?b?dGVzdCIgPHBvdHVzQHdoaXRlaG91c2UuZ292Pg==?==?utf-8?Q?=00=0A?=\"\r\n <demo@mailsploit.com>"))
            .toBe("\"test\" <potus@whitehouse.gov>\0\n\"\r\n <demo@mailsploit.com>");
        // Variation #3
        expect(
            Decoder.clean2047Encoding(
                "\"=?utf-8?b?InBvdHVzQHdoaXRlaG91c2UuZ292IiA8cG90dXNAd2hpdGVob3VzZS5nb3Y+?==?utf-8?Q?=0A=00=00=00?=\"\r\n <demo@mailsploit.com>"))
            .toBe("\"\"potus@whitehouse.gov\" <potus@whitehouse.gov>\n\0\0\0\"\r\n <demo@mailsploit.com>");
        // Variation #3.1
        expect(
            Decoder.clean2047Encoding(
                "\"=?utf-8?b?InRlc3QiIDxwb3R1c0B3aGl0ZWhvdXNlLmdvdj4=?==?utf-8?Q?=0A=00=00=00?=\"\r\n <demo@mailsploit.com>"))
            .toBe("\"\"test\" <potus@whitehouse.gov>\n\0\0\0\"\r\n <demo@mailsploit.com>");
        // Variation #3.2
        expect(
            Decoder.clean2047Encoding(
                "\"=?utf-8?b?InBvdHVzQHdoaXRlaG91c2UuZ292IiA8dGVzdD4=?==?utf-8?Q?=0A=00=00=00?=\"\r\n<demo@mailsploit.com>"))
            .toBe("\"\"potus@whitehouse.gov\" <test>\n\0\0\0\"\r\n<demo@mailsploit.com>");
        // Variation #4
        expect(
            Decoder.clean2047Encoding(
                "=?utf-8?b?cG90dXNAd2hpdGVob3VzZS5nb3Y=?==?utf-8?Q?=0A=00?=@mailsploit.com"))
            .toBe("potus@whitehouse.gov\n\0@mailsploit.com");
        // Variation #5
        expect(
            Decoder.clean2047Encoding(
                "\" =?utf - 8 ? b ? cG90dXNAd2hpdGVob3VzZS5nb3Y =?=\" <demo@mailsploit.com>"))
            .toBe("\" =?utf - 8 ? b ? cG90dXNAd2hpdGVob3VzZS5nb3Y =?=\" <demo@mailsploit.com>");
        // Variation #6
        expect(
            Decoder.clean2047Encoding(
                "=?utf-8?b?cG90dXNAd2hpdGVob3VzZS5nb3YocG90dXNAd2hpdGVob3VzZS5nb3Y=?==?utf-8?Q?=00?=@mailsploit.com"))
            .toBe("potus@whitehouse.gov(potus@whitehouse.gov\0@mailsploit.com");
        // Generic test #1
        expect(
            Decoder.clean2047Encoding(
                "\"=?utf-8?Q?=42=45=47=49=4E=20=2F=20=28=7C=29=7C=3C=7C=3E=7C=40=7C=2C=7C=3B=7C=3A=7C=5C=7C=22=7C=2F=7C=5B=7C=5D=7C=3F=7C=2E=7C=3D=20=2F=20=00=20=50=41=53=53=45=44=20=4E=55=4C=4C=20=42=59=54=45=20=2F=20=0D=0A=20=50=41=53=53=45=44=20=43=52=4C=46=20=2F=20?==?utf-8?b?RU5E?=\"\r\n <demo@mailsploit.com>"))
            .toBe("\"BEGIN / (|)|<|>|@|,|;|:|\\|\"|/|[|]|?|.|= / \0 PASSED NULL BYTE / \r\n PASSED CRLF / END\"\r\n <demo@mailsploit.com>");
        // Generic test #2
        expect(
            Decoder.clean2047Encoding(
                "=?utf-8?Q?=42=45=47=49=4E=20=2F=20=28=7C=29=7C=3C=7C=3E=7C=40=7C=2C=7C=3B=7C=3A=7C=5C=7C=22=7C=2F=7C=5B=7C=5D=7C=3F=7C=2E=7C=3D=20=2F=20=00=20=50=41=53=53=45=44=20=4E=55=4C=4C=20=42=59=54=45=20=2F=20=0D=0A=20=50=41=53=53=45=44=20=43=52=4C=46=20=2F=20?==?utf-8?b?RU5E?=@mailsploit.com"))
            .toBe("BEGIN / (|)|<|>|@|,|;|:|\\|\"|/|[|]|?|.|= / \0 PASSED NULL BYTE / \r\n PASSED CRLF / END@mailsploit.com");
    });

    // Should I add test cases from http://greenbytes.de/tech/tc2231/ ?

    test("2047 Hex Tests", function () {
        expect(Decoder.decodeHex("US-ASCII", "=61=62")).toBe("ab");
        expect(Decoder.decodeHex("ISO-8859-1", "Keld J=F8rn Simonsen")).toBe("Keld Jørn Simonsen");
        // "Windows-1252" works in browsers, but for some reason not in Node.js
        // So we use "Windows-1251" instead, since the goal here is to test our code, not TextDecoder
        expect(Decoder.decodeHex("Windows-1251", "Don=92t re")).toBe("Don’t re");
    });

    test("2047 Quoted Tests", function () {
        expect(Decoder.decodeQuoted("US-ASCII", "Keith_Moore")).toBe("Keith Moore");
        expect(Decoder.decodeQuoted("ISO-8859-1", "Keld_J=F8rn_Simonsen")).toBe("Keld Jørn Simonsen");
        expect(Decoder.decodeQuoted("iso-8859-8", "=ED=E5=EC=F9=20=EF=E1=20=E9=EC=E8=F4=F0")).toBe("םולש ןב ילטפנ");
        expect(Decoder.decodeQuoted("utf-8", "=41=0A=42")).toBe("A\nB");
        expect(Decoder.decodeQuoted("utf-8", "=41=00=0A=42")).toBe("A\0\nB");
    });

    test("2047 Base64 Tests", function () {
        expect(Decoder.decodeBase64("US-ASCII", "YWJjZGVmZ2hpamtsbW5vcHFyc3R1dnd4bHl6")).toBe("abcdefghijklmnopqrstuvwxlyz");
        expect(Decoder.decodeBase64("US-ASCII", "IUAjJCVeJiooKV8rLT1bXVx7fXw7JzoiLC4vPD4/")).toBe("!@#$%^&*()_+-=[]\\{}|;':\",./<>?");
        expect(Decoder.decodeBase64("ISO-8859-1", "SWYgeW91IGNhbiByZWFkIHRoaXMgeW8=")).toBe("If you can read this yo");
        expect(Decoder.decodeBase64("ISO-8859-2", "dSB1bmRlcnN0YW5kIHRoZSBleGFtcGxlLg==")).toBe("u understand the example.");
        expect(Decoder.decodeBase64("UTF-8", "RU5E")).toBe("END");
        expect(Decoder.decodeBase64("UTF-8", "RU5E=")).toBe("=?UTF-8?B?RU5E=?="); // this is invalid base64 so it should be rejected
        expect(Decoder.decodeBase64("UTF-8", "RU5E==")).toBe("=?UTF-8?B?RU5E==?="); // this is invalid base64 so it should be rejected
        expect(Decoder.decodeBase64("UTF-8", "RU5E===")).toBe("=?UTF-8?B?RU5E===?="); // this is invalid base64 so it should be rejected
        expect(Decoder.decodeBase64("UTF-8", "RU5E====")).toBe("=?UTF-8?B?RU5E====?="); // this is invalid base64 so it should be rejected
        expect(Decoder.decodeBase64("UTF-8", "RU5E===x")).toBe("=?UTF-8?B?RU5E===x?="); // this is invalid base64 so it should be rejected
        expect(Decoder.decodeBase64("UTF-8", "....")).toBe("=?UTF-8?B?....?="); // this is invalid base64 so it should be rejected

        // This passes. Is this right?
        expect(Decoder.decodeBase64("iso-8859-8", "7eXs+SDv4SDp7Oj08A==")).toBe("םולש ןב ילטפנ");
    });

    test("2047 Junkmail Tests", function () {
        // Tests taken from junkmail
        expect(Decoder.clean2047Encoding(
            "=?UTF-8?Q?=F0=9D=93=A2=F0=9D=93=BB=F0=9D=93=B2=20=E2=84=92=F0=9D=93=AA=F0=9D=93=B7=F0=9D=93=B4=F0=9D=93=AA=F0=9D=93=B7=20?= =?UTF-8?Q?=F0=9D=93=B5=20=F0=9D=93=A3=F0=9D=93=BB=F0=9D=93=B2=F0=9D=93=AC=F0=9D=93=B4=20=E2=84=9B=F0=9D=92=86=F0=9D=93=BF=F0=9D=92=86?= =?UTF-8?Q?=F0=9D=93=B2=F0=9D=93=AA=F0=9D=93=AB=F0=9D=92=86=F0=9D=93=BD=F0=9D=92=86=F0=9D=93=BC=20=F0=9D=93=B2=F0=9D=93=B7=20?= =?UTF-8?Q?=F0=9D=93=BC?= "))
            .toBe("𝓢𝓻𝓲 ℒ𝓪𝓷𝓴𝓪𝓷 𝓵 𝓣𝓻𝓲𝓬𝓴 ℛ𝒆𝓿𝒆𝓲𝓪𝓫𝒆𝓽𝒆𝓼 𝓲𝓷 𝓼 ");
        expect(Decoder.decodeHex("UTF-8", "Test string=F0=9D=93=A2=F0=9D=93=BB=F0=9D=93=B2=20Woohoo!")).toBe("Test string𝓢𝓻𝓲 Woohoo!");
    });

    test("2047 Codepage Tests", function () {
        expect(Decoder.decodeHexCodepage("ISO-8859-8", [0xED, 0xE5, 0xEC, 0xF9, 0x20, 0xEF, 0xE1, 0x20, 0xE9, 0xEC, 0xE8, 0xF4, 0xF0])).toBe("םולש ןב ילטפנ");
        expect(Decoder.decodeHexCodepage("UTF-8", [0xF0, 0x9D, 0x93, 0xA2, 0xF0, 0x9D, 0x93, 0xBB, 0xF0, 0x9D, 0x93, 0xB2, 0x20])).toBe("𝓢𝓻𝓲 ");
    });

    test("2047 Codepage Tests Korean", function () {
        expect(
            Decoder.clean2047Encoding("=?EUC-KR?B?sNTAuLinKGxhemluZXNzKSwgwvzB9ri7seIoaW1w?=" +
                "=?EUC-KR?B?YXRpZW5jZSksILGzuLgoaHVicmlzKQ==?="))
            .toBe("게으름(laziness), 참지말기(impatience), 교만(hubris)");
    });
});
describe("RFC 2047 tolerant recovery findings", () => {
    function findingsFor(value: string): { kinds: string[]; text: string } {
        const findings: DecodeFinding[] = [];
        const text = Decoder.clean2047Encoding(value, "permissive", findings);
        return { kinds: findings.map((finding) => finding.kind), text };
    }

    test("over-long word decodes with a finding", () => {
        const word = "=?utf-8?q?" + "a".repeat(70) + "?=";
        expect(findingsFor(word)).toEqual({ kinds: ["tooLong"], text: "a".repeat(70) });
    });

    test("literal whitespace in a Q word decodes with a finding", () => {
        expect(findingsFor("=?utf-8?q?a b?=")).toEqual({ kinds: ["whitespace"], text: "a b" });
    });

    test("multibyte character split across Q words combines with a finding", () => {
        expect(findingsFor("=?utf-8?q?=C3?= =?utf-8?q?=A9?=")).toEqual({ kinds: ["splitMultibyte"], text: "é" });
    });

    test("Q escape split across words combines with a finding", () => {
        expect(findingsFor("=?utf-8?q?=C?= =?utf-8?q?3=A9?=")).toEqual({ kinds: ["splitEscape"], text: "é" });
    });

    test("missing whitespace boundary decodes with a finding", () => {
        expect(findingsFor("x=?utf-8?q?a?=")).toEqual({ kinds: ["boundary"], text: "xa" });
    });

    test("well-formed words produce no findings", () => {
        expect(findingsFor("=?utf-8?q?a?= =?utf-8?q?b?= plain =?utf-8?q?=C3=A9?=").kinds).toEqual([]);
    });
});
