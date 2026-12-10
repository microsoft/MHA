import "../jestMatchers/arrayEqual";
import { expect } from "@jest/globals";

import { ForefrontAntiSpamReport } from "./ForefrontAntispam";
import { Header } from "./Header";

describe("Forefront documented decoder", () => {
    test.each([
        ["SFV", "BLK", "Filtering skipped; blocked by the user's Blocked Senders list."],
        ["SFV", "NSPM", "Marked as nonspam by spam filtering; sent to the intended recipients."],
        ["SFV", "SFE", "Filtering skipped; allowed by the user's Safe Senders list."],
        ["SFV", "SKA", "Spam filtering skipped; delivered to the Inbox because an anti-spam policy allowed the sender or domain."],
        ["SFV", "SKB", "Marked as spam because an anti-spam policy blocked the sender or domain."],
        ["SFV", "SKI", "Spam filtering skipped; source IP address is in the connection filter policy's IP Allow List."],
        ["SFV", "SKN", "Spam filtering bypassed by an Exchange mail flow rule."],
        ["SFV", "SKQ", "Released from quarantine; sent to the intended recipients."],
        ["SFV", "SKS", "Marked as spam before filtering by a mail flow rule or on-premises hybrid Exchange; stamped only when that request is honored."],
        ["SFV", "SPM", "Marked as spam by spam filtering."],
        ["IPV", "CAL", "Spam filtering skipped; source IP address is in the IP Allow List."],
        ["IPV", "NLI", "IP address was not found on any IP reputation list."],
        ["CAT", "AMP", "Anti-malware."],
        ["CAT", "BIMP", "Brand impersonation (Defender for Office 365)."],
        ["CAT", "BULK", "Bulk."],
        ["CAT", "DIMP", "Domain impersonation (Defender for Office 365)."],
        ["CAT", "FTBP", "Anti-malware common attachments filter."],
        ["CAT", "GIMP", "Mailbox intelligence impersonation (Defender for Office 365)."],
        ["CAT", "HPHSH", "High confidence phishing."],
        ["CAT", "HPHISH", "High confidence phishing."],
        ["CAT", "HSPM", "High confidence spam."],
        ["CAT", "INTOS", "Intra-Organization phishing."],
        ["CAT", "MALW", "Malware."],
        ["CAT", "OSPM", "Outbound spam."],
        ["CAT", "PHSH", "Phishing."],
        ["CAT", "SAP", "Safe Attachments (Defender for Office 365)."],
        ["CAT", "SPM", "Spam."],
        ["CAT", "SPOOF", "Spoofing."],
        ["CAT", "UIMP", "User impersonation (Defender for Office 365)."],
        ["SRV", "BULK", "Bulk email identified by spam filtering and the BCL threshold; marked as spam when MarkAsSpamBulkMail is On (the default)."],
        ["SFTY", "9.19", "Domain impersonation; domain impersonation safety tip added if enabled."],
        ["SFTY", "9.20", "User impersonation; user impersonation safety tip added if enabled."],
        ["SFTY", "9.25", "First contact safety tip; might indicate a suspicious or phishing message."]
    ])("explains %s:%s while retaining its code and source", (field, code, meaning) => {
        const report = new ForefrontAntiSpamReport();
        const source = `${field}:${code};CUSTOM:keep;`;
        report.add(new Header("X-Forefront-Antispam-Report", source));
        const row = report.rows.find((candidate) => candidate.header === field);
        const expected = `${code} (${meaning})`;
        expect(row?.value).toBe(expected);
        expect(row?.valueUrl).toContain("https://docs.microsoft.com/en-us/microsoft-365/security/office-365-security/anti-spam-message-headers");
        expect(report.toString()).toContain(`${row?.label}: ${expected}`);
        expect(report.source).toBe(source);
        expect(report.rows.find((candidate) => candidate.header === "source")?.value).toBe(source);
        expect(report.unparsed).toBe("CUSTOM:keep;");
    });

    test("matches field and code case and surrounding value whitespace without rewriting the code", () => {
        const report = new ForefrontAntiSpamReport();
        report.addInternal("sfv: nSpM ");
        expect(report.rows.find((row) => row.header === "SFV")?.value).toBe(
            " nSpM  (Marked as nonspam by spam filtering; sent to the intended recipients.)"
        );
        expect(report.source).toBe("sfv: nSpM ");
    });

    test("keeps unknown, empty, absent and diagnostic values unchanged and HTML encoded", () => {
        const report = new ForefrontAntiSpamReport();
        const source = "SFV:<img src=x onerror='x'>&;IPV:constructor;CAT:NONE;SRV:;SFS:(123);ENG:(456);DIR:INB;CUSTOM:keep;";
        report.addInternal(source);
        expect(report.rows.find((row) => row.header === "SFV")?.value).toBe("<img src=x onerror='x'>&");
        expect(report.rows.find((row) => row.header === "SFV")?.valueUrl).toContain("&lt;img src=x onerror='x'&gt;&amp;");
        expect(report.rows.find((row) => row.header === "IPV")?.value).toBe("constructor");
        expect(report.rows.find((row) => row.header === "CAT")?.value).toBe("NONE");
        expect(report.rows.find((row) => row.header === "SRV")?.value).toBe("");
        expect(report.rows.find((row) => row.header === "SFTY")?.value).toBe("");
        expect(report.rows.find((row) => row.header === "SFS")?.value).toBe("(123)");
        expect(report.rows.find((row) => row.header === "DIR")?.value).toBe("INB (Inbound message)");
        expect(report.source).toBe(source);
        expect(report.rows.find((row) => row.header === "source")?.value).toBe(source);
        expect(report.rows.find((row) => row.header === "source")?.valueUrl).toContain("&lt;img");
        expect(report.unparsed).toBe("ENG:(456);CUSTOM:keep;");
    });

    test("encodes descriptions through the existing row link mechanism", () => {
        const report = new ForefrontAntiSpamReport();
        report.parse("SFV:BLK;IPV:FUTURE;CAT:FUTURE;SRV:FUTURE;SFTY:9.99;");
        expect(report.rows.find((row) => row.header === "SFV")?.valueUrl).toContain(
            "BLK (Filtering skipped; blocked by the user's Blocked Senders list.)</a>"
        );
        for (const field of ["IPV", "CAT", "SRV"]) {
            expect(report.rows.find((row) => row.header === field)?.value).toBe("FUTURE");
        }
        expect(report.rows.find((row) => row.header === "SFTY")?.value).toBe("9.99");
    });
});

describe("Forefront directionality", () => {
    test.each([
        ["DIR:INB;", "INB (Inbound message)"],
        ["DIR:OUT;", "OUT (Outbound message)"],
        ["DIR:INT;", "INT (Internal message)"],
        ["dir:inb;", "inb (Inbound message)"],
        ["DIR: OUT ;", " OUT  (Outbound message)"],
        ["DIR:INT", "INT (Internal message)"],
        ["DIR:FUTURE;", "FUTURE"],
        ["DIR:;", ""],
        ["SCL:1;", ""]
    ])("explains %s without losing source or unknown fields", (direction, expected) => {
        const source = "CUSTOM:keep;\n" + direction;
        const report = new ForefrontAntiSpamReport();

        expect(report.add(new Header("X-Forefront-Antispam-Report", source))).toBe(true);

        const row = report.rows.find(row => row.header === "DIR");
        expect(row?.label).toBe("Message directionality");
        expect(row?.value).toBe(expected);
        expect(report.unparsed).toBe("CUSTOM:keep;");
        expect(report.source).toBe(source);
        expect(report.rows.find(row => row.header === "source")?.value).toBe(source);
        if (expected) {
            expect(row?.valueUrl).toContain(`>${expected}</a>`);
            expect(report.toString()).toContain(`Message directionality: ${expected}`);
        }
    });

    test("preserves and safely displays undocumented direction values", () => {
        const report = new ForefrontAntiSpamReport();
        const source = "DIR:<future>;";
        report.addInternal(source);

        const row = report.rows.find(row => row.header === "DIR");
        expect(row?.value).toBe("<future>");
        expect(row?.valueUrl).toContain(">&lt;future&gt;</a>");
        expect(report.source).toBe(source);
    });
});

describe("forefront antiSpam Tests", () => {
    const header =
        "CIP:208.75.123.162;CTRY:US;LANG:en;SCL:0;SRV:;IPV:NLI;SFV:NSPM;H:ccm27.constantcontact.com;PTR:ccm27.constantcontact.com;CAT:NONE;SFTY:;SFS:;DIR:INB;SFP:;";
    const unparsed = "SFP:;";
    const forefrontAntiSpamRows = [
        {
            "header": "ARC",
            "headerName": "X-Forefront-Antispam-Report",
            "label": "ARC protocol",
            "value": "",
            "valueUrl": ""
        },
        {
            "header": "CTRY",
            "headerName": "X-Forefront-Antispam-Report",
            "label": "Country/Region",
            "value": "US",
            "valueUrl": "<a href = 'https://docs.microsoft.com/en-us/microsoft-365/security/office-365-security/anti-spam-message-headers' target = '_blank'>US</a>"
        },
        {
            "header": "LANG",
            "headerName": "X-Forefront-Antispam-Report",
            "label": "Language",
            "value": "en",
            "valueUrl": "<a href = 'https://docs.microsoft.com/en-us/microsoft-365/security/office-365-security/anti-spam-message-headers' target = '_blank'>en</a>"
        },
        {
            "header": "DIR",
            "headerName": "X-Forefront-Antispam-Report",
            "label": "Message directionality",
            "value": "INB (Inbound message)",
            "valueUrl": "<a href = 'https://docs.microsoft.com/en-us/microsoft-365/security/office-365-security/anti-spam-message-headers' target = '_blank'>INB (Inbound message)</a>"
        },
        {
            "header": "SCL",
            "headerName": "X-MS-Exchange-Organization-SCL",
            "label": "Spam Confidence Level",
            "value": "0",
            "valueUrl": "<a href = 'https://technet.microsoft.com/en-us/library/aa996878' target = '_blank'>0</a>"
        },
        {
            "header": "PCL",
            "headerName": "X-Forefront-Antispam-Report",
            "label": "Phishing Confidence Level",
            "value": "",
            "valueUrl": ""
        },
        {
            "header": "SFV",
            "headerName": "X-Forefront-Antispam-Report",
            "label": "Spam Filtering Verdict",
            "value": "NSPM (Marked as nonspam by spam filtering; sent to the intended recipients.)",
            "valueUrl": "<a href = 'https://docs.microsoft.com/en-us/microsoft-365/security/office-365-security/anti-spam-message-headers' target = '_blank'>NSPM (Marked as nonspam by spam filtering; sent to the intended recipients.)</a>"
        },
        {
            "header": "IPV",
            "headerName": "X-Forefront-Antispam-Report",
            "label": "IP Filter Verdict",
            "value": "NLI (IP address was not found on any IP reputation list.)",
            "valueUrl": "<a href = 'https://docs.microsoft.com/en-us/microsoft-365/security/office-365-security/anti-spam-message-headers' target = '_blank'>NLI (IP address was not found on any IP reputation list.)</a>"
        },
        {
            "header": "H",
            "headerName": "X-Forefront-Antispam-Report",
            "label": "HELO/EHLO String",
            "value": "ccm27.constantcontact.com",
            "valueUrl": "<a href = 'https://docs.microsoft.com/en-us/microsoft-365/security/office-365-security/anti-spam-message-headers' target = '_blank'>ccm27.constantcontact.com</a>"
        },
        {
            "header": "PTR",
            "headerName": "X-Forefront-Antispam-Report",
            "label": "PTR Record",
            "value": "ccm27.constantcontact.com",
            "valueUrl": "<a href = 'https://docs.microsoft.com/en-us/microsoft-365/security/office-365-security/anti-spam-message-headers' target = '_blank'>ccm27.constantcontact.com</a>"
        },
        {
            "header": "CIP",
            "headerName": "X-Forefront-Antispam-Report",
            "label": "Connecting IP Address",
            "value": "208.75.123.162",
            "valueUrl": "<a href = 'https://docs.microsoft.com/en-us/microsoft-365/security/office-365-security/anti-spam-message-headers' target = '_blank'>208.75.123.162</a>"
        },
        {
            "header": "CAT",
            "headerName": "X-Forefront-Antispam-Report",
            "label": "Protection Policy Category",
            "value": "NONE",
            "valueUrl": "<a href = 'https://docs.microsoft.com/en-us/microsoft-365/security/office-365-security/anti-spam-message-headers' target = '_blank'>NONE</a>"
        },
        {
            "header": "SFTY",
            "headerName": "X-Forefront-Antispam-Report",
            "label": "Phishing message",
            "value": "",
            "valueUrl": "<a href = 'https://docs.microsoft.com/en-us/microsoft-365/security/office-365-security/anti-spam-message-headers' target = '_blank'>X-Forefront-Antispam-Report</a>"
        },
        {
            "header": "SRV",
            "headerName": "X-Forefront-Antispam-Report",
            "label": "Bulk email status",
            "value": "",
            "valueUrl": "<a href = 'https://docs.microsoft.com/en-us/microsoft-365/security/office-365-security/anti-spam-message-headers' target = '_blank'>X-Forefront-Antispam-Report</a>"
        },
        {
            "header": "X-CustomSpam",
            "headerName": "X-Forefront-Antispam-Report",
            "label": "Advanced Spam Filtering",
            "value": "",
            "valueUrl": ""
        },
        {
            "header": "SFS",
            "headerName": "X-Forefront-Antispam-Report",
            "label": "Spam rules",
            "value": "",
            "valueUrl": "<a href = 'https://docs.microsoft.com/en-us/microsoft-365/security/office-365-security/anti-spam-message-headers' target = '_blank'>X-Forefront-Antispam-Report</a>"
        },
        {
            "header": "source",
            "headerName": "X-Forefront-Antispam-Report",
            "label": "Source header",
            "value": header,
            "valueUrl": "<a href = 'https://docs.microsoft.com/en-us/microsoft-365/security/office-365-security/anti-spam-message-headers' target = '_blank'>CIP:208.75.123.162;CTRY:US;LANG:en;SCL:0;SRV:;IPV:NLI;SFV:NSPM;H:ccm27.constantcontact.com;PTR:ccm27.constantcontact.com;CAT:NONE;SFTY:;SFS:;DIR:INB;SFP:;</a>"
        },
        {
            "header": "unparsed",
            "headerName": "X-Forefront-Antispam-Report",
            "label": "Unknown fields",
            "value": unparsed,
            "valueUrl": "<a href = 'https://docs.microsoft.com/en-us/microsoft-365/security/office-365-security/anti-spam-message-headers' target = '_blank'>SFP:;</a>"
        }
    ];

    const forefrontAntiSpamReport = new ForefrontAntiSpamReport();
    forefrontAntiSpamReport.addInternal(header);
    test("forefrontAntiSpamRows", ()=>{
        expect(forefrontAntiSpamReport.rows).arrayEqual(forefrontAntiSpamRows);
    });
    test("forefrontAntiSpamRows-sourceHeader", () => {
        expect(forefrontAntiSpamReport.source).toBe(header);
    });
    test("forefrontAntiSpamReport-unparsed", () => {
        expect(forefrontAntiSpamReport.unparsed).toBe(unparsed);
    });
});

describe("forefront antiSpam spam", () => {
    const header = "CIP:40.107.68.131;IPV:NLI;CTRY:US;EFV:NLI;SFV:NSPM;SFS:(2980300002)(199004)(189003)(53386004)(6916009)(21480400003)(6606003)(102836004)(6506007)(7116003)(14454004)(5660300001)(25786009)(567704001)(7636002)(7736002)(74316002)(26005)(6436002)(61614004)(606006)(8676002)(63106013)(5640700003)(8636004)(5000100001)(1096003)(246002)(33656002)(58800400003)(336012)(84326002)(7696005)(221733001)(356004)(66060400003)(2501003)(2351001)(106466001)(66066001)(3480700005)(106002)(16586007)(71190400001)(86362001)(568964002)(16003)(99286004)(236005)(3846002)(9686003)(6116002)(54896002)(6306002)(5024004)(2476003)(19627405001)(22186003)(99936001)(3672435006)(476003)(126002)(486006)(55016002)(28085005);DIR:INB;SFP:;SCL:1;SRVR:DM5PR1501MB1992;H:NAM04-BN3-obe.outbound.protection.outlook.com;FPR:;SPF:Pass;LANG:en;PTR:mail-eopbgr680131.outbound.protection.outlook.com;A:1;MX:1;";
    const unparsed = "EFV:NLI;SFP:;SRVR:DM5PR1501MB1992;FPR:;SPF:Pass;A:1;MX:1;";
    const forefrontAntiSpamRows = [
        {
            "header": "ARC",
            "headerName": "X-Forefront-Antispam-Report",
            "label": "ARC protocol",
            "value": "",
            "valueUrl": ""
        },
        {
            "header": "CTRY",
            "headerName": "X-Forefront-Antispam-Report",
            "label": "Country/Region",
            "value": "US",
            "valueUrl": "<a href = 'https://docs.microsoft.com/en-us/microsoft-365/security/office-365-security/anti-spam-message-headers' target = '_blank'>US</a>"
        },
        {
            "header": "LANG",
            "headerName": "X-Forefront-Antispam-Report",
            "label": "Language",
            "value": "en",
            "valueUrl": "<a href = 'https://docs.microsoft.com/en-us/microsoft-365/security/office-365-security/anti-spam-message-headers' target = '_blank'>en</a>"
        },
        {
            "header": "DIR",
            "headerName": "X-Forefront-Antispam-Report",
            "label": "Message directionality",
            "value": "INB (Inbound message)",
            "valueUrl": "<a href = 'https://docs.microsoft.com/en-us/microsoft-365/security/office-365-security/anti-spam-message-headers' target = '_blank'>INB (Inbound message)</a>"
        },
        {
            "header": "SCL",
            "headerName": "X-MS-Exchange-Organization-SCL",
            "label": "Spam Confidence Level",
            "value": "1",
            "valueUrl": "<a href = 'https://technet.microsoft.com/en-us/library/aa996878' target = '_blank'>1</a>"
        },
        {
            "header": "PCL",
            "headerName": "X-Forefront-Antispam-Report",
            "label": "Phishing Confidence Level",
            "value": "",
            "valueUrl": ""
        },
        {
            "header": "SFV",
            "headerName": "X-Forefront-Antispam-Report",
            "label": "Spam Filtering Verdict",
            "value": "NSPM (Marked as nonspam by spam filtering; sent to the intended recipients.)",
            "valueUrl": "<a href = 'https://docs.microsoft.com/en-us/microsoft-365/security/office-365-security/anti-spam-message-headers' target = '_blank'>NSPM (Marked as nonspam by spam filtering; sent to the intended recipients.)</a>"
        },
        {
            "header": "IPV",
            "headerName": "X-Forefront-Antispam-Report",
            "label": "IP Filter Verdict",
            "value": "NLI (IP address was not found on any IP reputation list.)",
            "valueUrl": "<a href = 'https://docs.microsoft.com/en-us/microsoft-365/security/office-365-security/anti-spam-message-headers' target = '_blank'>NLI (IP address was not found on any IP reputation list.)</a>"
        },
        {
            "header": "H",
            "headerName": "X-Forefront-Antispam-Report",
            "label": "HELO/EHLO String",
            "value": "NAM04-BN3-obe.outbound.protection.outlook.com",
            "valueUrl": "<a href = 'https://docs.microsoft.com/en-us/microsoft-365/security/office-365-security/anti-spam-message-headers' target = '_blank'>NAM04-BN3-obe.outbound.protection.outlook.com</a>"
        },
        {
            "header": "PTR",
            "headerName": "X-Forefront-Antispam-Report",
            "label": "PTR Record",
            "value": "mail-eopbgr680131.outbound.protection.outlook.com",
            "valueUrl": "<a href = 'https://docs.microsoft.com/en-us/microsoft-365/security/office-365-security/anti-spam-message-headers' target = '_blank'>mail-eopbgr680131.outbound.protection.outlook.com</a>"
        },
        {
            "header": "CIP",
            "headerName": "X-Forefront-Antispam-Report",
            "label": "Connecting IP Address",
            "value": "40.107.68.131",
            "valueUrl": "<a href = 'https://docs.microsoft.com/en-us/microsoft-365/security/office-365-security/anti-spam-message-headers' target = '_blank'>40.107.68.131</a>"
        },
        {
            "header": "CAT",
            "headerName": "X-Forefront-Antispam-Report",
            "label": "Protection Policy Category",
            "value": "",
            "valueUrl": ""
        },
        {
            "header": "SFTY",
            "headerName": "X-Forefront-Antispam-Report",
            "label": "Phishing message",
            "value": "",
            "valueUrl": ""
        },
        {
            "header": "SRV",
            "headerName": "X-Forefront-Antispam-Report",
            "label": "Bulk email status",
            "value": "",
            "valueUrl": ""
        },
        {
            "header": "X-CustomSpam",
            "headerName": "X-Forefront-Antispam-Report",
            "label": "Advanced Spam Filtering",
            "value": "",
            "valueUrl": ""
        },
        {
            "header": "SFS",
            "headerName": "X-Forefront-Antispam-Report",
            "label": "Spam rules",
            "value": "(2980300002)(199004)(189003)(53386004)(6916009)(21480400003)(6606003)(102836004)(6506007)(7116003)(14454004)(5660300001)(25786009)(567704001)(7636002)(7736002)(74316002)(26005)(6436002)(61614004)(606006)(8676002)(63106013)(5640700003)(8636004)(5000100001)(1096003)(246002)(33656002)(58800400003)(336012)(84326002)(7696005)(221733001)(356004)(66060400003)(2501003)(2351001)(106466001)(66066001)(3480700005)(106002)(16586007)(71190400001)(86362001)(568964002)(16003)(99286004)(236005)(3846002)(9686003)(6116002)(54896002)(6306002)(5024004)(2476003)(19627405001)(22186003)(99936001)(3672435006)(476003)(126002)(486006)(55016002)(28085005)",
            "valueUrl": "<a href = 'https://docs.microsoft.com/en-us/microsoft-365/security/office-365-security/anti-spam-message-headers' target = '_blank'>(2980300002)(199004)(189003)(53386004)(6916009)(21480400003)(6606003)(102836004)(6506007)(7116003)(14454004)(5660300001)(25786009)(567704001)(7636002)(7736002)(74316002)(26005)(6436002)(61614004)(606006)(8676002)(63106013)(5640700003)(8636004)(5000100001)(1096003)(246002)(33656002)(58800400003)(336012)(84326002)(7696005)(221733001)(356004)(66060400003)(2501003)(2351001)(106466001)(66066001)(3480700005)(106002)(16586007)(71190400001)(86362001)(568964002)(16003)(99286004)(236005)(3846002)(9686003)(6116002)(54896002)(6306002)(5024004)(2476003)(19627405001)(22186003)(99936001)(3672435006)(476003)(126002)(486006)(55016002)(28085005)</a>"
        },
        {
            "header": "source",
            "headerName": "X-Forefront-Antispam-Report",
            "label": "Source header",
            "value": header,
            "valueUrl": "<a href = 'https://docs.microsoft.com/en-us/microsoft-365/security/office-365-security/anti-spam-message-headers' target = '_blank'>CIP:40.107.68.131;IPV:NLI;CTRY:US;EFV:NLI;SFV:NSPM;SFS:(2980300002)(199004)(189003)(53386004)(6916009)(21480400003)(6606003)(102836004)(6506007)(7116003)(14454004)(5660300001)(25786009)(567704001)(7636002)(7736002)(74316002)(26005)(6436002)(61614004)(606006)(8676002)(63106013)(5640700003)(8636004)(5000100001)(1096003)(246002)(33656002)(58800400003)(336012)(84326002)(7696005)(221733001)(356004)(66060400003)(2501003)(2351001)(106466001)(66066001)(3480700005)(106002)(16586007)(71190400001)(86362001)(568964002)(16003)(99286004)(236005)(3846002)(9686003)(6116002)(54896002)(6306002)(5024004)(2476003)(19627405001)(22186003)(99936001)(3672435006)(476003)(126002)(486006)(55016002)(28085005);DIR:INB;SFP:;SCL:1;SRVR:DM5PR1501MB1992;H:NAM04-BN3-obe.outbound.protection.outlook.com;FPR:;SPF:Pass;LANG:en;PTR:mail-eopbgr680131.outbound.protection.outlook.com;A:1;MX:1;</a>"
        },
        {
            "header": "unparsed",
            "headerName": "X-Forefront-Antispam-Report",
            "label": "Unknown fields",
            "value": unparsed,
            "valueUrl": "<a href = 'https://docs.microsoft.com/en-us/microsoft-365/security/office-365-security/anti-spam-message-headers' target = '_blank'>EFV:NLI;SFP:;SRVR:DM5PR1501MB1992;FPR:;SPF:Pass;A:1;MX:1;</a>"
        }
    ];

    const forefrontAntiSpamReport = new ForefrontAntiSpamReport();
    forefrontAntiSpamReport.addInternal(header);
    test("antiSpamRows spam", ()=>{
        expect(forefrontAntiSpamReport.rows).arrayEqual(forefrontAntiSpamRows);
    });
    test("antiSpamRows-sourceHeader spam", () => {
        expect(forefrontAntiSpamReport.source).toBe(header);
    });
    test("antiSpamRows-unparsed spam", () => {
        expect(forefrontAntiSpamReport.unparsed).toBe(unparsed);
    });
});

describe("ForefrontAntiSpamReport add method", () => {
    let forefrontAntiSpamReport: ForefrontAntiSpamReport;

    beforeEach(() => {
        forefrontAntiSpamReport = new ForefrontAntiSpamReport();
    });

    test("should return true and parse the header when header name matches", () => {
        const value = "CIP:208.75.123.162;CTRY:US;";
        const header = new Header("X-Forefront-Antispam-Report", value);
        const result = forefrontAntiSpamReport.add(header);
        expect(result).toBe(true);
        expect(forefrontAntiSpamReport.rows.some(row => row.value === "US")).toBe(true);
    });

    test("should return false when header name does not match", () => {
        const value = "CIP:208.75.123.162;CTRY:US;";
        const header = new Header("X-Other-Header", value);
        const result = forefrontAntiSpamReport.add(header);
        expect(result).toBe(false);
        expect(forefrontAntiSpamReport.rows.some(row => row.value === "US")).toBe(false);
    });

    test("should return formatted string when rows have values", () => {
        const value = "CIP:208.75.123.162;CTRY:US;";
        const header = new Header("X-Forefront-Antispam-Report", value);
        forefrontAntiSpamReport.add(header);
        const result = forefrontAntiSpamReport.toString();
        expect(result).toBe(
            "ForefrontAntiSpamReport\n" +
            "Country/Region: US\n" +
            "Connecting IP Address: 208.75.123.162\n" +
            "Source header: " + value
        );
    });

    test("should return empty string when no rows have values", () => {
        const result = forefrontAntiSpamReport.toString();
        expect(result).toBe("");
    });
});
