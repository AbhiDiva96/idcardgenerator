/**
 * One-off: creates the schools and uploaded-artwork card templates for the four supplied designs.
 * Usage: tsx prisma/import-card-designs.ts <folder containing dis.png, pvm.png, sps.png, ums.png>
 * Safe to re-run: existing schools and templates are left untouched.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { PrismaClient, type Prisma } from '@prisma/client';
import { savePrivateFile } from '../src/lib/storage/storage.js';
import {
  cardTemplateConfigSchema,
  createDefaultTemplateConfig,
  type CardTemplateConfig,
  type StudentFieldKey,
} from '../src/modules/card-templates/card-template.schema.js';

const prisma = new PrismaClient();

// All coordinates below are pixels on the source artwork; y is the vertical centre of the text line.
interface Text { key: StudentFieldKey; x: number; y: number; w: number; pt?: number; align?: 'left' | 'center'; color?: string }
interface Design {
  file: string; code: string; name: string; address: string; phone: string; color: string;
  imageWidth: number; imageHeight: number;
  photo: { shape: CardTemplateConfig['photo']['shape']; x: number; y: number; w: number; h: number };
  texts: Text[];
}

const name = (y: number, imageWidth = 650): Text => ({ key: 'fullName', x: 30, y, w: imageWidth - 60, pt: 9, align: 'center' });
const rows = (x: number, w: number, items: [StudentFieldKey, number][]): Text[] => items.map(([key, y]) => ({ key, x, y, w }));

const DESIGNS: Design[] = [
  {
    file: 'dis.png', code: 'DIS', name: 'Dev International School', color: '#343e50',
    address: 'Near Chhatisi Bandh, Baijnathpur, B. Deoghar (Jh.) - 814112', phone: '+91 91556 11333',
    imageWidth: 650, imageHeight: 1004, photo: { shape: 'circle', x: 199, y: 200, w: 256, h: 256 },
    texts: [
      name(492),
      { key: 'admissionNumber', x: 325, y: 552, w: 200, pt: 7, color: '#ffffff' },
      ...rows(250, 300, [['classSection', 617], ['rollNumber', 656], ['dateOfBirth', 695], ['guardianName', 734], ['emergencyContact', 773]]),
      { key: 'address', x: 250, y: 815, w: 365, pt: 5.5 },
    ],
  },
  {
    file: 'pvm.png', code: 'PVM', name: 'Param Vidya Mandir', color: '#2e3a97',
    address: 'Sarasani, Jasidih, Deoghar', phone: '+91 9304384256',
    imageWidth: 675, imageHeight: 1029, photo: { shape: 'rounded', x: 207, y: 221, w: 262, h: 309 },
    texts: [
      name(585, 675),
      { key: 'classSection', x: 310, y: 646, w: 220, pt: 7.5 },
      { key: 'rollNumber', x: 228, y: 712, w: 70 },
      { key: 'dateOfBirth', x: 460, y: 712, w: 190 },
      ...rows(218, 430, [['guardianName', 758], ['emergencyContact', 804]]),
      ...rows(192, 455, [['address', 852]]),
    ],
  },
  {
    file: 'sps.png', code: 'SPS', name: 'Surya Public School', color: '#2c3c57',
    address: 'Srikant Road, Belabagan, Police Line, Deoghar - 814112', phone: '+91 8864005964',
    imageWidth: 650, imageHeight: 1004, photo: { shape: 'hexagon', x: 192, y: 356, w: 266, h: 244 },
    texts: [
      { key: 'fullName', x: 222, y: 685, w: 206, pt: 7, align: 'center', color: '#ffffff' },
      { key: 'admissionNumber', x: 262, y: 722, w: 270 },
      { key: 'rollNumber', x: 262, y: 754, w: 80 },
      { key: 'section', x: 428, y: 754, w: 100 },
      ...rows(262, 300, [['guardianName', 786], ['dateOfBirth', 817], ['emergencyContact', 848]]),
      { key: 'address', x: 262, y: 880, w: 355, pt: 5.5 },
    ],
  },
  {
    file: 'ums.png', code: 'UMS', name: 'U.M.S. Chapariya', color: '#1f7a3d',
    address: 'Dist. Deoghar (Jharkhand)', phone: '',
    imageWidth: 650, imageHeight: 1004, photo: { shape: 'rounded', x: 209, y: 192, w: 232, h: 281 },
    texts: [
      name(520),
      { key: 'classSection', x: 176, y: 574, w: 200 },
      { key: 'rollNumber', x: 476, y: 574, w: 130 },
      ...rows(176, 430, [['panNumber', 624], ['dateOfBirth', 675], ['guardianName', 725], ['motherName', 776], ['emergencyContact', 826], ['address', 878]]),
    ],
  },
];

const LABELS: Partial<Record<StudentFieldKey, string>> = {
  fullName: 'Name', admissionNumber: 'Adm. No', classSection: 'Class', rollNumber: 'Roll', section: 'Sec',
  dateOfBirth: 'D.O.B', guardianName: 'Father', motherName: 'Mother', panNumber: 'PAN No',
  emergencyContact: 'Mobile', address: 'Address',
};

function buildConfig(d: Design): CardTemplateConfig {
  const base = createDefaultTemplateConfig('PORTRAIT', d.color, d.color);
  const pctX = (v: number) => Math.round((v / d.imageWidth) * 1000) / 10;
  const pctY = (v: number) => Math.round((v / d.imageHeight) * 1000) / 10;
  const mm = (v: number) => Math.round((v / d.imageWidth) * 57 * 100) / 100;
  const mmY = (v: number) => Math.round((v / d.imageHeight) * 87 * 100) / 100;
  // height of one text line in artwork pixels (1pt = 0.3528mm, line-height 1.2)
  const linePx = (pt: number) => pt * 0.3528 * 1.2 * (d.imageHeight / 87);

  return cardTemplateConfigSchema.parse({
    ...base,
    layout: 'IMAGE',
    showFieldLabels: false, // labels are part of the artwork
    photo: { ...base.photo, shape: d.photo.shape, xPct: pctX(d.photo.x), yPct: pctY(d.photo.y), widthMm: mm(d.photo.w), heightMm: mmY(d.photo.h) },
    frontFields: d.texts.map((t) => {
      const pt = t.pt ?? 6;
      return {
        key: t.key, label: LABELS[t.key] ?? t.key, visible: true, fontSizePt: pt, bold: true,
        color: t.color ?? '#0f172a', align: t.align ?? 'left',
        xPct: pctX(t.x), yPct: pctY(t.y - linePx(pt) / 2), wPct: pctX(t.w),
      };
    }),
    back: { ...base.back, showQrCode: false },
  });
}

async function main() {
  const dir = process.argv[2];
  if (!dir) throw new Error('Pass the folder that contains the card images');

  for (const d of DESIGNS) {
    const school = await prisma.school.upsert({
      where: { code: d.code },
      update: {},
      create: { code: d.code, name: d.name, address: d.address, phone: d.phone || null, primaryColor: d.color, accentColor: d.color },
    });
    const templateName = `${d.name} card`;
    if (await prisma.cardTemplate.findFirst({ where: { schoolId: school.id, name: templateName } })) {
      console.log(`${d.code}: template already exists, skipped`);
      continue;
    }
    const image = await savePrivateFile({
      buffer: await fs.readFile(path.join(dir, d.file)),
      originalName: d.file,
      mimeType: 'image/png',
      purpose: 'TEMPLATE_BACKGROUND',
      schoolId: school.id,
    });
    await prisma.cardTemplate.create({
      data: {
        schoolId: school.id, name: templateName, orientation: 'PORTRAIT', widthMm: 57, heightMm: 87,
        isDefault: true, frontBackgroundFileId: image.id,
        configJson: buildConfig(d) as unknown as Prisma.InputJsonValue,
      },
    });
    console.log(`${d.code}: school and template ready`);
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
