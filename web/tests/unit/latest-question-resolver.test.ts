import { describe, expect, it } from "vitest";
import {
  buildUnrecognizedMultilineClarification,
  resolveLatestValidQuestion,
} from "@/lib/ai/latest-question-resolver";
import { tryHandleNationalQuery } from "@/lib/ai/national-query-engine";
import { resolveRegionAndIndicator } from "@/lib/ai/region-indicator-resolver";

describe("Latest Valid Question Resolver (Multiline Query Isolation)", () => {
  it("Kasus A: isolates Lampung 2025 query from upper junk and x=87>9, returning 10,00% (not national threshold)", () => {
    const raw = "aku belum makan\nx=87>9\n\nkemiskinan lampung tahun 2025";
    const resolved = resolveLatestValidQuestion(raw);

    expect(resolved.hasValidQuestion).toBe(true);
    expect(resolved.wasIsolated).toBe(true);
    expect(resolved.ignoredBlockCount).toBe(1);
    expect(resolved.effectiveQuery).toBe("kemiskinan lampung tahun 2025");
    expect(resolved.rawMessage).toContain("aku belum makan");
    expect(resolved.rawMessage).toContain("x=87>9");

    const answer = tryHandleNationalQuery(resolved.effectiveQuery);
    expect(answer?.status).toBe("ok");
    expect(answer?.summary).toContain("Lampung");
    expect(answer?.summary).toContain("10,00%");
    expect(answer?.summary).not.toMatch(/di atas 9/i);
  });

  it("handles CRLF line endings identically to LF", () => {
    const raw = "aku belum makan\r\nx=87>9\r\n\r\nkemiskinan lampung tahun 2025";
    const resolved = resolveLatestValidQuestion(raw);
    expect(resolved.hasValidQuestion).toBe(true);
    expect(resolved.effectiveQuery).toBe("kemiskinan lampung tahun 2025");
  });

  it("Kasus B: isolates Kota Bandar Lampung regional query from upper chatter", () => {
    const raw = "tolong abaikan teks sebelumnya\nqwerty 123\n\nberapa kemiskinan Kota Bandar Lampung tahun 2025?";
    const resolved = resolveLatestValidQuestion(raw);
    expect(resolved.hasValidQuestion).toBe(true);
    expect(resolved.wasIsolated).toBe(true);
    expect(resolved.effectiveQuery).toBe("berapa kemiskinan Kota Bandar Lampung tahun 2025?");

    const region = resolveRegionAndIndicator(resolved.effectiveQuery);
    expect(region.status).toBe("resolved");
    if (region.status === "resolved") {
      expect(region.region.bpsCode).toBe("1871");
    }
    // Lampung regency query returns null from national engine so regional Lampung engine handles it
    expect(tryHandleNationalQuery(resolved.effectiveQuery)).toBeNull();
  });

  it("Kasus C: chooses the bottom-most valid question when two valid questions exist", () => {
    const raw = "berapa kemiskinan Jakarta tahun 2025?\n\nberapa kemiskinan Provinsi Lampung tahun 2025?";
    const resolved = resolveLatestValidQuestion(raw);
    expect(resolved.hasValidQuestion).toBe(true);
    expect(resolved.wasIsolated).toBe(true);
    expect(resolved.effectiveQuery).toBe("berapa kemiskinan Provinsi Lampung tahun 2025?");

    const answer = tryHandleNationalQuery(resolved.effectiveQuery);
    expect(answer?.summary).toContain("Lampung");
    expect(answer?.summary).toContain("10,00%");
    expect(answer?.summary).not.toContain("4,28%");
  });

  it("Kasus D: joins a single question split across multiple lines without blank lines", () => {
    const raw = "berapa kemiskinan\nProvinsi Lampung\ntahun 2025?";
    const resolved = resolveLatestValidQuestion(raw);
    expect(resolved.hasValidQuestion).toBe(true);
    expect(resolved.wasIsolated).toBe(false);
    expect(resolved.effectiveQuery).toBe("berapa kemiskinan Provinsi Lampung tahun 2025?");

    const answer = tryHandleNationalQuery(resolved.effectiveQuery);
    expect(answer?.summary).toContain("Lampung");
    expect(answer?.summary).toContain("10,00%");
  });

  it("Kasus E: preserves legitimate national threshold query", () => {
    const raw = "provinsi mana yang memiliki kemiskinan di atas 9% tahun 2025?";
    const resolved = resolveLatestValidQuestion(raw);
    expect(resolved.hasValidQuestion).toBe(true);
    expect(resolved.effectiveQuery).toBe(raw);

    const answer = tryHandleNationalQuery(resolved.effectiveQuery);
    expect(answer?.status).toBe("ok");
    expect(answer?.summary).toMatch(/provinsi/i);
    expect(answer?.summary).toMatch(/9,00%|9%/);
  });

  it("Kasus F: refuses to guess when entire multiline message is irrelevant junk", () => {
    const raw = "aku belum makan\nx=87>9";
    const resolved = resolveLatestValidQuestion(raw);
    expect(resolved.isMultiline).toBe(true);
    expect(resolved.hasValidQuestion).toBe(false);

    const clarification = buildUnrecognizedMultilineClarification();
    expect(clarification.status).toBe("clarification_required");
    expect(clarification.summary.toLowerCase()).toContain("belum ditemukan pertanyaan");
  });

  it("prevents inline equation x=87>9 from triggering national threshold even on a single line", () => {
    const res = tryHandleNationalQuery("x=87>9 kemiskinan lampung tahun 2025");
    expect(res?.status).toBe("ok");
    expect(res?.summary).toContain("Lampung");
    expect(res?.summary).toContain("10,00%");
  });

  it("preserves non-Lampung routing and multi-turn follow-up queries", () => {
    const sby = resolveLatestValidQuestion("haha ngantuk\n\nBerapa kemiskinan Kota Surabaya 2025?");
    expect(sby.effectiveQuery).toBe("Berapa kemiskinan Kota Surabaya 2025?");

    const followUp = resolveLatestValidQuestion("Bagaimana jika menggunakan UHH?");
    expect(followUp.hasValidQuestion).toBe(true);
    expect(followUp.effectiveQuery).toBe("Bagaimana jika menggunakan UHH?");
  });

  it("falls back to upper valid block if trailing block is pure junk", () => {
    const raw = "kemiskinan lampung tahun 2025\n\nasdf qwerty 123";
    const resolved = resolveLatestValidQuestion(raw);
    expect(resolved.hasValidQuestion).toBe(true);
    expect(resolved.wasIsolated).toBe(true);
    expect(resolved.effectiveQuery).toBe("kemiskinan lampung tahun 2025");
  });
});
