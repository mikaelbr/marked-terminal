import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TerminalRendererOptions } from '../src/index.ts';
import { plainOptions, render, stripTermEsc } from './helpers.ts';

// https://github.com/mikaelbr/marked-terminal/issues/272
const reflowOptions: TerminalRendererOptions = {
  ...plainOptions,
  reflowText: true,
  width: 30
};

const markup = (str: string) => stripTermEsc(render(str, reflowOptions));

describe('Reflow text in lists', () => {
  it('should reflow unordered list items with a hanging indent', () => {
    expect(markup('* A single unordered line that continues here')).toBe(
      '* A single unordered line that\n  continues here\n\n'
    );
  });

  it('should reflow ordered list items with a hanging indent', () => {
    expect(markup('1. A single ordered line that continues here')).toBe(
      '1. A single ordered line that\n   continues here\n\n'
    );
  });

  it('should reflow loose list items within width', () => {
    expect(
      markup('* A single unordered line that continues here\n\n* second')
    ).toBe('* A single unordered line that\n  continues here\n* second\n\n');
  });

  it('should reflow nested list items with a hanging indent', () => {
    expect(
      markup(
        '* outer item with quite long text here\n    * nested item with quite long text here'
      )
    ).toBe(
      '* outer item with quite long\n  text here\n' +
        '    * nested item with quite\n      long text here\n\n'
    );
  });
});

describe('Styles that wrap in lists', () => {
  const ESC = '\u001b[';
  const underline = (str: string) => `${ESC}4m${str}${ESC}24m`;
  const red = (str: string) => `${ESC}38;5;9m${str}${ESC}39m`;
  const options = { ...reflowOptions, width: 20, strong: underline, em: red };

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('should start a style on the line of its first word', () => {
    expect(render('* See this long **underlined** word', options)).toBe(
      `* See this long \n  ${underline('underlined')} word\n\n`
    );
  });

  it('should not style the indentation when a style wraps', () => {
    expect(render('* See **some words that wrap** here', options)).toBe(
      `* See ${underline('some words')}\n  ${underline('that wrap')} here\n\n`
    );
  });

  it('should wrap nested styles', () => {
    expect(render('* See **some *words that* wrap** here', options)).toBe(
      `* See ${underline(`some ${red('words')}`)}\n` +
        `  ${underline(`${red('that')} wrap`)} here\n\n`
    );
  });

  it('should end a style at a hard line break', () => {
    expect(render('* See **some  \n  words** here', options)).toBe(
      `* See ${underline('some')}\n  ${underline('words')} here\n\n`
    );
  });

  it('should start a hyperlink on the line of its first word', () => {
    expect(
      render('* See this long [hyperlinks](http://x.y) word', {
        ...options,
        hyperlinks: true,
        href: underline
      })
    ).toBe(
      '* See this long \n' +
        `  \u001b]8;;http://x.y\u0007${underline('hyperlinks')}\u001b]8;;\u0007 word\n\n`
    );
  });

  it('should keep the style of all lines with the default styles', () => {
    vi.stubEnv('FORCE_COLOR', '1');
    const bold = (str: string) => `${ESC}1m${str}${ESC}22m`;
    const reset = (str: string) => `${ESC}0m${str}${ESC}0m`;
    expect(
      render('* See **some words that wrap** here', {
        reflowText: true,
        width: 20
      })
    ).toBe(
      `* ${reset(`See ${bold('some words')}`)}\n` +
        `  ${reset(`${bold('that wrap')} here`)}\n\n`
    );
  });
});

describe('Ordered list numbering', () => {
  const plain = (str: string) => stripTermEsc(render(str, plainOptions));

  it('should align item text to the widest number', () => {
    const items = Array.from({ length: 10 }, (_, i) => `${i + 1}. item`);
    const lines = plain(items.join('\n')).split('\n');
    expect(lines[0]).toBe('1.  item');
    expect(lines[9]).toBe('10. item');
  });

  it('should align wrapped text to the widest number', () => {
    const items = Array.from({ length: 10 }, (_, i) => `${i + 1}. item`);
    items[0] = '1. A single ordered line that continues here';
    expect(markup(items.join('\n')).split('\n').slice(0, 2)).toEqual([
      '1.  A single ordered line that',
      '    continues here'
    ]);
  });

  it('should not count nested list items', () => {
    expect(plain('1. a\n    1. b\n    2. c\n2. d')).toBe(
      '1. a\n    1. b\n    2. c\n2. d\n\n'
    );
  });
});

// https://github.com/mikaelbr/marked-terminal/issues/388
describe('Ordered list start', () => {
  const plain = (str: string) => stripTermEsc(render(str, plainOptions));

  it('should start numbering at the list start', () => {
    expect(plain('3. three\n4. four')).toBe('3. three\n4. four\n\n');
  });

  it('should start numbering at zero', () => {
    expect(plain('0. zero\n1. one')).toBe('0. zero\n1. one\n\n');
  });

  it('should align item text to the widest number from the start', () => {
    expect(plain('9. nine\n10. ten')).toBe('9.  nine\n10. ten\n\n');
  });
});

// https://github.com/mikaelbr/marked-terminal/issues/388
describe('Blocks in tight list items', () => {
  const plain = (str: string) => stripTermEsc(render(str, plainOptions));

  it('should put a code block on its own line', () => {
    expect(plain('1. Install:\n   ```sh\n   npm i x\n   ```\n2. Run it')).toBe(
      '1. Install:\n       npm i x\n2. Run it\n\n'
    );
  });

  it('should put a blockquote on its own line', () => {
    expect(plain('- a\n  > quote\n- b')).toBe('* a\n      quote\n* b\n\n');
  });

  it('should put a table on its own line', () => {
    expect(plain('- a\n  | x |\n  |---|\n  | 1 |\n- b').split('\n')[0]).toBe(
      '* a'
    );
  });
});
