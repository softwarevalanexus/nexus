import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Sparkles, Database, Send } from "lucide-react";
import { askBusinessQuestion, type BusinessAnswer } from "@/lib/business-ai.functions";

const SUGGESTIONS = [
  "Which resellers should I prioritise this month and why?",
  "Where is franchise royalty revenue at risk?",
  "What are the biggest open support or escalation risks?",
];

function renderMarkdown(md: string) {
  return md.split("\n").map((line, i) => {
    const html = line
      .replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    if (/^\s*[-*]\s+/.test(line)) return <li key={i} className="ml-5 list-disc" dangerouslySetInnerHTML={{ __html: html.replace(/^\s*[-*]\s+/, "") }} />;
    if (/^\s*\d+\.\s+/.test(line)) return <li key={i} className="ml-5 list-decimal" dangerouslySetInnerHTML={{ __html: html.replace(/^\s*\d+\.\s+/, "") }} />;
    if (/^#+\s/.test(line)) return <p key={i} className="mt-3 font-semibold text-foreground" dangerouslySetInnerHTML={{ __html: html.replace(/^#+\s/, "") }} />;
    if (!line.trim()) return <div key={i} className="h-2" />;
    return <p key={i} dangerouslySetInnerHTML={{ __html: html }} />;
  });
}

export function AskInsightsPanel({ defaultScope = "all" }: { defaultScope?: "all" | "reseller" | "franchise" }) {
  const ask = useServerFn(askBusinessQuestion);
  const [question, setQuestion] = useState("");
  const [scope, setScope] = useState(defaultScope);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<BusinessAnswer | null>(null);

  const submit = async (q = question) => {
    if (q.trim().length < 3 || loading) return;
    setQuestion(q);
    setLoading(true);
    setResult(null);
    try {
      setResult(await ask({ data: { question: q, scope } }));
    } catch (e) {
      const msg = e instanceof Error && /unauthor/i.test(e.message) ? "Please sign in to ask questions about live records." : "Something went wrong. Please try again.";
      setResult({ answer: "", sources: [], error: msg });
    } finally {
      setLoading(false);
    }
  };

  return (
    <section data-testid="ask-insights" className="mt-5 bg-card/60 backdrop-blur rounded-2xl border border-border/60 p-5">
      <div className="flex items-center gap-2">
        <Sparkles className="h-4 w-4 text-primary" />
        <h2 className="text-sm font-semibold tracking-wide text-foreground">Ask Vala Insights</h2>
        <span className="ml-auto text-[11px] text-muted-foreground">AI-powered · grounded in live records</span>
      </div>
      <form className="mt-3 flex flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <select
          aria-label="Data scope"
          value={scope}
          onChange={(e) => setScope(e.target.value as typeof scope)}
          className="rounded-lg border border-border bg-background/60 px-2 py-2 text-xs text-foreground"
        >
          <option value="all">All modules</option>
          <option value="reseller">Reseller</option>
          <option value="franchise">Franchise</option>
        </select>
        <input
          aria-label="Business question"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask a business question about your live network…"
          className="flex-1 rounded-lg border border-border bg-background/60 px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        />
        <button type="submit" disabled={loading || question.trim().length < 3}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Ask
        </button>
      </form>
      {!result && !loading && (
        <div className="mt-3 flex flex-wrap gap-2">
          {SUGGESTIONS.map((s) => (
            <button key={s} type="button" onClick={() => void submit(s)}
              className="rounded-full border border-border/70 px-3 py-1 text-[11px] text-muted-foreground hover:text-foreground">
              {s}
            </button>
          ))}
        </div>
      )}
      {loading && <p className="mt-4 text-xs text-muted-foreground">Reading live records and preparing an answer…</p>}
      {result?.error && <p role="alert" className="mt-4 text-sm text-destructive">{result.error}</p>}
      {result?.answer && (
        <div data-testid="ask-insights-answer" className="mt-4 space-y-1 text-sm leading-relaxed text-muted-foreground">
          {renderMarkdown(result.answer)}
        </div>
      )}
      {result && result.sources.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-[10px] text-muted-foreground">
          <Database className="h-3 w-3" />
          {result.sources.map((s) => <span key={s.table} className="rounded bg-muted/40 px-1.5 py-0.5">{s.table} · {s.rows}</span>)}
        </div>
      )}
    </section>
  );
}
