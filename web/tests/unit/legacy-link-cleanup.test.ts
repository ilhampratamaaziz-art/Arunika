import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const webRoot = process.cwd();
const outDir = path.join(webRoot, "out");

function collectHtmlFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectHtmlFiles(full));
    } else if (entry.name.endsWith(".html")) {
      results.push(full);
    }
  }
  return results;
}

describe("Legacy Lampung Insight link cleanup", () => {
  it("removes the 'Metodologi Studi Regional Lampung' link bullet from /metodologi-nasional/ source", () => {
    const src = fs.readFileSync(
      path.join(webRoot, "app/metodologi-nasional/page.tsx"),
      "utf8"
    );
    expect(src).not.toContain("Metodologi Studi Regional Lampung");
    expect(src).not.toContain("lampung-insight.pages.dev");
    expect(src).toContain("Keterbatasan & Sumber Batas Peta");
    expect(src).toContain("bps.go.id");
  });

  it("ensures no rendered HTML page contains legacy lampung-insight.pages.dev links and official BPS links stay intact", () => {
    if (!fs.existsSync(outDir)) {
      return;
    }
    const htmlFiles = collectHtmlFiles(outDir);
    expect(htmlFiles.length).toBeGreaterThanOrEqual(50);

    let sawBps = false;
    let sawLampungBps = false;
    for (const file of htmlFiles) {
      const html = fs.readFileSync(file, "utf8");
      expect(html).not.toMatch(/lampung-insight\.pages\.dev/i);
      if (html.includes("https://www.bps.go.id")) sawBps = true;
      if (html.includes("https://lampung.bps.go.id")) sawLampungBps = true;
    }
    expect(sawBps).toBe(true);
    expect(sawLampungBps).toBe(true);

    const metHtml = fs.readFileSync(
      path.join(outDir, "metodologi-nasional", "index.html"),
      "utf8"
    );
    expect(metHtml).not.toContain("Metodologi Studi Regional Lampung");
  });
});
