import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

const MAX_BYTES = 2_000_000; // stop reading huge pages
const MAX_CHARS = 40_000; // what we send to the LLM
const TIMEOUT_MS = 10_000;

function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 6) {
    const v = ip.toLowerCase();
    if (v.startsWith("::ffff:")) return isPrivateAddress(v.slice(7));
    return v === "::1" || v === "::" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80");
  }
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 10 ||
    a === 127 ||
    a === 0 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127)
  );
}

// Basic SSRF guard: only public http(s) hosts.
async function assertPublicUrl(raw: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new UserError("That doesn't look like a valid URL.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new UserError("Only http(s) URLs are supported.");
  }
  const addresses = await lookup(url.hostname, { all: true }).catch(() => {
    throw new UserError("Couldn't resolve that host.");
  });
  if (addresses.some((a) => isPrivateAddress(a.address))) {
    throw new UserError("That URL points to a private network address.");
  }
  return url;
}

export class UserError extends Error {}

function decodeEntities(s: string): string {
  return s
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));
}

function htmlToText(html: string): { title: string | null; text: string } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeEntities(titleMatch[1]).replace(/\s+/g, " ").trim().slice(0, 500) : null;

  // Prefer <article> or <main> when the page has one.
  const body =
    html.match(/<article[\s\S]*?<\/article>/i)?.[0] ??
    html.match(/<main[\s\S]*?<\/main>/i)?.[0] ??
    html;

  const text = decodeEntities(
    body
      .replace(/<(script|style|noscript|svg|nav|footer|header|form|iframe)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<br\s*\/?>|<\/(p|div|h[1-6]|li|tr)>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
  )
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n\n")
    .trim();

  return { title, text: text.slice(0, MAX_CHARS) };
}

export async function fetchArticle(raw: string): Promise<{ url: string; title: string | null; text: string }> {
  const url = await assertPublicUrl(raw.trim());

  const res = await fetch(url, {
    redirect: "follow",
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: {
      "User-Agent": "Mozilla/5.0 (compatible; ArticleSummarizer/1.0)",
      Accept: "text/html,application/xhtml+xml,text/plain;q=0.9",
    },
  }).catch((e: unknown) => {
    throw new UserError(e instanceof Error && e.name === "TimeoutError" ? "The page took too long to load." : "Couldn't fetch that page.");
  });

  if (!res.ok) throw new UserError(`The page returned HTTP ${res.status}.`);
  const type = res.headers.get("content-type") ?? "";
  if (!/text\/html|text\/plain|xhtml/.test(type)) throw new UserError(`Unsupported content type: ${type || "unknown"}.`);

  // Read with a size cap.
  const reader = res.body!.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.byteLength;
  }
  reader.cancel().catch(() => {});
  const html = new TextDecoder().decode(Buffer.concat(chunks));

  const { title, text } = type.includes("text/plain") ? { title: null, text: html.slice(0, MAX_CHARS) } : htmlToText(html);
  if (text.length < 200) throw new UserError("Couldn't find enough readable text on that page.");

  return { url: url.toString(), title, text };
}
