import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const TABLES = [
  "resellers", "reseller_applications", "reseller_payouts", "reseller_tickets", "reseller_compliance",
  "franchises", "franchise_applications", "franchise_royalties", "franchise_territories",
  "franchise_escalations", "franchise_staff",
] as const;

const Input = z.object({
  question: z.string().trim().min(3).max(1000),
  scope: z.enum(["all", "reseller", "franchise"]).default("all"),
});

export type BusinessAnswer = {
  answer: string;
  sources: { table: string; rows: number }[];
  error?: string;
};

const INSTRUCTIONS = `You are Vala Insights, a business analyst for Software Vala founders and managers.
Answer ONLY from the live records provided in the user message (JSON per table; money fields ending in _cents are in cents — convert to dollars).
Rules:
- Never invent numbers, names or records. If the data cannot answer the question, say exactly what is missing.
- Cite specific records (codes / names) and figures behind every claim.
- Format in Markdown with these sections: **Answer** (2-4 sentences), **Evidence** (bullets with figures), **Next steps** (3-5 numbered, practical, owner-oriented actions referencing the relevant manager e.g. Reseller Manager → Commissions).
- Keep it under 300 words.`;

export const askBusinessQuestion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => Input.parse(d))
  .handler(async ({ data, context }): Promise<BusinessAnswer> => {
    const key = process.env.LOVABLE_API_KEY;
    if (!key) return { answer: "", sources: [], error: "AI is not configured for this app." };

    const tables = TABLES.filter((t) => data.scope === "all" || t.startsWith(data.scope));
    const snapshot: Record<string, unknown[]> = {};
    const sources: BusinessAnswer["sources"] = [];
    for (const t of tables) {
      const { data: rows, error } = await context.supabase.from(t).select("*").limit(200);
      if (error) { console.error("business-ai read", t, error.message); continue; }
      snapshot[t] = rows ?? [];
      sources.push({ table: t, rows: rows?.length ?? 0 });
    }
    if (sources.every((s) => s.rows === 0)) {
      return { answer: "", sources, error: "No live records are visible to your account yet." };
    }

    const { createOpenAI } = await import("@ai-sdk/openai");
    const { streamText } = await import("ai");
    const { createLovableAiGatewayRunIdFetch } = await import("./ai/run-id.server");
    const runIdFetch = createLovableAiGatewayRunIdFetch();
    const provider = createOpenAI({
      baseURL: "https://ai.gateway.lovable.dev/v1",
      apiKey: key,
      headers: { "Lovable-API-Key": key, "X-Lovable-AIG-SDK": "vercel-ai-sdk" },
      fetch: runIdFetch.fetch,
    });

    try {
      let streamError: unknown;
      const result = streamText({
        model: provider.responses("openai/gpt-6.1-sol"),
        instructions: INSTRUCTIONS,
        messages: [{
          role: "user",
          content: `Question: ${data.question}\n\nLive records (as of ${new Date().toISOString()}):\n${JSON.stringify(snapshot)}`,
        }],
        maxRetries: 0,
        onError: ({ error }) => { streamError = error; },
        providerOptions: {
          openai: {
            forceReasoning: true,
            reasoningEffort: "low",
            reasoningSummary: "auto",
            store: false,
            include: ["reasoning.encrypted_content"],
          },
        },
      } as Parameters<typeof streamText>[0]);
      const text = (await result.text).trim();
      if (streamError) throw streamError;
      if (!text) return { answer: "", sources, error: "The AI returned no answer. Try rephrasing your question." };
      return { answer: text, sources };
    } catch (e) {
      const status = (e as { statusCode?: number })?.statusCode;
      console.error("business-ai gateway", status, e instanceof Error ? e.message : e);
      if (status === 429) return { answer: "", sources, error: "Too many requests right now. Please wait a moment and try again." };
      if (status === 402) return { answer: "", sources, error: "AI credits are used up. Add credits in workspace billing to continue." };
      if (status === 403) return { answer: "", sources, error: "AI access is blocked for this workspace. A workspace admin needs to review AI settings." };
      return { answer: "", sources, error: "The AI service could not answer right now." };
    }
  });
