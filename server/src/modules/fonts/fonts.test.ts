import { describe, expect, it } from 'vitest';
import { buildFontCss, detectFontMime, fontFamilyName } from './fonts.js';

describe('card fonts', () => {
  it('embeds a bundled font for PDF rendering and links it for the preview', async () => {
    const inline = await buildFontCss(['builtin:hind'], { inline: true });
    expect(inline).toContain(`font-family:'${fontFamilyName('builtin:hind')}'`);
    expect(inline).toContain('data:font/woff2;base64,');
    expect(inline).toContain('U+0900-097F');
    expect(await buildFontCss(['builtin:hind'])).toContain('/api/fonts/builtin/hind/latin/400');
  });
  it('ignores unknown ids and rejects files that are not fonts', async () => {
    expect(await buildFontCss(['builtin:nope', 'sans'])).toBe('');
    expect(detectFontMime(Buffer.from('<svg></svg>'))).toBeNull();
    expect(detectFontMime(Buffer.from('OTTO....'))).toBe('font/otf');
  });
});
