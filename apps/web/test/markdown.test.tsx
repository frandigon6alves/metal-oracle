import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { blocks, Markdown } from '@/lib/markdown.tsx';

const html = (text: string) => renderToStaticMarkup(<Markdown text={text} />);

describe('Markdown', () => {
  it('splits paragraphs, lists and headings', () => {
    expect(blocks('Intro line\nsame paragraph\n\n- one\n- two\n  wrapped\n1. first\n### Title')).toEqual([
      { kind: 'p', text: 'Intro line same paragraph' },
      { kind: 'ul', items: ['one', 'two wrapped'] },
      { kind: 'ol', items: ['first'] },
      { kind: 'h', text: 'Title' },
    ]);
  });

  it('renders bold, code and http links', () => {
    expect(html('**Sepultura** at `Sala 2`: [setlist.fm](https://www.setlist.fm/x)')).toBe(
      '<p><strong>Sepultura</strong> at <code class="font-mono text-[0.9em] text-link">Sala 2</code>: <a href="https://www.setlist.fm/x" target="_blank" rel="noopener noreferrer">setlist.fm</a></p>',
    );
  });

  it('never renders HTML or script links from model text', () => {
    const out = html('<img src=x onerror=alert(1)> [click](javascript:alert(1))');
    expect(out).not.toContain('<img');
    expect(out).not.toContain('href="javascript');
    expect(out).toContain('&lt;img');
  });
});
