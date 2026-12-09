import { mhaStrings } from "../mhaStrings";
import { AntiSpamReport } from "./Antispam";
import { Header } from "./Header";
import { Row } from "./Row";

export class ForefrontAntiSpamReport extends AntiSpamReport {
    private static readonly descriptions: ReadonlyMap<string, ReadonlyMap<string, string>> = new Map([
        ["DIR", new Map([
            ["INB", mhaStrings.mhaDirectionInbound],
            ["OUT", mhaStrings.mhaDirectionOutbound],
            ["INT", mhaStrings.mhaDirectionInternal]
        ])],
        ["SFV", new Map([
            ["BLK", mhaStrings.mhaSfvBlk],
            ["NSPM", mhaStrings.mhaSfvNspm],
            ["SFE", mhaStrings.mhaSfvSfe],
            ["SKA", mhaStrings.mhaSfvSka],
            ["SKB", mhaStrings.mhaSfvSkb],
            ["SKI", mhaStrings.mhaSfvSki],
            ["SKN", mhaStrings.mhaSfvSkn],
            ["SKQ", mhaStrings.mhaSfvSkq],
            ["SKS", mhaStrings.mhaSfvSks],
            ["SPM", mhaStrings.mhaSfvSpm]
        ])],
        ["IPV", new Map([
            ["CAL", mhaStrings.mhaIpvCal],
            ["NLI", mhaStrings.mhaIpvNli]
        ])],
        ["CAT", new Map([
            ["AMP", mhaStrings.mhaCatAmp],
            ["BIMP", mhaStrings.mhaCatBimp],
            ["BULK", mhaStrings.mhaCatBulk],
            ["DIMP", mhaStrings.mhaCatDimp],
            ["FTBP", mhaStrings.mhaCatFtbp],
            ["GIMP", mhaStrings.mhaCatGimp],
            ["HPHSH", mhaStrings.mhaCatHighConfidencePhishing],
            ["HPHISH", mhaStrings.mhaCatHighConfidencePhishing],
            ["HSPM", mhaStrings.mhaCatHspm],
            ["INTOS", mhaStrings.mhaCatIntos],
            ["MALW", mhaStrings.mhaCatMalw],
            ["OSPM", mhaStrings.mhaCatOspm],
            ["PHSH", mhaStrings.mhaCatPhsh],
            ["SAP", mhaStrings.mhaCatSap],
            ["SPM", mhaStrings.mhaCatSpm],
            ["SPOOF", mhaStrings.mhaCatSpoof],
            ["UIMP", mhaStrings.mhaCatUimp]
        ])],
        ["SRV", new Map([
            ["BULK", mhaStrings.mhaSrvBulk]
        ])],
        ["SFTY", new Map([
            ["9.19", mhaStrings.mhaSfty919],
            ["9.20", mhaStrings.mhaSfty920],
            ["9.25", mhaStrings.mhaSfty925]
        ])]
    ]);
    public override readonly tableName: string = "forefrontAntiSpamReport";
    public override readonly displayName: string = mhaStrings.mhaForefrontAntiSpamReport;
    public override readonly tag: string = "FFAS";
    private forefrontAntiSpamRows: Row[] = [
        new Row("ARC", mhaStrings.mhaArc, "X-Forefront-Antispam-Report"),
        new Row("CTRY", mhaStrings.mhaCountryRegion, "X-Forefront-Antispam-Report"),
        new Row("LANG", mhaStrings.mhaLang, "X-Forefront-Antispam-Report"),
        new Row("DIR", mhaStrings.mhaDirection, "X-Forefront-Antispam-Report"),
        new Row("SCL", mhaStrings.mhaScl, "X-MS-Exchange-Organization-SCL"),
        new Row("PCL", mhaStrings.mhaPcl, "X-Forefront-Antispam-Report"),
        new Row("SFV", mhaStrings.mhaSfv, "X-Forefront-Antispam-Report"),
        new Row("IPV", mhaStrings.mhaIpv, "X-Forefront-Antispam-Report"),
        new Row("H", mhaStrings.mhaHelo, "X-Forefront-Antispam-Report"),
        new Row("PTR", mhaStrings.mhaPtr, "X-Forefront-Antispam-Report"),
        new Row("CIP", mhaStrings.mhaCip, "X-Forefront-Antispam-Report"),
        new Row("CAT", mhaStrings.mhaCat, "X-Forefront-Antispam-Report"),
        new Row("SFTY", mhaStrings.mhaSfty, "X-Forefront-Antispam-Report"),
        new Row("SRV", mhaStrings.mhaSrv, "X-Forefront-Antispam-Report"),
        new Row("X-CustomSpam", mhaStrings.mhaCustomSpam, "X-Forefront-Antispam-Report"),
        new Row("SFS", mhaStrings.mhaSfs, "X-Forefront-Antispam-Report"),
        new Row("source", mhaStrings.mhaSource, "X-Forefront-Antispam-Report"),
        new Row("unparsed", mhaStrings.mhaUnparsed, "X-Forefront-Antispam-Report")
    ];

    public override parse(report: string): void {
        super.parse(report);
        for (const row of this.rows) {
            const description = ForefrontAntiSpamReport.descriptions.get(row.header)?.get(row.value.trim().toUpperCase());
            if (description) row.value += " (" + description + ")";
        }
    }

    public override add(header: Header): boolean {
        if (header.header.toUpperCase() === "X-Forefront-Antispam-Report".toUpperCase()) {
            this.parse(header.value);
            return true;
        }

        return false;
    }

    public override get rows(): Row[] { return this.forefrontAntiSpamRows; }
    public override toString(): string {
        if (!this.exists()) return "";
        const ret = ["ForefrontAntiSpamReport"];
        this.rows.forEach(function (row) {
            if (row.value) { ret.push(row.toString()); }
        });
        return ret.join("\n");
    }
}
