import fs from "node:fs";
import path from "node:path";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LampungAiAssistantLoader } from "@/components/ai/LampungAiAssistantLoader";
import { tryHandleNationalQuery } from "@/lib/ai/national-query-engine";
import { resolveRegionAndIndicator } from "@/lib/ai/region-indicator-resolver";

vi.mock("next/dynamic", () => ({
  default: () => {
    return function MockPanel(props: {
      open: boolean;
      messages: readonly { id: string; role: string; content: string; response?: { status: string; mode: string; summary: string } }[];
      onSendMessage: (text: string) => void;
    }) {
      if (!props.open) return null;
      return (
        <div role="dialog">
          <div data-testid="messages">
            {props.messages.map((m) => (
              <div
                key={m.id}
                data-testid={`msg-${m.role}`}
                data-status={m.response?.status ?? ""}
                data-mode={m.response?.mode ?? ""}
              >
                {m.response?.summary ?? m.content}
              </div>
            ))}
          </div>
          <input
            aria-label="Tulis pertanyaan analisis data"
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                props.onSendMessage((e.target as HTMLInputElement).value);
              }
            }}
          />
        </div>
      );
    };
  },
}));

const STABLE_SEARCH_PARAMS = new URLSearchParams();

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useSearchParams: () => STABLE_SEARCH_PARAMS,
}));

const sendAiQuerySpy = vi.fn();

vi.mock("@/lib/ai-client/api-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ai-client/api-client")>();
  return {
    ...actual,
    sendAiQuery: (...args: unknown[]) => sendAiQuerySpy(...args),
  };
});

const regencyDir = path.resolve(process.cwd(), "public/data/regencies");

function makeMockRegencyFetch() {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    const match = url.match(/\/data\/regencies\/(\d{2})\.json$/);
    if (match) {
      const filePath = path.join(regencyDir, `${match[1]}.json`);
      if (fs.existsSync(filePath)) {
        const text = fs.readFileSync(filePath, "utf8");
        return new Response(text, {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
    }
    throw new Error(`Unexpected network fetch in client routing test: ${url}`);
  });
}

async function openAndSend(prompt: string) {
  const input = await screen.findByLabelText(/Tulis pertanyaan analisis data/i);
  fireEvent.change(input, { target: { value: prompt } });
  fireEvent.keyDown(input, { key: "Enter", shiftKey: false });
}

describe("Final Client Routing Regression (LampungAiAssistantLoader)", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    sendAiQuerySpy.mockReset();
    sendAiQuerySpy.mockResolvedValue({
      ok: true,
      providerHeader: "deterministic",
      data: {
        status: "ok",
        capability: "exact_lookup",
        mode: "deterministic_fallback",
        summary: "Lampung API response (Pesawaran 10,93%).",
        keyFindings: [],
        evidence: [],
        provenance: null,
        followUpSuggestions: [],
      },
    });
    globalThis.fetch = makeMockRegencyFetch() as unknown as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("A. Routes 'kemiskinan Hogwarts' and 'di Narnia orang miskinnya banyak gak?' through full loader to clarification with 0 LLM/API calls", async () => {
    render(<LampungAiAssistantLoader />);
    fireEvent.click(screen.getByTestId("ai-assistant-launcher"));

    await openAndSend("kemiskinan Hogwarts");
    await waitFor(() => {
      expect(screen.getByText(/hogwarts.*tidak ditemukan/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/mohon sebutkan nama provinsi atau kabupaten\/kota/i)).toBeInTheDocument();
    expect(screen.queryByText(/10,00%/)).not.toBeInTheDocument();
    expect(screen.queryByText(/10,93%/)).not.toBeInTheDocument();
    expect(sendAiQuerySpy).not.toHaveBeenCalled();

    await openAndSend("di Narnia orang miskinnya banyak gak?");
    await waitFor(() => {
      expect(screen.getByText(/narnia.*tidak ditemukan/i)).toBeInTheDocument();
    });
    expect(screen.queryByText(/10,00%/)).not.toBeInTheDocument();
    expect(screen.queryByText(/10,93%/)).not.toBeInTheDocument();
    expect(sendAiQuerySpy).not.toHaveBeenCalled();
  });

  it("B. Multi-turn isolation: Pesawaran -> Hogwarts (asks clarification, no Pesawaran leak) -> Sleman (6,71%)", async () => {
    render(<LampungAiAssistantLoader />);
    fireEvent.click(screen.getByTestId("ai-assistant-launcher"));

    // Turn 1: Pesawaran
    await openAndSend("berapa kemiskinan Pesawaran?");
    await waitFor(() => {
      expect(screen.getByText(/10,93%/)).toBeInTheDocument();
    });
    const callsAfterTurn1 = sendAiQuerySpy.mock.calls.length;

    // Turn 2: Hogwarts must ask for clarification and NOT leak Pesawaran or call /api/ai
    await openAndSend("kemiskinan Hogwarts");
    await waitFor(() => {
      expect(screen.getByText(/hogwarts.*tidak ditemukan/i)).toBeInTheDocument();
    });
    expect(sendAiQuerySpy.mock.calls.length).toBe(callsAfterTurn1);

    // Verify Turn 2 assistant bubble itself has no Pesawaran/Lampung data
    const allClarifyMatches = screen.getAllByText(/hogwarts.*tidak ditemukan/i);
    const turn2Text = allClarifyMatches[allClarifyMatches.length - 1]?.textContent ?? "";
    expect(turn2Text).not.toMatch(/pesawaran|10,93|10,00/i);

    // Turn 3: Sleman must answer using Sleman data (6,71%) with 0 /api/ai calls
    await openAndSend("kemiskinan Sleman");
    await waitFor(() => {
      expect(screen.getByText(/KAB\. SLEMAN/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/6,71%/)).toBeInTheDocument();
    expect(sendAiQuerySpy.mock.calls.length).toBe(callsAfterTurn1);
  });

  it("C. Lampung exception regression on not_found && !isLampungRegencyQuery(q)", async () => {
    // 1. Unknown region without Lampung mention -> clarification_required
    for (const q of ["kemiskinan Hogwarts", "kemiskinan Kota Atlantis 2025"]) {
      expect(resolveRegionAndIndicator(q).status).toBe("not_found");
      const nat = tryHandleNationalQuery(q);
      expect(nat?.status).toBe("clarification_required");
      expect(nat?.mode).toBe("clarification");
      expect(nat?.summary).not.toMatch(/10,00%|10,93%/);
    }

    // 2. Unknown region WITH Lampung regency mention -> unconditional not_found + clarification_required
    const mixedQueries = [
      "kemiskinan Kota Atlantis dan Pesawaran",
      "bandingkan Pesawaran dengan Hogwarts",
    ];
    for (const q of mixedQueries) {
      const resolved = resolveRegionAndIndicator(q);
      expect(resolved.status, `resolver for "${q}"`).toBe("not_found");
      const nat = tryHandleNationalQuery(q);
      expect(nat?.status, `national engine status for "${q}"`).toBe("clarification_required");
      expect(nat?.mode, `national engine mode for "${q}"`).toBe("clarification");
      expect(nat?.summary).not.toMatch(/pesawaran|10,00%|10,93%/i);
    }

    // Verify both mixed queries through full LampungAiAssistantLoader boundary
    render(<LampungAiAssistantLoader />);
    fireEvent.click(screen.getByTestId("ai-assistant-launcher"));
    for (const q of mixedQueries) {
      await openAndSend(q);
      await waitFor(() => {
        const msgs = screen.getAllByTestId("msg-assistant");
        const last = msgs[msgs.length - 1];
        expect(last?.getAttribute("data-status")).toBe("clarification_required");
        expect(last?.getAttribute("data-mode")).toBe("clarification");
        expect(last?.textContent ?? "").not.toMatch(/pesawaran|10,00%|10,93%/i);
      });
      expect(sendAiQuerySpy).not.toHaveBeenCalled();
    }

    // 3. Valid Pesawaran -> resolves cleanly and hands off to Lampung regional engine (null from national engine)
    const pswRes = resolveRegionAndIndicator("berapa kemiskinan Pesawaran 2025?");
    expect(pswRes.status).toBe("resolved");
    const pswNat = tryHandleNationalQuery("berapa kemiskinan Pesawaran 2025?");
    expect(pswNat).toBeNull();

    // 4. Valid Kota Metro -> resolves cleanly and hands off to Lampung regional engine (null from national engine)
    const mtrRes = resolveRegionAndIndicator("berapa kemiskinan Kota Metro 2025?");
    expect(mtrRes.status).toBe("resolved");
    const mtrNat = tryHandleNationalQuery("berapa kemiskinan Kota Metro 2025?");
    expect(mtrNat).toBeNull();

    // 4b. Valid Lampung comparison (Pesawaran vs Bandar Lampung) -> NOT blocked as not_found
    const cmpRes = resolveRegionAndIndicator("bandingkan Pesawaran dengan Bandar Lampung");
    expect(cmpRes.status).not.toBe("not_found");
    const cmpNat = tryHandleNationalQuery("bandingkan Pesawaran dengan Bandar Lampung");
    expect(cmpNat).toBeNull();

    // 5. National query -> still routed to national engine
    const rankNat = tryHandleNationalQuery("10 provinsi termiskin 2025");
    expect(rankNat?.status).toBe("ok");
    expect(rankNat?.summary.toLowerCase()).toContain("provinsi");
  });
});