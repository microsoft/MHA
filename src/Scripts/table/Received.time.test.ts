import "../jestMatchers/datesEqual";
import { expect } from "@jest/globals";
import fc from "fast-check";

import { Received } from "./Received";
import { fuzzParameters } from "../../../tasks/fuzzParameters";

describe("Received timestamp properties", () => {
    test("fuzz: preserves generated source and destination hostnames", () => {
        fc.assert(fc.property(fc.domain(), fc.domain(), (source, destination) => {
            const row = new Received().parseHeader(
                `from ${source} by ${destination}; Sat, 01 Jan 2000 12:00:00 +0000`
            );
            expect(row.from.value).toBe(source);
            expect(row.by.value).toBe(destination);
        }), fuzzParameters());
    });

    test("fuzz: honors RFC named timezone offsets", () => {
        const zone = fc.constantFrom(
            { label: "UT", minutes: 0 }, { label: "GMT", minutes: 0 },
            { label: "EST", minutes: -300 }, { label: "EDT", minutes: -240 },
            { label: "CST", minutes: -360 }, { label: "CDT", minutes: -300 },
            { label: "MST", minutes: -420 }, { label: "MDT", minutes: -360 },
            { label: "PST", minutes: -480 }, { label: "PDT", minutes: -420 }
        );
        fc.assert(fc.property(fc.integer({ min: 0, max: 4102444799 }), zone, (seconds, timezone) => {
            const wallTime = new Date(seconds * 1000);
            const date = wallTime.toUTCString().replace("GMT", timezone.label);
            const row = new Received().parseHeader(`from origin.example by destination.example; ${date}`);
            expect(row.dateNum.value).toBe(wallTime.getTime() - timezone.minutes * 60000);
        }), fuzzParameters());
    });

    test("fuzz: computes delivery duration across zero and modern epoch timestamps", () => {
        fc.assert(fc.property(fc.constantFrom(0, Date.UTC(2000, 0, 1)),
            fc.array(fc.integer({ min: 0, max: 4000 }), { minLength: 1, maxLength: 5 }),
            (start, delays) => {
                let timestamp = start;
                const timestamps = [timestamp];
                for (const delay of delays) {
                    timestamp += delay;
                    timestamps.push(timestamp);
                }
                const received = new Received();
                for (const value of [...timestamps].reverse()) {
                    const fraction = (value % 1000).toString().padStart(3, "0");
                    const date = new Date(value).toUTCString().replace(" GMT", `.${fraction} +0000`);
                    received.addInternal(`from origin.example by destination.example; ${date}`);
                }
                const elapsed = timestamp - start;
                const seconds = Math.floor(elapsed / 1000);
                const expected = elapsed === 0 ? "" : `${seconds} ${seconds === 1 ? "second" : "seconds"}`;
                expect(received.computeDeltas()).toBe(expected);
                expect(received.rows.map((row) => row.dateNum.value)).toEqual(timestamps);
                if (elapsed > 0) {
                    expect(received.rows.reduce((sum, row) => sum + Number(row.percent.value), 0)).toBeCloseTo(100, 8);
                }
            }), fuzzParameters());
    });

    test("fuzz: converts explicit numeric timezone offsets to the correct epoch", () => {
        const timestamp = fc.record({
            year: fc.integer({ min: 1900, max: 2099 }),
            month: fc.integer({ min: 0, max: 11 }),
            day: fc.integer({ min: 1, max: 31 }),
            hour: fc.integer({ min: 0, max: 23 }),
            minute: fc.integer({ min: 0, max: 59 }),
            second: fc.integer({ min: 0, max: 59 }),
            fraction: fc.string({ unit: fc.constantFrom(..."0123456789"), maxLength: 6 }),
            offsetMinutes: fc.integer({ min: -1439, max: 1439 })
        }).filter((parts) => new Date(Date.UTC(parts.year, parts.month, parts.day)).getUTCMonth() === parts.month);
        fc.assert(fc.property(timestamp, fc.boolean(), fc.constantFrom(" ", "\t", "\r\n\t"),
            (parts, includeWeekday, whitespace) => {
                const wallTime = new Date(Date.UTC(parts.year, parts.month, parts.day, parts.hour, parts.minute, parts.second));
                const offsetMinutes = parts.offsetMinutes;
                const offset = `${offsetMinutes < 0 ? "-" : "+"}${Math.floor(Math.abs(offsetMinutes) / 60).toString().padStart(2, "0")}` +
                    (Math.abs(offsetMinutes) % 60).toString().padStart(2, "0");
                const fraction = parts.fraction ? `.${parts.fraction}` : "";
                const milliseconds = Number((parts.fraction + "000").slice(0, 3));
                const date = wallTime.toUTCString().replace(" GMT", `${fraction} ${offset}`);
                const inputDate = includeWeekday ? date : date.slice(5);
                const row = new Received().parseHeader(`from origin.example${whitespace}by destination.example; ${inputDate}`);
                expect(row.dateNum.value).toBe(wallTime.getTime() + milliseconds - offsetMinutes * 60000);
                expect(row.from.value).toBe("origin.example");
                expect(row.by.value).toBe("destination.example");
            }), fuzzParameters());
    });
});

describe("Received Time Tests", () => {
    const received = new Received();
    test("preserves UTC-containing hostnames and identifiers while repairing date syntax", () => {
        const row = new Received().parseHeader(
            "from UTC-relay.example by smtp.utc.example id UTC123 for <utc-user@example.test>; Sat, 01 Jan 2000 12:00:00 UTC"
        );
        expect(row.from.value).toBe("UTC-relay.example");
        expect(row.by.value).toBe("smtp.utc.example");
        expect(row.id.value).toBe("UTC123");
        expect(row.for.value).toBe("<utc-user@example.test>");
        expect(row.dateNum.value).toBe(Date.UTC(2000, 0, 1, 12));
    });

    test("does not treat a Unix epoch timestamp as a missing start time", () => {
        const hops = new Received();
        hops.addInternal("from origin.example by destination.example; Thu, 01 Jan 1970 00:00:02 +0000");
        hops.addInternal("from origin.example by destination.example; Thu, 01 Jan 1970 00:00:00 +0000");
        expect(hops.computeDeltas()).toBe("2 seconds");
        expect(hops.rows[1]?.delay.value).toBe("2 seconds");
    });

    test("h1", () => {
        const h1 = "Received: test; Sat, 21 Apr 2018 03:01:01 +0000";
        expect(received.parseHeader(h1)).datesEqual({ date: "4/20/2018, 11:01:01 PM", dateNum: 1524279661000 });
    });
    test("h2", () => {
        const h2 = "Received: test; Saturday, 21 Apr 2018 03:01:02 +0000";
        expect(received.parseHeader(h2)).datesEqual({ date: "4/20/2018, 11:01:02 PM", dateNum: 1524279662000 });
    });
    test("h3", () => {
        const h3 = "Received: test; 21 Apr 2018 03:01:03 +0000";
        expect(received.parseHeader(h3)).datesEqual({ date: "4/20/2018, 11:01:03 PM", dateNum: 1524279663000 });
    });
    test("h4", () => {
        const h4 = "Received: test; Apr 21 2018 03:01:04 +0000";
        expect(received.parseHeader(h4)).datesEqual({ date: "4/20/2018, 11:01:04 PM", dateNum: 1524279664000 });
    });
    test("h5", () => {
        const h5 = "Received: test; Apr 21 2018 3:01:05 +0000";
        expect(received.parseHeader(h5)).datesEqual({ date: "4/20/2018, 11:01:05 PM", dateNum: 1524279665000 });
    });
    test("h6", () => {
        const h6 = "Received: test; 4/20/2018 23:01:06 -0400 (EDT)";
        expect(received.parseHeader(h6)).datesEqual({ date: "4/20/2018, 11:01:06 PM", dateNum: 1524279666000 });
    });
    test("h6_1", () => {
        const str = "Received: test; 4/20/2018 11:01:16 PM -0400 (EDT)";
        expect(received.parseHeader(str)).datesEqual({ date: "4/20/2018, 11:01:16 PM", dateNum: 1524279676000 });
    });
    test("h6_2", () => {
        const str = "Received: test; 4/20/2018 11:01:26 PM +0000";
        expect(received.parseHeader(str)).datesEqual({ date: "4/20/2018, 7:01:26 PM", dateNum: 1524265286000 });
    });
    test("h6_3", () => {
        const str = "Received: test; 4/20/2018 11:01:36 PM";
        expect(received.parseHeader(str)).datesEqual({ date: "4/20/2018, 7:01:36 PM", dateNum: 1524265296000 });
    });
    test("h7", () => {
        const h7 = "Received: test; 4-20-2018 11:01:07 PM";
        expect(received.parseHeader(h7)).datesEqual({ date: "4/20/2018, 7:01:07 PM", dateNum: 1524265267000 });
    });
    test("h8", () => {
        const h8 = "Received: test; 2018-4-20 11:01:08 PM";
        expect(received.parseHeader(h8)).datesEqual({ date: "4/20/2018, 7:01:08 PM", dateNum: 1524265268000 });
    });
    test("h9", () => {
        const h9 = "Received: test; Mon, 26 Mar 2018 13:35:09 +0000 (UTC)";
        expect(received.parseHeader(h9)).datesEqual({ date: "3/26/2018, 9:35:09 AM", dateNum: 1522071309000 });
    });
    test("h10", () => {
        const h10 = "Received: test; Mon, 26 Mar 2018 13:35:10.102 +0000 (UTC)";
        expect(received.parseHeader(h10)).datesEqual({ date: "3/26/2018, 9:35:10 AM", dateNum: 1522071310102 });
    });
    test("h11", () => {
        const h11 = "Received: test; Mon, 26 Mar 2018 13:35:11.102 +0000 UTC";
        expect(received.parseHeader(h11)).datesEqual({ date: "3/26/2018, 9:35:11 AM", dateNum: 1522071311102 });
    });

    test("50", () => { expect(Received.computeTime(9000, 8000)).toBe("1 second"); });
    test("51", () => { expect(Received.computeTime(99000, 8000)).toBe("1 minute 31 seconds"); });
    test("52", () => { expect(Received.computeTime(999000, 8000)).toBe("16 minutes 31 seconds"); });
    test("53", () => { expect(Received.computeTime(9999000, 8000)).toBe("166 minutes 31 seconds"); });
    test("54", () => { expect(Received.computeTime(8000, 9000)).toBe("-1 second"); });
    test("55", () => { expect(Received.computeTime(8000, 99000)).toBe("-1 minute 31 seconds"); });
    test("56", () => { expect(Received.computeTime(8000, 999000)).toBe("-16 minutes 31 seconds"); });
    test("57", () => { expect(Received.computeTime(8000, 9999000)).toBe("-166 minutes 31 seconds"); });
    test("58", () => { expect(Received.computeTime(9000, 8500)).toBe("0 seconds"); });
    test("59", () => { expect(Received.computeTime(8500, 9000)).toBe("0 seconds"); });
});
