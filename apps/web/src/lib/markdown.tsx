import type { ReactNode } from 'react';

/**
 * The small part of Markdown the model writes: paragraphs, bullet and numbered lists, headings,
 * **bold**, `code` and [links](https://…). Builds React nodes, so model text can never inject HTML.
 */
export function Markdown({ text }: { text: string }): ReactNode {
  return <>{blocks(text).map((b, i) => renderBlock(b, i))}</>;
}

type Block = { kind: 'p' | 'h'; text: string } | { kind: 'ul' | 'ol'; items: string[] };

const BULLET = /^\s*[-*•]\s+/;
const NUMBERED = /^\s*\d+[.)]\s+/;
const HEADING = /^\s*#{1,6}\s+/;

export function blocks(text: string): Block[] {
  const out: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) out.push({ kind: 'p', text: para.join(' ') });
    para = [];
  };
  for (const line of text.split('\n')) {
    const list = BULLET.test(line) ? 'ul' : NUMBERED.test(line) ? 'ol' : null;
    if (list) {
      flush();
      const item = line.replace(list === 'ul' ? BULLET : NUMBERED, '');
      const last = out.at(-1);
      if (last && last.kind === list) last.items.push(item);
      else out.push({ kind: list, items: [item] });
    } else if (HEADING.test(line)) {
      flush();
      out.push({ kind: 'h', text: line.replace(HEADING, '') });
    } else if (line.trim() === '') {
      flush();
    } else {
      // A wrapped line right after a list item continues that item.
      const last = out.at(-1);
      if (para.length === 0 && last && (last.kind === 'ul' || last.kind === 'ol') && /^\s{2,}/.test(line)) {
        last.items[last.items.length - 1] += ` ${line.trim()}`;
      } else {
        para.push(line.trim());
      }
    }
  }
  flush();
  return out;
}

function renderBlock(b: Block, key: number): ReactNode {
  switch (b.kind) {
    case 'p':
      return <p key={key}>{inline(b.text)}</p>;
    case 'h':
      return (
        <p key={key} className="font-semibold">
          {inline(b.text)}
        </p>
      );
    case 'ul':
    case 'ol': {
      const List = b.kind;
      return (
        <List key={key} className={b.kind === 'ul' ? 'list-disc pl-6' : 'list-decimal pl-6'}>
          {b.items.map((item, i) => (
            <li key={i}>{inline(item)}</li>
          ))}
        </List>
      );
    }
  }
}

const INLINE = /\*\*(.+?)\*\*|`([^`]+)`|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;

export function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const [, bold, code, label, url] = m;
    if (bold !== undefined) out.push(<strong key={m.index}>{inline(bold)}</strong>);
    else if (code !== undefined)
      out.push(
        <code key={m.index} className="font-mono text-[0.9em] text-link">
          {code}
        </code>,
      );
    else
      out.push(
        <a key={m.index} href={url} target="_blank" rel="noopener noreferrer">
          {label}
        </a>,
      );
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
