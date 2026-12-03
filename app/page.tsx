import { supabase, type Summary } from "@/lib/supabase";
import SummarizeForm from "./summarize-form";

// Always read fresh from Supabase so saved summaries show after a refresh.
export const dynamic = "force-dynamic";

export default async function Home() {
  const { data, error } = await supabase()
    .from("summaries")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(100);

  const summaries = (data ?? []) as Summary[];

  return (
    <main>
      <h1>Article Summarizer</h1>
      <p>Paste an article URL. The server fetches it, summarizes it with an LLM and saves the result to Supabase.</p>

      <SummarizeForm />

      <h2>Saved summaries ({summaries.length})</h2>
      {error && <p style={{ color: "crimson" }}>Couldn&apos;t load summaries: {error.message}</p>}
      {summaries.length === 0 && !error && <p>Nothing yet. Summarize something above.</p>}
      <ul style={{ listStyle: "none", padding: 0 }}>
        {summaries.map((s) => (
          <li key={s.id} style={{ borderTop: "1px solid #ddd", padding: "12px 0" }}>
            <a href={s.url} target="_blank" rel="noreferrer">
              <strong>{s.title || s.url}</strong>
            </a>
            <div style={{ fontSize: 12, color: "#666" }}>
              {new Date(s.created_at).toLocaleString("en-GB", { timeZone: "UTC" })} UTC · {s.model}
            </div>
            <p style={{ margin: "6px 0 0" }}>{s.summary}</p>
          </li>
        ))}
      </ul>
    </main>
  );
}
