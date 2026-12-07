export const DEFAULT_ANSWER_LIMIT = 500;

/** Browser maxlength counts UTF-16 code units, including spaces and punctuation. */
export function answerLimit(question: string, fieldLimit?: number | null): number {
  const limits = [typeof fieldLimit === "number" && fieldLimit >= 0 ? fieldLimit : undefined];
  const text = question.replace(/[‐‑–—]/g, "-");
  const unit = "char(?:acter)?s?";
  const count = "(\\d[\\d,]*)";
  const patterns = [
    new RegExp(`(?:max(?:imum)?(?: of)?|up to|at most|no more than|within|limit(?:ed)?(?: to| of)?|under|less than)\\s*[:=]?\\s*${count}\\s*-?\\s*${unit}\\b`, "gi"),
    new RegExp(`\\b${unit}\\s*(?:limit|max(?:imum)?)\\s*[:=]?\\s*${count}\\b`, "gi"),
    new RegExp(`\\b${count}\\s*-?\\s*${unit}\\s*(?:limit|max(?:imum)?|or less)\\b`, "gi"),
    new RegExp(`\\b\\d[\\d,]*\\s*(?:-|to)\\s*${count}\\s*${unit}\\b`, "gi"),
    new RegExp(`\\(\\s*${count}\\s*${unit}\\s*\\)`, "gi"),
  ];
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      const n = Number(match[1].replace(/,/g, ""));
      if (Number.isSafeInteger(n)) limits.push(Math.max(0, n - (/^(?:under|less than)\b/i.test(match[0]) ? 1 : 0)));
    }
  }
  const explicit = limits.filter((x): x is number => x !== undefined);
  return explicit.length ? Math.min(...explicit) : DEFAULT_ANSWER_LIMIT;
}
