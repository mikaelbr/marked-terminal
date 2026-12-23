import { describe, expect, it, vi } from 'vitest';
import type { TerminalRendererOptions } from '../src/index.ts';
import { plainOptions, render, stripTermEsc } from './helpers.ts';

const tableOptions: TerminalRendererOptions = {
  ...plainOptions,
  tableOptions: { chars: { top: '@@@@TABLE@@@@@' } }
};

const reflowOptions: TerminalRendererOptions = {
  reflowText: true,
  showSectionPrefix: false,
  width: 10
};

describe('Renderer', () => {
  const markup = (str: string, gfm = false) =>
    stripTermEsc(render(str, reflowOptions, { gfm }));
  // Lists are reflowed too, so give them room to test structure only
  const listMarkup = (str: string) =>
    stripTermEsc(render(str, { ...reflowOptions, width: 40 }, { gfm: false }));

  it('should render links', () => {
    expect(render('[Google](http://google.com)', plainOptions).trim()).toBe(
      'Google (http://google.com)'
    );
  });

  it('should pass on options to table', () => {
    const text =
      '| Lorem | Ipsum | Sit amet     | Dolar  |\n' +
      '|------|------|----------|----------|\n' +
      '| Row 1  | Value    | Value  | Value |\n' +
      '| Row 2  | Value    | Value  | Value |\n' +
      '| Row 3  | Value    | Value  | Value |\n' +
      '| Row 4  | Value    | Value  | Value |';

    expect(render(text, tableOptions)).toContain('@@@@TABLE@@@@@');
  });

  it('should not show link href twice if link and url is equal', () => {
    for (const text of ['http://google.com', 'http://google.com/?a=b&c=d']) {
      expect(render(text, plainOptions).trim()).toBe(text);
    }
  });

  it('should render html as html', () => {
    const html = '<strong>foo</strong>';
    expect(render(html, plainOptions).trim()).toBe(html);
  });

  it('should not escape entities', () => {
    const text =
      '# This < is "foo". it\'s a & string\n' +
      '> This < is "foo". it\'s a & string\n\n' +
      'This < is **"foo"**. it\'s a & string\n' +
      'This < is "foo". it\'s a & string';

    const expected =
      '# This < is "foo". it\'s a & string\n\n' +
      '    This < is "foo". it\'s a & string\n\n' +
      'This < is "foo". it\'s a & string\n' +
      'This < is "foo". it\'s a & string';
    expect(render(text, plainOptions).trim()).toBe(expected);
  });

  it('should not change code blocks inside list items', () => {
    const code = 'a :heart: &lt; &amp;';
    expect(
      render(`- x\n\n  \`\`\`\n  ${code}\n  \`\`\``, plainOptions)
    ).toContain(code);
    expect(
      render(`- x\n  \`\`\`\n  ${code}\n  \`\`\``, plainOptions)
    ).toContain(code);
  });

  it('should not translate emojis inside codespans in loose list items', () => {
    expect(render('- x\n\n  Some `:+1:`', plainOptions)).toContain(':+1:');
  });

  it('should unescape entities only once', () => {
    expect(render('a &amp;lt; b', plainOptions).trim()).toBe('a &lt; b');
    expect(render('a \\&lt; b', plainOptions).trim()).toBe('a &lt; b');
  });

  it('should unescape entities in links and images', () => {
    expect(render('[x](http://x.com/?a=b&amp;c=d)', plainOptions).trim()).toBe(
      'x (http://x.com/?a=b&c=d)'
    );
    expect(
      render('![a &amp; b](c&amp;d "e &amp; f")', plainOptions).trim()
    ).toBe('![a & b – e & f](c&d)');
  });

  it('should not unescape entities inside codespans', () => {
    expect(render('Write `&lt;` for &lt;', plainOptions).trim()).toBe(
      'Write &lt; for <'
    );
    expect(render('`<\n&lt;`', plainOptions).trim()).toBe('< &lt;');
    expect(render('- x\n\n  `&lt;`', plainOptions)).toContain('&lt;');
    expect(render('| `&lt;` |\n|---|\n| `&gt;` |', plainOptions)).toMatch(
      /&lt;.*&gt;/s
    );
  });

  it('should not translate emojis inside codespans', () => {
    expect(render('Some `:+1:`', plainOptions)).toContain(':+1:');
  });

  it('should translate emojis', () => {
    expect(render('Some :+1:', plainOptions)).not.toContain(':+1');
  });

  it('should show default if not supported emojis', () => {
    expect(render('Some :someundefined:', plainOptions)).toContain(
      ':someundefined:'
    );
  });

  it('should not escape entities in tables', () => {
    const text =
      'Usage | Syntax\r\n' +
      '------|-------\r\n' +
      'General |`$ shell <CommandParam>`';

    expect(render(text, plainOptions)).toContain('<CommandParam>');
  });

  it('should render inline content in table headers like in cells', () => {
    const text =
      '| `a:b` | x &amp; y | :heart: |\n|---|---|---|\n| `a:b` | x &amp; y | :heart: |';
    const rows = render(text)
      .split('\n')
      .filter((line) => line.includes('│'))
      .map((line) => stripTermEsc(line));
    expect(rows).toHaveLength(2);
    expect(rows[0]).toContain('a:b');
    expect(rows[0]).toContain('x & y');
    expect(rows[0]).toBe(rows[1]);
  });

  it('should reflow tables to fit within width', () => {
    const text =
      'Usage | Syntax\n------|-------\nGeneral |`$ shell <CommandParam>`';
    const result = stripTermEsc(
      render(text, { ...reflowOptions, width: 20 }, { gfm: true })
    );
    expect(result).toBe(
      '┌────────┬────────┐\n' +
        '│ Usage  │ Syntax │\n' +
        '├────────┼────────┤\n' +
        '│ Gener… │ $      │\n' +
        '│        │ shell  │\n' +
        '│        │ <Comm… │\n' +
        '└────────┴────────┘\n\n'
    );
    for (const line of result.split('\n')) {
      expect(line.length).toBeLessThanOrEqual(20);
    }
  });

  it('should not stretch tables that already fit when reflowing', () => {
    const result = stripTermEsc(
      render(
        'a | b\n--|--\n1 | 2',
        { ...reflowOptions, width: 20 },
        { gfm: true }
      )
    );
    expect(result).toBe(
      '┌───┬───┐\n│ a │ b │\n├───┼───┤\n│ 1 │ 2 │\n└───┴───┘\n\n'
    );
  });

  it('should respect user colWidths when reflowing tables', () => {
    const text = 'Usage | Syntax\n------|-------\nGeneral | Value';
    const result = stripTermEsc(
      render(
        text,
        { ...reflowOptions, tableOptions: { colWidths: [12, 12] } },
        { gfm: true }
      )
    );
    expect(result.split('\n')[0]).toBe('┌────────────┬────────────┐');
  });

  it('should reflow paragraph and split words that are too long (one break)', () => {
    expect(markup('Now is the time: 01234567890\n')).toBe(
      'Now is the\ntime: 0123\n4567890\n\n'
    );
  });

  it('should reflow paragraph and split words that are too long (two breaks)', () => {
    expect(markup('Now is the time: http://timeanddate.com\n')).toBe(
      'Now is the\ntime: http\n://timeand\ndate.com\n\n'
    );
  });

  it('should reflow paragraph', () => {
    expect(markup('Now is the time\n')).toBe('Now is the\ntime\n\n');
  });

  it('should nuke section header', () => {
    expect(markup('# Contents\n')).toBe('Contents\n\n');
  });

  it('should reflow and nuke section header', () => {
    expect(markup('# Now is the time\n')).toBe('Now is the\ntime\n\n');
  });

  it('should preserve line breaks (gfm)', () => {
    expect(markup('Now  \nis    \nthe<br />time\n', true)).toBe(
      'Now\nis\nthe\ntime\n\n'
    );
  });

  it('should end and restart default styles at a hard line break', () => {
    vi.stubEnv('FORCE_COLOR', '1');
    const bold = (str: string) => `\u001b[1m${str}\u001b[22m`;
    const reset = (str: string) => `\u001b[0m${str}\u001b[0m`;
    expect(render('* **a  \n  b**', { reflowText: true })).toBe(
      `* ${reset(bold('a'))}\n  ${reset(bold('b'))}\n\n`
    );
    expect(render('a  \nb', { reflowText: true })).toBe(`${reset('a\nb')}\n\n`);
    vi.unstubAllEnvs();
  });

  it('should preserve line breaks in emphasis', () => {
    expect(markup('*a  \nb  \nc*')).toBe('a\nb\nc\n\n');
  });

  it('should not add line breaks in emphasis without a hard break', () => {
    const text = '*a\nb* c';
    expect(markup(text)).toBe('a b c\n\n');
    expect(stripTermEsc(render(text, plainOptions))).toBe('a\nb c\n\n');
  });

  it('should break lines in list items that are not reflowed', () => {
    expect(markup('* a  \n  b  \n  c\n  > q')).toBe(
      '* a\n  b\n  c\n      q\n\n'
    );
  });

  it('should render ordered and unordered list with same newlines', () => {
    expect(listMarkup('* ul item\n* ul item')).toBe('* ul item\n* ul item\n\n');
    expect(listMarkup('1. ol item\n2. ol item')).toBe(
      '1. ol item\n2. ol item\n\n'
    );
  });

  it('should render nested lists', () => {
    expect(listMarkup('* ul item\n    * ul item')).toBe(
      '* ul item\n    * ul item\n\n'
    );
    expect(listMarkup('1. ol item\n    1. ol item')).toBe(
      '1. ol item\n    1. ol item\n\n'
    );
    expect(listMarkup('1. ol item\n    * ul item')).toBe(
      '1. ol item\n    * ul item\n\n'
    );
    expect(listMarkup('* ul item\n    1. ol item')).toBe(
      '* ul item\n    1. ol item\n\n'
    );
  });

  it('should render task items', () => {
    expect(listMarkup('* [ ] task item\n* [X] task item')).toBe(
      '* [ ] task item\n* [X] task item\n\n'
    );
  });
});
