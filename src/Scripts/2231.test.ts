import { TextDecoder } from "util";

import { Decoder } from "./2047";
import { HeaderModel } from "./HeaderModel";

Object.defineProperty(window, "TextDecoder", { value: TextDecoder, configurable: true });

function extract(value: string, header = "Content-Disposition"): string | undefined {
    return HeaderModel.getHeaderList(`${header}: ${value}`)[0]?.value;
}

describe("RFC 2231 display decoding", () => {
    test("decodes the RFC 2231 section 3 URL continuation example", () => {
        const continued = "message/external-body; access-type=URL;\r\n" +
            " URL*0=\"ftp://\";\r\n" +
            " URL*1=\"cs.utk.edu/pub/moore/bulk-mailer/bulk-mailer.tar\"";
        const complete = "message/external-body; access-type=URL;\r\n" +
            " URL=\"ftp://cs.utk.edu/pub/moore/bulk-mailer/bulk-mailer.tar\"";
        const expected = "message/external-body; access-type=URL;" +
            " URL=\"ftp://cs.utk.edu/pub/moore/bulk-mailer/bulk-mailer.tar\"";

        expect(extract(continued, "Content-Type")).toBe(expected);
        expect(extract(complete, "Content-Type")).toBe(expected);
    });

    test("decodes the RFC 2231 section 4 charset and language example", () => {
        const source = "application/x-stuff;\r\n" +
            " title*=us-ascii'en-us'This%20is%20%2A%2A%2Afun%2A%2A%2A";

        expect(extract(source, "Content-Type")).toBe("application/x-stuff; title=\"This is ***fun***\"");
    });

    test("decodes the RFC 2231 section 4.1 mixed continuation example with erratum 590", () => {
        // Verified erratum 590 supplies the missing semicolon separators in the published example.
        const source = "application/x-stuff;\r\n" +
            " title*0*=us-ascii'en'This%20is%20even%20more%20;\r\n" +
            " title*1*=%2A%2A%2Afun%2A%2A%2A%20;\r\n" +
            " title*2=\"isn't it!\"";

        expect(extract(source, "Content-Type")).toBe("application/x-stuff; title=\"This is even more ***fun*** isn't it!\"");
    });

    test.each([
        ["attachment; filename*=UTF-8'en'caf%C3%A9.txt", "attachment; filename=\"café.txt\""],
        ["attachment; filename*=ISO-8859-1''caf%E9.txt", "attachment; filename=\"café.txt\""],
        ["attachment; filename*1*=%82%AC.txt; FILENAME*0*=UTF-8''%E2", "attachment; filename=\"€.txt\""],
        ["attachment; filename*2=\"isn't it!\"; filename*0*=us-ascii'en'This%20; filename*1*=is%20", "attachment; filename=\"This is isn't it!\""],
        ["attachment; filename*0=\"a;\\\\b\"; filename*1=\"\\\".txt\"; size=4", "attachment; filename=\"a;\\\\b\\\".txt\"; size=4"],
        ["attachment; filename*=UTF-8''a+b_%25%3B%22%5C", "attachment; filename=\"a+b_%;\\\"\\\\\""],
        ["attachment; filename*=''plain", "attachment; filename=\"plain\""]
    ])("decodes extended and continued parameter %s", (source, expected) => {
        expect(extract(source)).toBe(expected);
    });

    test.each([
        "attachment; filename*=UTF-8''bad%GG",
        "attachment; filename*=UTF-8''bad%",
        "attachment; filename*=UTF-8''%C3",
        "attachment; filename*=not-a-charset''%C3%A9",
        "attachment; filename*=''caf%E9",
        "attachment; filename*=UTF-8'no-second-delimiter",
        "attachment; filename*0*=UTF-8''a; filename*2=b",
        "attachment; filename*1=a",
        "attachment; filename*00=a; filename*1=b",
        "attachment; filename*0=a; filename*0=b",
        "attachment; filename=x; filename*=UTF-8''y",
        "attachment; filename*=UTF-8''x; filename*0=y",
        "attachment; filename*0=a; filename*1*=%C3%A9",
        "attachment; filename*0*=UTF-8''%C; filename*1*=3%A9",
        "attachment; filename*=UTF-8''%00bad",
        "attachment; filename*=UTF-8''%0D%0Abad",
        "attachment; filename*0=\"unterminated; filename*1=x",
        "attachment; filename*=UTF-8''abc (comment)",
        "attachment; filename*999999999999999999999=x",
        "attachment; filename*=UTF-8''=?UTF-8?Q?text?="
    ])("preserves malformed or ambiguous parameters %s", (source) => {
        expect(extract(source)).toBe(source);
    });

    test("limits work and retains oversized values", () => {
        const long = `attachment; filename*=UTF-8''${"a".repeat(65536)}`;
        expect(extract(long)).toBe(long);
        const many = `attachment; filename*=UTF-8''name${"; x=a".repeat(256)}`;
        expect(extract(many)).toBe(many);
    });

    test("decodes only MIME parameters in top-level MIME fields", async () => {
        const mime = "application/example; title*=UTF-8''caf%C3%A9; literal=\"=?UTF-8?Q?text?=\"";
        const expected = "application/example; title=\"café\"; literal=\"=?UTF-8?Q?text?=\"";
        expect(extract(mime, "cOnTeNt-TyPe")).toBe(expected);
        expect(extract("UTF-8''caf%C3%A9")).toBe("UTF-8''caf%C3%A9");
        expect(extract("filename*=UTF-8''caf%C3%A9", "X-Test")).toBe("filename*=UTF-8''caf%C3%A9");
        const raw = `Content-Type: ${mime}\r\n\r\nContent-Disposition: attachment; filename*=UTF-8''body`;
        const model = await HeaderModel.create(raw);
        expect(model.originalHeaders).toBe(raw.replace(/\r\n/g, "\n"));
        expect(HeaderModel.getHeaderList(raw)).toHaveLength(1);
        expect(model.toString()).toContain(expected);
    });

    test("preserves decoding failures from the charset dependency", () => {
        const decode = jest.spyOn(Decoder, "decodeHexCodepage").mockImplementation(() => {
            throw new RangeError("Charset unavailable");
        });
        try {
            const source = "attachment; filename*=UTF-8''%C3%A9";
            expect(extract(source)).toBe(source);
        } finally {
            decode.mockRestore();
        }
    });

    test("preserves unsupported charsets and invalid UTF-8 with the legacy decoder", async () => {
        const native = window.TextDecoder;
        Object.defineProperty(window, "TextDecoder", { value: undefined, configurable: true });
        try {
            await Decoder.initialize();
            expect(extract("attachment; filename*=UTF-8''%C3%A9")).toBe("attachment; filename=\"é\"");
            for (const source of ["attachment; filename*=bogus''%C3%A9", "attachment; filename*=UTF-8''%C3"]) {
                expect(extract(source)).toBe(source);
            }
        } finally {
            Object.defineProperty(window, "TextDecoder", { value: native, configurable: true });
        }
    });
});
