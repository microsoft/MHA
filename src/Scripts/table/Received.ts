import { DataTable } from "./DataTable";
import { DateWithNum } from "../DateWithNum";
import { MHADates } from "../MHADates";
import { mhaStrings } from "../mhaStrings";
import { Header } from "../row/Header";
import { ReceivedRow } from "../row/ReceivedRow";

export class Received extends DataTable {
    private receivedRows: ReceivedRow[] = [];
    protected sortColumnInternal = "hop";
    protected sortOrderInternal = 1;
    public readonly tableName: string = "receivedHeaders";
    public readonly displayName: string = mhaStrings.mhaReceivedHeaders;

    private static protectedEnd(header: string, start: number): number {
        const isComment = header[start] === "(";
        const close = isComment ? ")" : "\"";
        let depth = 1;
        for (let i = start + 1; i < header.length; i++) {
            if (header[i] === "\\") {
                i++;
            } else if (header[i] === close) {
                depth--;
                if (depth === 0) return i + 1;
            } else if (isComment && header[i] === "(") {
                depth++;
            }
        }
        return header.length;
    }

    private static maskCommentsAndQuotes(header: string): string {
        const masked = header.split("");
        for (let i = 0; i < header.length; i++) {
            if (header[i] === "(" || header[i] === "\"") {
                const end = Received.protectedEnd(header, i);
                // Comments separate tokens; quoted strings remain opaque tokens.
                // Keep offsets aligned so values can be read from the original text.
                masked.fill(header[i] === "(" ? " " : "_", i, end);
                i = end - 1;
            }
        }
        return masked.join("");
    }

    // Builds array of values for each header in receivedHeaderNames.
    // This algorithm should work regardless of the order of the headers, given:
    //  - The date, if present, is always at the end, separated by a ";".
    // Values not attached to a header will not be reflected in output.
    public parseHeader(receivedHeader: string | null): ReceivedRow {
        const receivedFields: ReceivedRow = new ReceivedRow(receivedHeader);

        if (receivedHeader) {
            // Strip linefeeds first
            receivedHeader = receivedHeader.replace(/\r|\n|\r\n/g, " ");
            const syntax = Received.maskCommentsAndQuotes(receivedHeader);

            // Read out the date first, then clear it from the string
            let iDate = syntax.lastIndexOf(";");
            let dateOffset = 1;

            // No semicolon means no date - or maybe there's one there?
            // Sendgrid is bad about this
            if (iDate === -1) {
                // First try to find a day of the week
                iDate = [...syntax.matchAll(/Mon|Tue|Wed|Thu|Fri|Sat|Sun/g)].pop()?.index ?? -1;
                dateOffset = 0;
            }

            if (iDate === -1) {
                // Next we look for year-month-day, 4-1/2-1/2
                iDate = [...syntax.matchAll(/\d{4}-\d{1,2}-\d{1,2}/g)].pop()?.index ?? -1;
            }

            if (iDate !== -1) {
                // Some bad dates don't wrap UTC in paren.
                const dateField = receivedHeader.substring(iDate + dateOffset).replace(/UTC|\(UTC\)/gi, "(UTC)").trim();
                receivedHeader = receivedHeader.substring(0, iDate);

                if (dateField) {
                    const parsedDate: DateWithNum = MHADates.parseDate(dateField);
                    receivedFields["date"].value = parsedDate.date;
                    receivedFields["dateNum"].value = parsedDate.dateNum;
                }
            }

            const headerMatches = [...syntax.substring(0, receivedHeader.length).matchAll(/\S+/g)]
                .filter((token) => ["from", "by", "with", "id", "for", "via"].includes(token[0].toLowerCase()));

            const unparsedEnd = headerMatches[0]?.index ?? (iDate === -1 ? receivedHeader.length : iDate);
            receivedFields.unparsed.value = receivedHeader
                .substring(0, unparsedEnd)
                .replace(/^\s*Received:\s*/i, "")
                .replace(/\s+/g, " ")
                .trim();

            for (const [iMatch, headerMatch] of headerMatches.entries()) {
                const start = headerMatch.index + headerMatch[0].length;
                const end = headerMatches[iMatch + 1]?.index ?? receivedHeader.length;
                const value = receivedHeader.substring(start, end).replace(/\s+/g, " ").trim();
                receivedFields.setField(headerMatch[0], value);
            }
        }

        return receivedFields;
    }

    public get rows(): ReceivedRow[] { return this.receivedRows; }

    public override exists(): boolean { return this.rows.length > 0; }

    public override doSort(col: string): void {
        if (this.sortColumn === col) {
            this.sortOrderInternal *= -1;
        } else {
            this.sortColumnInternal = col;
            this.sortOrderInternal = 1;
        }

        if (this.rows[0] && this.sortColumn + "Sort" in this.rows[0]) {
            col = col + "Sort";
        }

        this.rows.sort((a: ReceivedRow, b: ReceivedRow) => {
            const acol = a[col]?.toString();
            if (!acol) return 1;
            const bcol = b[col]?.toString();
            if (!bcol) return -1;
            const anum = Number(acol);
            const bnum = Number(bcol);
            if (!isNaN(anum) && !isNaN(bnum)) {
                return this.sortOrder * (anum - bnum);
            }
            return this.sortOrder * acol.localeCompare(bcol, undefined, { sensitivity: "accent" });
        });
    }

    public addInternal(receivedHeader: string): void { this.rows.push(this.parseHeader(receivedHeader)); }
    public add(header: Header): boolean {
        if (header.header.toUpperCase() === "Received".toUpperCase()) {
            this.rows.push(this.parseHeader(header.value));
            return true;
        }

        return false;
    }

    // Computes min/sec from the diff of current and last.
    // Returns nothing if last or current is NaN.
    public static computeTime(current: number, last: number): string {
        const time: string[] = [];

        if (isNaN(current) || isNaN(last)) { return ""; }
        let diff = current - last;
        let iDelay;
        let printedMinutes = false;

        if (Math.abs(diff) < 1000) {
            return "0 " + mhaStrings.mhaSeconds;
        }

        if (diff < 0) {
            time.push(mhaStrings.mhaNegative);
            diff = -diff;
        }

        if (diff >= 1000 * 60) {
            iDelay = Math.floor(diff / 1000 / 60);
            time.push(iDelay.toString(), " ");
            if (iDelay === 1) {
                time.push(mhaStrings.mhaMinute);
            } else {
                time.push(mhaStrings.mhaMinutes);
            }

            diff -= iDelay * 1000 * 60;
            printedMinutes = true;
        }

        if (printedMinutes && diff) {
            time.push(" ");
        }

        if (!printedMinutes || diff) {
            iDelay = Math.floor(diff / 1000);
            time.push(iDelay.toString(), " ");
            if (iDelay === 1) {
                time.push(mhaStrings.mhaSecond);
            } else {
                time.push(mhaStrings.mhaSeconds);
            }
        }

        return time.join("");
    }

    public computeDeltas(): string {
        // Process received headers in reverse order
        this.rows.reverse();

        // Parse rows and compute values needed for the "Delay" column
        let iStartTime: number | undefined;
        let iEndTime = 0;
        let iLastTime = NaN;
        let iDelta = 0; // This will be the sum of our positive deltas

        this.rows.forEach(function (row: ReceivedRow) {
            const dateNum: number = typeof row.dateNum.value === "number" ? row.dateNum.value : NaN;
            if (!isNaN(dateNum)) {
                if (!isNaN(iLastTime) && iLastTime < dateNum) {
                    iDelta += dateNum - iLastTime;
                }

                iStartTime ??= dateNum;
                iEndTime = dateNum;
                iLastTime = dateNum;
            }
        });

        iLastTime = NaN;

        this.rows.forEach(function (row: ReceivedRow, index: number) {
            row.hop.value = index + 1;
            const dateNum: number = typeof row.dateNum.value === "number" ? row.dateNum.value : NaN;
            row.delay.value = Received.computeTime(dateNum, iLastTime);

            if (!isNaN(dateNum) && !isNaN(iLastTime) && iDelta !== 0) {
                row.delaySort.value = dateNum - iLastTime;

                // Only positive delays will get percentage bars. Negative delays will be color coded at render time.
                if (row.delaySort.value > 0) {
                    row.percent.value = 100 * row.delaySort.value / iDelta;
                }
            }

            if (!isNaN(dateNum)) {
                iLastTime = dateNum;
            }
        });

        // Total time is still last minus first, even if negative.
        return iStartTime !== undefined && iEndTime !== iStartTime ? Received.computeTime(iEndTime, iStartTime) : "";
    }

    public override toString(): string {
        if (!this.exists()) return "";
        const ret: string[] = ["Received"];
        const rows: ReceivedRow[] = [];
        this.rows.forEach(function (row: ReceivedRow): void {
            rows.push(row);
        });
        if (rows.length) ret.push(rows.join("\n\n"));
        return ret.join("\n");
    }
}