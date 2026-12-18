import type { CareerEntry, ResumeDocument } from '../resumeDocument';

export type DiffOp = 'equal' | 'insert' | 'delete';
export type DiffSegment = { type: DiffOp; text: string };

const TOKEN_RE = /[A-Za-z0-9_+#.-]+|[\u4e00-\u9fff]|\s+|[^\sA-Za-z0-9_\u4e00-\u9fff]/g;
const MAX_LCS_TOKENS = 360;

export function tokenizeBilingual(text: string): string[] {
  return text.match(TOKEN_RE) ?? [];
}

function mergeSegments(segments: DiffSegment[]): DiffSegment[] {
  const merged: DiffSegment[] = [];
  for (const seg of segments) {
    if (!seg.text) continue;
    const prev = merged[merged.length - 1];
    if (prev && prev.type === seg.type) prev.text += seg.text;
    else merged.push({ ...seg });
  }
  return merged;
}

/**
 * Compute inline word/CJK-character diff between source (before) and rewritten (after).
 * Falls back cleanly on extremely long inputs to keep render latency sub-millisecond.
 */
export function computeWordDiff(before: string, after: string): DiffSegment[] {
  if (before === after) return before ? [{ type: 'equal', text: before }] : [];
  const a = tokenizeBilingual(before);
  const b = tokenizeBilingual(after);
  if (!a.length) return after ? [{ type: 'insert', text: after }] : [];
  if (!b.length) return before ? [{ type: 'delete', text: before }] : [];

  // Trim common prefix & suffix first to shrink DP table dramatically.
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start += 1;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA -= 1;
    endB -= 1;
  }

  const prefix = start > 0 ? [{ type: 'equal' as const, text: a.slice(0, start).join('') }] : [];
  const suffix = endA < a.length ? [{ type: 'equal' as const, text: a.slice(endA).join('') }] : [];
  const midA = a.slice(start, endA);
  const midB = b.slice(start, endB);

  if (!midA.length) return mergeSegments([...prefix, { type: 'insert', text: midB.join('') }, ...suffix]);
  if (!midB.length) return mergeSegments([...prefix, { type: 'delete', text: midA.join('') }, ...suffix]);

  if (midA.length > MAX_LCS_TOKENS || midB.length > MAX_LCS_TOKENS) {
    return mergeSegments([
      ...prefix,
      { type: 'delete', text: midA.join('') },
      { type: 'insert', text: midB.join('') },
      ...suffix,
    ]);
  }

  const m = midA.length;
  const n = midB.length;
  const dp: Uint16Array[] = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
  for (let i = m - 1; i >= 0; i -= 1) {
    const row = dp[i];
    const nextRow = dp[i + 1];
    for (let j = n - 1; j >= 0; j -= 1) {
      row[j] = midA[i] === midB[j] ? nextRow[j + 1] + 1 : Math.max(nextRow[j], row[j + 1]);
    }
  }

  const middle: DiffSegment[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (midA[i] === midB[j]) {
      middle.push({ type: 'equal', text: midA[i] });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      middle.push({ type: 'delete', text: midA[i] });
      i += 1;
    } else {
      middle.push({ type: 'insert', text: midB[j] });
      j += 1;
    }
  }
  while (i < m) {
    middle.push({ type: 'delete', text: midA[i] });
    i += 1;
  }
  while (j < n) {
    middle.push({ type: 'insert', text: midB[j] });
    j += 1;
  }

  return mergeSegments([...prefix, ...middle, ...suffix]);
}

function replaceOnce(text: string, target: string, replacement: string): { next: string; changed: boolean } {
  const needle = target.trim();
  if (!needle || !text.includes(needle)) return { next: text, changed: false };
  return { next: text.replace(needle, replacement.trim()), changed: true };
}

function replaceInEntries(
  entries: CareerEntry[],
  target: string,
  replacement: string,
): { next: CareerEntry[]; changed: boolean } {
  let changed = false;
  const next = entries.map((entry) => {
    if (changed) return entry;
    const fields: (keyof CareerEntry)[] = ['description', 'achievements', 'title', 'organization', 'role', 'period', 'degree', 'major'];
    for (const field of fields) {
      const val = entry[field];
      if (typeof val === 'string') {
        const res = replaceOnce(val, target, replacement);
        if (res.changed) {
          changed = true;
          return { ...entry, [field]: res.next };
        }
      }
    }
    if (entry.items.length) {
      const nextItems = entry.items.map((item) => {
        if (changed) return item;
        const res = replaceOnce(item, target, replacement);
        if (res.changed) changed = true;
        return res.next;
      });
      if (changed) return { ...entry, items: nextItems };
    }
    return entry;
  });
  return { next, changed };
}

/**
 * Restore a single rewritten text snippet back to its source quote inside ResumeDocument.
 */
export function restoreSnippetInDocument(
  doc: ResumeDocument,
  rewrittenText: string,
  sourceQuote: string,
): { next: ResumeDocument; restored: boolean } {
  const target = rewrittenText.trim();
  const replacement = sourceQuote.trim();
  if (!target || !replacement || target === replacement) {
    return { next: doc, restored: false };
  }

  // Search career entries first (most rewrites live in experience/projects)
  for (const key of ['experience', 'projects', 'education'] as const) {
    const res = replaceInEntries(doc[key], target, replacement);
    if (res.changed) {
      return { next: { ...doc, [key]: res.next }, restored: true };
    }
  }

  // Search string list sections
  for (const key of ['summary', 'skills', 'certificates'] as const) {
    let changed = false;
    const nextList = doc[key].map((item) => {
      if (changed) return item;
      const res = replaceOnce(item, target, replacement);
      if (res.changed) changed = true;
      return res.next;
    });
    if (changed) {
      return { next: { ...doc, [key]: nextList }, restored: true };
    }
  }

  // Search extras
  let extrasChanged = false;
  const nextExtras = doc.extras.map((sec) => {
    if (extrasChanged) return sec;
    const nextItems = sec.items.map((item) => {
      if (extrasChanged) return item;
      const res = replaceOnce(item, target, replacement);
      if (res.changed) extrasChanged = true;
      return res.next;
    });
    return extrasChanged ? { ...sec, items: nextItems } : sec;
  });
  if (extrasChanged) {
    return { next: { ...doc, extras: nextExtras }, restored: true };
  }

  // Search personal fields
  for (const [k, v] of Object.entries(doc.personal)) {
    if (typeof v === 'string') {
      const res = replaceOnce(v, target, replacement);
      if (res.changed) {
        return {
          next: { ...doc, personal: { ...doc.personal, [k]: res.next } },
          restored: true,
        };
      }
    }
  }

  return { next: doc, restored: false };
}
