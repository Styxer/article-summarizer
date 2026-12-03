"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

// The only client-side code: posts the URL to our own API route, then re-renders
// the server component list. No keys or third-party calls in the browser.
export default function SummarizeForm() {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/summarize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? `Request failed (${res.status})`);
      setUrl("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} style={{ display: "flex", gap: 8, margin: "16px 0" }}>
      <input
        type="url"
        required
        placeholder="https://example.com/some-article"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        style={{ flex: 1, padding: 8 }}
        disabled={busy}
      />
      <button type="submit" disabled={busy} style={{ padding: "8px 16px" }}>
        {busy ? "Summarizing…" : "Summarize"}
      </button>
      {error && <p style={{ color: "crimson", margin: 0, alignSelf: "center" }}>{error}</p>}
    </form>
  );
}
