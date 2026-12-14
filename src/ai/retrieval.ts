export type Chunk = { path: string; heading: string; text: string };

export type RetrievalIndex = {
  chunks: Chunk[];
  tf: Map<string, number>[];
  lengths: number[];
  avgLength: number;
  df: Map<string, number>;
  n: number;
};

const HEADING_RE = /^#{1,6}\s+(.*)$/;
const K1 = 1.5;
const B = 0.75;

export function tokenize(text: string): string[] {
  const tokens: string[] = [];
  for (const token of text.normalize("NFC").toLowerCase().match(/[\p{L}\p{N}\p{M}]+/gu) ?? []) {
    tokens.push(token);
    if (!/^[\p{Script=Latin}\p{M}\p{N}]+$/u.test(token)) continue;
    const folded = token.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d");
    if (folded !== token) tokens.push(folded);
  }
  return tokens;
}

function splitToSize(text: string, maxChars: number): string[] {
  const trimmed = text.trim();
  if (trimmed.length <= maxChars) return trimmed ? [trimmed] : [];
  const parts: string[] = [];
  let current = "";
  for (const para of trimmed.split(/\n{2,}/)) {
    const candidate = current ? `${current}\n\n${para}` : para;
    if (candidate.length <= maxChars) {
      current = candidate;
      continue;
    }
    if (current) parts.push(current);
    if (para.length <= maxChars) {
      current = para;
    } else {
      for (let i = 0; i < para.length; i += maxChars) {
        parts.push(para.slice(i, i + maxChars));
      }
      current = "";
    }
  }
  if (current) parts.push(current);
  return parts;
}

export function chunkDocument(
  path: string,
  text: string,
  maxChars = 1500,
): Chunk[] {
  const sections: { heading: string; lines: string[] }[] = [
    { heading: "", lines: [] },
  ];
  for (const line of text.split("\n")) {
    const match = HEADING_RE.exec(line);
    if (match) {
      sections.push({ heading: match[1].trim(), lines: [] });
    } else {
      sections[sections.length - 1].lines.push(line);
    }
  }

  const chunks: Chunk[] = [];
  for (const section of sections) {
    const body = section.lines.join("\n");
    for (const piece of splitToSize(body, maxChars)) {
      chunks.push({ path, heading: section.heading, text: piece });
    }
  }
  return chunks;
}

function noteName(path: string): string {
  return (path.split(/[\\/]/).pop() ?? "").replace(/\.(md|markdown|txt)$/i, "");
}

export function buildIndex(chunks: Chunk[]): RetrievalIndex {
  const tf: Map<string, number>[] = [];
  const lengths: number[] = [];
  const df = new Map<string, number>();

  for (const chunk of chunks) {
    // A chunk is found by its note's name and section heading too, not only its body.
    const tokens = tokenize(`${noteName(chunk.path)}\n${chunk.heading}\n${chunk.text}`);
    const counts = new Map<string, number>();
    for (const token of tokens) {
      counts.set(token, (counts.get(token) ?? 0) + 1);
    }
    tf.push(counts);
    lengths.push(tokens.length);
    for (const term of counts.keys()) {
      df.set(term, (df.get(term) ?? 0) + 1);
    }
  }

  const total = lengths.reduce((sum, length) => sum + length, 0);
  return {
    chunks,
    tf,
    lengths,
    avgLength: chunks.length ? total / chunks.length : 0,
    df,
    n: chunks.length,
  };
}

// Common English words that say nothing about which note a question is about. They are
// dropped from the query only (the index keeps them), unless nothing else is left.
const QUERY_STOP_WORDS = new Set(("a about above after again all am an and any are as at be because been before being " +
  "below between both but by can could did do does doing down during each few for from further had has have having he " +
  "her here hers him his how i if in into is it its just me more most my no nor not now of off on once only or other " +
  "our ours out over own same she should so some such than that the their theirs them then there these they this those " +
  "through to too under until up very was we were what when where which while who whom why will with would you your " +
  "yours tell show give please answer explain describe").split(" "));

export function queryTerms(query: string): Set<string> {
  const all = tokenize(query);
  const kept = all.filter((term) => !QUERY_STOP_WORDS.has(term));
  return new Set(kept.length ? kept : all);
}

export function retrieveScored(
  index: RetrievalIndex,
  query: string,
  k: number,
  excludePath?: string,
  withinFolder?: string,
): { chunk: Chunk; score: number }[] {
  if (index.n === 0) return [];
  const within = withinFolder ? withinFolder.replace(/\\/g, "/").replace(/\/+$/, "") + "/" : null;
  const terms = queryTerms(query);
  const scored: { i: number; score: number }[] = [];

  for (let i = 0; i < index.n; i += 1) {
    if (excludePath && index.chunks[i].path === excludePath) continue;
    if (within && !index.chunks[i].path.replace(/\\/g, "/").startsWith(within)) continue;
    const counts = index.tf[i];
    const len = index.lengths[i];
    let score = 0;
    for (const term of terms) {
      const f = counts.get(term);
      if (!f) continue;
      const nq = index.df.get(term) ?? 0;
      const idf = Math.log(1 + (index.n - nq + 0.5) / (nq + 0.5));
      const denom = f + K1 * (1 - B + (B * len) / (index.avgLength || 1));
      score += idf * ((f * (K1 + 1)) / denom);
    }
    if (score > 0) scored.push({ i, score });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, Math.max(0, k)).map((hit) => ({ chunk: index.chunks[hit.i], score: hit.score }));
}

export function retrieve(
  index: RetrievalIndex,
  query: string,
  k: number,
  excludePath?: string,
): Chunk[] {
  return retrieveScored(index, query, k, excludePath).map((hit) => hit.chunk);
}
