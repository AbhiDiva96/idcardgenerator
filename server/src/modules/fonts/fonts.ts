/**
 * Fonts usable on cards: a bundled set of open-licence families plus files uploaded by admins.
 * A font id is `builtin:<slug>` or `file:<storedFileId>`; the same id drives the browser preview and the PDF.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { prisma } from '../../lib/db/prisma.js';
import { storageAdapter } from '../../lib/storage/storage.js';

export const FONT_ID_PATTERN = /^(sans|serif|mono|builtin:[a-z0-9-]{2,40}|file:[0-9a-f-]{36})$/;

export interface BuiltinFont {
  slug: string;
  name: string;
  group: string;
  devanagari?: boolean;
}

const font = (slug: string, name: string, group: string, devanagari = false): BuiltinFont => ({ slug, name, group, devanagari });

export const BUILTIN_FONTS: BuiltinFont[] = [
  font('arimo', 'Arimo (like Arial)', 'Common office fonts'),
  font('tinos', 'Tinos (like Times New Roman)', 'Common office fonts'),
  font('carlito', 'Carlito (like Calibri)', 'Common office fonts'),
  font('caladea', 'Caladea (like Cambria)', 'Common office fonts'),
  font('cousine', 'Cousine (like Courier New)', 'Common office fonts'),
  font('comic-neue', 'Comic Neue (like Comic Sans)', 'Common office fonts'),
  font('roboto', 'Roboto', 'Sans-serif'),
  font('roboto-condensed', 'Roboto Condensed', 'Sans-serif'),
  font('open-sans', 'Open Sans', 'Sans-serif'),
  font('lato', 'Lato', 'Sans-serif'),
  font('montserrat', 'Montserrat', 'Sans-serif'),
  font('poppins', 'Poppins', 'Sans-serif'),
  font('nunito', 'Nunito', 'Sans-serif'),
  font('pt-sans', 'PT Sans', 'Sans-serif'),
  font('ubuntu', 'Ubuntu', 'Sans-serif'),
  font('source-sans-3', 'Source Sans', 'Sans-serif'),
  font('raleway', 'Raleway', 'Sans-serif'),
  font('oswald', 'Oswald', 'Headings'),
  font('bebas-neue', 'Bebas Neue', 'Headings'),
  font('anton', 'Anton', 'Headings'),
  font('archivo-narrow', 'Archivo Narrow', 'Headings'),
  font('merriweather', 'Merriweather', 'Serif'),
  font('playfair-display', 'Playfair Display', 'Serif'),
  font('pt-serif', 'PT Serif', 'Serif'),
  font('dancing-script', 'Dancing Script', 'Script'),
  font('great-vibes', 'Great Vibes', 'Script'),
  font('pacifico', 'Pacifico', 'Script'),
  font('noto-sans-devanagari', 'Noto Sans Devanagari', 'Hindi', true),
  font('hind', 'Hind', 'Hindi', true),
  font('mukta', 'Mukta', 'Hindi', true),
  font('baloo-2', 'Baloo 2', 'Hindi', true),
];

const DEVANAGARI_RANGE = 'U+0900-097F,U+1CD0-1CF9,U+200C-200D,U+20A8,U+20B9,U+25CC,U+A830-A839,U+A8E0-A8FF';

export const fontFamilyName = (id: string) => `card-font-${id.replace(/[^a-z0-9-]/g, '-')}`;

export function builtinFontPath(slug: string, subset: string, weight: string): string {
  return path.resolve(process.cwd(), 'node_modules', '@fontsource', slug, 'files', `${slug}-${subset}-${weight}-normal.woff2`);
}

const exists = (file: string) => fs.access(file).then(() => true, () => false);

const face = (family: string, src: string, weight: string, range?: string) =>
  `@font-face{font-family:'${family}';src:url('${src}');font-weight:${weight};font-style:normal;${range ? `unicode-range:${range};` : ''}}`;

/**
 * @font-face rules for the given ids. `inline` embeds the bytes (PDF rendering); otherwise the rules point
 * at authenticated API URLs. `schoolId` limits uploaded fonts to that school's and the shared ones.
 */
export async function buildFontCss(ids: Iterable<string>, options: { inline?: boolean; schoolId?: string | null } = {}): Promise<string> {
  const rules: string[] = [];
  for (const id of new Set(ids)) {
    const family = fontFamilyName(id);
    if (id.startsWith('builtin:')) {
      const info = BUILTIN_FONTS.find((f) => `builtin:${f.slug}` === id);
      if (!info) continue;
      for (const subset of info.devanagari ? ['latin', 'devanagari'] : ['latin']) {
        for (const weight of ['400', '700']) {
          const file = builtinFontPath(info.slug, subset, weight);
          if (!(await exists(file))) continue; // several display fonts have no bold
          const src = options.inline
            ? `data:font/woff2;base64,${(await fs.readFile(file)).toString('base64')}`
            : `/api/fonts/builtin/${info.slug}/${subset}/${weight}`;
          rules.push(face(family, src, weight, subset === 'devanagari' ? DEVANAGARI_RANGE : undefined));
        }
      }
    } else if (id.startsWith('file:')) {
      const file = await prisma.storedFile.findFirst({ where: { id: id.slice(5), purpose: 'FONT' } });
      if (!file || (options.schoolId !== undefined && file.schoolId && file.schoolId !== options.schoolId)) continue;
      const src = options.inline
        ? `data:${file.mimeType};base64,${(await storageAdapter.getObject(file.storageKey)).toString('base64')}`
        : `/api/files/${file.id}`;
      // one uploaded file serves every weight; the browser thickens it for bold
      rules.push(face(family, src, '400'));
    }
  }
  return rules.join('\n');
}

/** Font format from the file's signature, never from its name. */
export function detectFontMime(buffer: Buffer): string | null {
  const magic = buffer.subarray(0, 4).toString('latin1');
  if (magic === '\x00\x01\x00\x00' || magic === 'true') return 'font/ttf';
  if (magic === 'OTTO') return 'font/otf';
  if (magic === 'wOFF') return 'font/woff';
  if (magic === 'wOF2') return 'font/woff2';
  return null;
}
