import fs from "node:fs";
import path from "node:path";
import { auditReport, parseCsv } from "./reportAudit.js";
import { writeCsv } from "./files.js";
import {toolProgress} from './toolProgress.js';
import dynastyIdentity from '../../shared/dynastyIdentity.cjs';

export class ReportService {
  constructor(directory, audit = null) { this.directory = directory; this.audit = audit; }
  forRun(audit) { return new ReportService(this.directory, structuredClone(audit)); }
  create(report) {
    toolProgress(this.audit?.mode === 'apply' ? 28 : 90, 'Preparing the change report…');
    const { toolId, toolName, prefix, headings, rows } = auditReport(report, this.audit);
    const createdAt = new Date().toISOString();
    const mode = ['preview','apply'].includes(this.audit?.mode ?? report.mode) ? `-${this.audit?.mode ?? report.mode}` : '';
    const reportPath = path.join(this.directory, `${prefix}${mode}-${createdAt.replaceAll(":", "-").replace(".", "-")}.csv`);
    writeCsv(reportPath, headings, rows);
    fs.writeFileSync(`${reportPath}.meta.json`, JSON.stringify({ toolId, toolName, createdAt, ...(this.audit ? { audit: this.audit } : {}) }), "utf8");
    return reportPath;
  }
  createRaw({ toolId, toolName, prefix, content, mode }) { if (this.audit) { const [headings, ...rows] = parseCsv(content); return this.create({ toolId, toolName, prefix, headings, rows }); } const createdAt = new Date().toISOString(); const suffix=['preview','apply'].includes(mode)?`-${mode}`:''; const reportPath = path.join(this.directory, `${prefix}${suffix}-${createdAt.replaceAll(":", "-").replace(".", "-")}.csv`); fs.mkdirSync(this.directory, { recursive: true }); fs.writeFileSync(reportPath, content, "utf8"); fs.writeFileSync(`${reportPath}.meta.json`, JSON.stringify({ toolId, toolName, createdAt }), "utf8"); return reportPath; }
  list() {
    if (!fs.existsSync(this.directory)) return [];
    const entries = [];
    for (const name of fs.readdirSync(this.directory)) {
      if (!name.toLowerCase().endsWith('.csv')) continue;
      const filePath = path.join(this.directory, name);
      const stat = fs.statSync(filePath, { throwIfNoEntry: false });
      if (!stat?.isFile()) continue;
      let metadata;
      try { metadata = JSON.parse(fs.readFileSync(`${filePath}.meta.json`, 'utf8')); } catch {}
      const audit = metadata?.audit;
      entries.push({
        name,
        path: filePath,
        toolId: metadata?.toolId ?? null,
        tool: metadata?.toolName ?? 'Unknown tool',
        createdAt: typeof metadata?.createdAt === 'string' ? metadata.createdAt : stat.birthtime.toISOString(),
        // Standalone reports may outlive their history row. The audit still identifies their save.
        inputPath: typeof audit?.savePath === 'string' ? audit.savePath : null,
        dynastyId: dynastyIdentity.validDynastyId(audit?.dynastyId) ? audit.dynastyId : null,
        mode: ['preview', 'apply'].includes(audit?.mode) ? audit.mode : null
      });
    }
    return entries.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
}
