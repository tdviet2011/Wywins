export interface MathPart { text: string; math: boolean; display: boolean; source?: string }

/** Older quiz answers sometimes contain an entire LaTeX equation without delimiters. */
function bareEquation(text: string) {
  return !/[^\x20-\x7e\t\r\nα-ωΑ-Ω]/u.test(text)
    && /\\(?:[dt]?frac|sqrt|pi|omega|alpha|beta|sum|int|left|right|cdot|times|log|sin|cos|tan|lim)\b/.test(text);
}

/** Keep prose as text; only the contents of math delimiters go to the equation renderer. */
export function mathParts(text: string): MathPart[] {
  const pattern = /(?<!\\)\$\$([\s\S]+?)(?<!\\)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|(?<![\\$])\$((?:\\.|[^$\\\n])+?)(?<!\\)\$(?!\$)/g;
  const parts: MathPart[] = [];
  let end = 0;
  for (const match of text.matchAll(pattern)) {
    // "$5 và $10" are two prices, not an equation delimited by dollar signs.
    if (match[4] !== undefined && /^\d[\d.,]*\s/u.test(match[4]) && /^\d/.test(text.slice(match.index + match[0].length))) continue;
    if (match.index > end) parts.push({ text: text.slice(end, match.index), math: false, display: false });
    parts.push({ text: match[1] ?? match[2] ?? match[3] ?? match[4], math: true, display: match[1] !== undefined || match[2] !== undefined, source: match[0] });
    end = match.index + match[0].length;
  }
  if (!parts.length && bareEquation(text)) return [{ text, math: true, display: false }];
  if (end < text.length) parts.push({ text: text.slice(end), math: false, display: false });
  return parts;
}

export const hasMath = (text: string) => mathParts(text).some((part) => part.math);
