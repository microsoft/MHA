import "../jestMatchers/arrayEqual";
import { expect } from "@jest/globals";

import { ForefrontAntiSpamReport } from "./ForefrontAntispam";
import { Header } from "./Header";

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
            "value": "NSPM",
            "valueUrl": "<a href = 'https://docs.microsoft.com/en-us/microsoft-365/security/office-365-security/anti-spam-message-headers' target = '_blank'>NSPM</a>"
        },
        {
            "header": "IPV",
            "headerName": "X-Forefront-Antispam-Report",
            "label": "IP Filter Verdict",
            "value": "NLI",
            "valueUrl": "<a href = 'https://docs.microsoft.com/en-us/microsoft-365/security/office-365-security/anti-spam-message-headers' target = '_blank'>NLI</a>"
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
            "value": "NSPM",
            "valueUrl": "<a href = 'https://docs.microsoft.com/en-us/microsoft-365/security/office-365-security/anti-spam-message-headers' target = '_blank'>NSPM</a>"
        },
        {
            "header": "IPV",
            "headerName": "X-Forefront-Antispam-Report",
            "label": "IP Filter Verdict",
            "value": "NLI",
            "valueUrl": "<a href = 'https://docs.microsoft.com/en-us/microsoft-365/security/office-365-security/anti-spam-message-headers' target = '_blank'>NLI</a>"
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
