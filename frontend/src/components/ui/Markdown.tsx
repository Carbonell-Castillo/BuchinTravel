import { Fragment } from "react";
import { cn } from "@/lib/format";

/**
 * Markdown mínimo y seguro para las respuestas de Claude: títulos, listas,
 * negritas, cursivas, código y enlaces. Genera elementos React (nunca HTML
 * crudo), así que el texto del modelo no puede inyectar código.
 */
function inline(text: string, keyBase: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\((https?:\/\/[^\s)]+)\)|\*[^*\s][^*]*\*|_[^_\s][^_]*_)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0];
    const k = `${keyBase}-${i++}`;
    if (t.startsWith("**")) out.push(<strong key={k} className="font-bold text-ink-900">{t.slice(2, -2)}</strong>);
    else if (t.startsWith("`")) out.push(<code key={k} className="rounded bg-ink-900/5 px-1 py-0.5 font-mono text-[0.9em]">{t.slice(1, -1)}</code>);
    else if (t.startsWith("[")) {
      const label = t.slice(1, t.indexOf("]"));
      out.push(
        <a key={k} href={m[2]} target="_blank" rel="noreferrer noopener" className="font-semibold text-brand-600 underline decoration-brand-200 underline-offset-2 hover:decoration-brand-500">
          {label}
        </a>
      );
    } else out.push(<em key={k}>{t.slice(1, -1)}</em>);
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

type Block = { type: "h"; level: number; text: string } | { type: "ul" | "ol"; items: string[] } | { type: "p"; lines: string[] } | { type: "hr" };

function parse(src: string): Block[] {
  const blocks: Block[] = [];
  const lines = src.replace(/\r\n/g, "\n").split("\n");
  let para: string[] = [];
  const flush = () => {
    if (para.length) blocks.push({ type: "p", lines: para });
    para = [];
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    const h = line.match(/^(#{1,4})\s+(.*)$/);
    const ul = line.match(/^\s*[-*•]\s+(.*)$/);
    const ol = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (!line.trim()) {
      flush();
    } else if (/^-{3,}$/.test(line.trim())) {
      flush();
      blocks.push({ type: "hr" });
    } else if (h) {
      flush();
      blocks.push({ type: "h", level: h[1].length, text: h[2] });
    } else if (ul || ol) {
      flush();
      const type = ul ? "ul" : "ol";
      const prev = blocks[blocks.length - 1];
      const text = (ul ?? ol)![1];
      if (prev && prev.type === type) prev.items.push(text);
      else blocks.push({ type, items: [text] });
    } else {
      para.push(line);
    }
  }
  flush();
  return blocks;
}

export function Markdown({ text, className }: { text: string; className?: string }) {
  const blocks = parse(text);
  return (
    <div className={cn("flex flex-col gap-2.5 text-[15px] leading-relaxed text-ink-700", className)}>
      {blocks.map((b, i) => {
        const k = `b${i}`;
        switch (b.type) {
          case "h":
            return (
              <p key={k} className={cn("font-display font-bold text-ink-900", b.level <= 2 ? "text-lg" : "text-base")}>
                {inline(b.text, k)}
              </p>
            );
          case "ul":
            return (
              <ul key={k} className="flex flex-col gap-1 pl-1">
                {b.items.map((it, j) => (
                  <li key={j} className="flex gap-2">
                    <span className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-brand-400" />
                    <span>{inline(it, `${k}-${j}`)}</span>
                  </li>
                ))}
              </ul>
            );
          case "ol":
            return (
              <ol key={k} className="flex flex-col gap-1 pl-1">
                {b.items.map((it, j) => (
                  <li key={j} className="flex gap-2">
                    <span className="shrink-0 font-bold text-brand-600">{j + 1}.</span>
                    <span>{inline(it, `${k}-${j}`)}</span>
                  </li>
                ))}
              </ol>
            );
          case "hr":
            return <hr key={k} className="border-ink-900/10" />;
          default:
            return (
              <p key={k}>
                {b.lines.map((l, j) => (
                  <Fragment key={j}>
                    {j ? <br /> : null}
                    {inline(l, `${k}-${j}`)}
                  </Fragment>
                ))}
              </p>
            );
        }
      })}
    </div>
  );
}
