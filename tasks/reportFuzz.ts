import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";

interface Finding {
    key: string;
    title: string;
    body: string;
}

interface Issue {
    number: number;
    body: string | null;
}

type GitHub = (args: string[], input?: string) => string;

export function reportFindings(findings: Finding[], repository: string, assignee: string, dryRun: boolean, gh: GitHub): void {
    if (!/^[\w.-]+\/[\w.-]+$/.test(repository)) throw new Error("A valid owner/repository is required");
    if (!/^[A-Za-z0-9-]+$/.test(assignee)) throw new Error("A valid GitHub assignee is required");
    const pages = JSON.parse(gh(["api", `repos/${repository}/issues?state=open&per_page=100`, "--paginate", "--slurp"])) as Issue[][];
    const issues = pages.flat().filter((issue) => !("pull_request" in issue));
    for (const item of findings) {
        if (!/^[a-f0-9]{64}$/.test(item.key) || !item.body.includes(`<!-- mha-fuzz:${item.key} -->`)) {
            throw new Error("Invalid fuzz finding identity");
        }
        const existing = issues.find((issue) => issue.body?.includes(`<!-- mha-fuzz:${item.key} -->`));
        if (dryRun) {
            console.log(`${existing ? `Update issue ${existing.number}` : "Create issue"} assigned to ${assignee}\n${item.title}\n${item.body}`);
        } else if (existing) {
            gh(["api", "--method", "POST", `repos/${repository}/issues/${existing.number}/comments`, "--input", "-"],
                JSON.stringify({ body: `Repeated fuzz finding:\n\n${item.body}` }));
            console.log(`Updated ${repository}#${existing.number}`);
        } else {
            const created = JSON.parse(gh(["api", "--method", "POST", `repos/${repository}/issues`, "--input", "-"],
                JSON.stringify({ title: item.title, body: item.body, assignees: [assignee], labels: ["bug"] }))) as Issue;
            issues.push(created);
            console.log(`Created ${repository}#${created.number}`);
        }
    }
}

function gh(args: string[], input?: string): string {
    const result = spawnSync("gh", args, { encoding: "utf8", ...(input === undefined ? {} : { input }), maxBuffer: 8 * 1024 * 1024 });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`GitHub reporting failed: ${result.stderr}`);
    return result.stdout;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve("tasks/reportFuzz.ts")) {
    const { values } = parseArgs({
        options: {
            report: { type: "string", default: "Pages/fuzz/report.json" },
            repository: { type: "string", default: process.env["GITHUB_REPOSITORY"] ?? "microsoft/MHA" },
            assignee: { type: "string", default: "stephenegriffin" },
            dryRun: { type: "boolean", default: false }
        }
    });
    const report = JSON.parse(readFileSync(values.report, "utf8")) as { findings: Finding[] };
    if (report.findings.length === 0) throw new Error("No fuzz findings to report");
    reportFindings(report.findings, values.repository, values.assignee, values.dryRun, gh);
}
