import { z } from 'zod';
import { FONT_ID_PATTERN } from '../fonts/fonts.js';
import { CUSTOM_KEY_PATTERN } from './custom-fields.js';
import { hexColorSchema } from '../../lib/validation/common.js';

export const STUDENT_FIELD_KEYS = [
  'fullName',
  'admissionNumber',
  'classSection',
  'rollNumber',
  'dateOfBirth',
  'bloodGroup',
  'academicYear',
  'guardianName',
  'emergencyContact',
  'address',
  'className',
  'section',
  'motherName',
  'panNumber',
] as const;

export type StudentFieldKey = (typeof STUDENT_FIELD_KEYS)[number];

// Position on an uploaded card image, as a percentage of card width / height
const pct = z.number().min(0).max(100);

const fontSchema = z.string().regex(FONT_ID_PATTERN, 'Unknown font');

const frontFieldSchema = z
  .object({
    key: z.union([
      z.enum(STUDENT_FIELD_KEYS),
      z.custom<`custom:${string}`>((v) => typeof v === 'string' && CUSTOM_KEY_PATTERN.test(v), 'Invalid field key'),
      // fixed text: the same words on every card
      z.custom<`text:${string}`>((v) => typeof v === 'string' && /^text:[a-z0-9]{1,30}$/.test(v), 'Invalid field key'),
    ]),
    label: z.string().trim().max(40), // the printed title; may be left empty
    text: z.string().max(200).optional(),
    showLabel: z.boolean().optional(),
    font: fontSchema.optional(),
    labelFont: fontSchema.optional(),
    visible: z.boolean(),
    fontSizePt: z.number().min(4).max(40),
    bold: z.boolean().default(false),
    color: hexColorSchema.default('#0f172a'),
    align: z.enum(['left', 'center', 'right']).default('left'),
    xPct: pct.optional(),
    yPct: pct.optional(),
    wPct: z.number().min(10).max(100).optional(),
    // box height; when set the text keeps its size and wraps inside the box
    hPct: z.number().min(3).max(100).optional(),
    // when set, the printed title is its own movable box instead of sitting in front of the value
    labelXPct: pct.optional(),
    labelYPct: pct.optional(),
  })
  .strict();

export const cardTemplateConfigSchema = z
  .object({
    schemaVersion: z.literal(1),
    // IMAGE: the uploaded artwork is the whole card; only photo, fields and QR are drawn on it
    layout: z.enum(['STANDARD', 'IMAGE']).optional(),
    showFieldLabels: z.boolean().optional(),
    fontFamily: fontSchema.default('sans'),
    frontBgColor: hexColorSchema.default('#ffffff'),
    backBgColor: hexColorSchema.default('#f8fafc'),
    borderColor: hexColorSchema.default('#cbd5e1'),
    borderRadiusMm: z.number().min(0).max(8).default(2.5),
    paddingMm: z.number().min(1).max(8).default(3),
    header: z
      .object({
        showLogo: z.boolean().default(true),
        logoPosition: z.enum(['left', 'center', 'right']).default('left'),
        titleOverride: z.string().trim().max(80).optional().default(''),
        subtitle: z.string().trim().max(80).default('STUDENT IDENTITY CARD'),
        backgroundColor: hexColorSchema.default('#1e3a8a'),
        textColor: hexColorSchema.default('#ffffff'),
        accentColor: hexColorSchema.default('#0ea5e9'),
      })
      .strict(),
    photo: z
      .object({
        shape: z.enum(['rect', 'rounded', 'circle', 'hexagon']).default('rounded'),
        widthMm: z.number().min(8).max(80).default(22),
        heightMm: z.number().min(8).max(100).default(27),
        objectFit: z.enum(['cover', 'contain']).default('cover'),
        borderColor: hexColorSchema.default('#1e3a8a'),
        xPct: pct.optional(),
        yPct: pct.optional(),
      })
      .strict(),
    frontFields: z.array(frontFieldSchema).min(1).max(STUDENT_FIELD_KEYS.length + 20),
    back: z
      .object({
        title: z.string().trim().max(60).default('STUDENT INFORMATION & TERMS'),
        headerBgColor: hexColorSchema.default('#1e3a8a'),
        headerTextColor: hexColorSchema.default('#ffffff'),
        textColor: hexColorSchema.default('#1e293b'),
        showSchoolAddress: z.boolean().default(true),
        showSchoolPhone: z.boolean().default(true),
        showSchoolEmail: z.boolean().default(true),
        showGuardianName: z.boolean().default(true),
        showEmergencyContact: z.boolean().default(true),
        showStudentAddress: z.boolean().default(true),
        showBloodGroup: z.boolean().default(true),
        showPrincipalSignature: z.boolean().default(true),
        signatureLabel: z.string().trim().max(40).default('Principal Signature'),
        instructionsTitle: z.string().trim().max(40).default('Instructions'),
        instructions: z
          .array(z.string().trim().min(1).max(140))
          .max(6)
          .default([
            'This card is the property of the school and is non-transferable.',
            'Students must wear this card visibly inside the school campus.',
            'If found, please return to the school office or contact the number above.',
          ]),
        showQrCode: z.boolean().default(true),
        qrPayloadMode: z
          .enum(['ADMISSION_AND_SCHOOL', 'VERIFICATION_JSON'])
          .default('ADMISSION_AND_SCHOOL'),
        qrXPct: pct.optional(),
        qrYPct: pct.optional(),
      })
      .strict(),
  })
  .strict();

export type CardTemplateConfig = z.infer<typeof cardTemplateConfigSchema>;

export function createDefaultTemplateConfig(
  orientation: 'PORTRAIT' | 'LANDSCAPE' = 'PORTRAIT',
  primaryColor = '#1e3a8a',
  accentColor = '#0ea5e9'
): CardTemplateConfig {
  return {
    schemaVersion: 1,
    fontFamily: 'sans',
    frontBgColor: '#ffffff',
    backBgColor: '#f8fafc',
    borderColor: '#cbd5e1',
    borderRadiusMm: 2.5,
    paddingMm: 3,
    header: {
      showLogo: true,
      logoPosition: 'left',
      titleOverride: '',
      subtitle: 'STUDENT IDENTITY CARD',
      backgroundColor: primaryColor,
      textColor: '#ffffff',
      accentColor,
    },
    photo: {
      shape: 'rounded',
      widthMm: orientation === 'PORTRAIT' ? 22 : 20,
      heightMm: orientation === 'PORTRAIT' ? 26 : 24,
      objectFit: 'cover',
      borderColor: primaryColor,
    },
    frontFields: [
      {
        key: 'fullName',
        label: 'Name',
        visible: true,
        fontSizePt: 10.5,
        bold: true,
        color: '#0f172a',
        align: orientation === 'PORTRAIT' ? 'center' : 'left',
      },
      {
        key: 'admissionNumber',
        label: 'Adm. No',
        visible: true,
        fontSizePt: 8,
        bold: true,
        color: primaryColor,
        align: orientation === 'PORTRAIT' ? 'center' : 'left',
      },
      {
        key: 'classSection',
        label: 'Class',
        visible: true,
        fontSizePt: 8,
        bold: false,
        color: '#334155',
        align: 'left',
      },
      {
        key: 'rollNumber',
        label: 'Roll No',
        visible: true,
        fontSizePt: 7.5,
        bold: false,
        color: '#334155',
        align: 'left',
      },
      {
        key: 'dateOfBirth',
        label: 'D.O.B',
        visible: true,
        fontSizePt: 7.5,
        bold: false,
        color: '#334155',
        align: 'left',
      },
      {
        key: 'bloodGroup',
        label: 'Blood Group',
        visible: false,
        fontSizePt: 7.5,
        bold: false,
        color: '#b91c1c',
        align: 'left',
      },
      {
        key: 'academicYear',
        label: 'Session',
        visible: true,
        fontSizePt: 7.5,
        bold: false,
        color: '#475569',
        align: 'left',
      },
    ],
    back: {
      title: 'STUDENT INFORMATION',
      headerBgColor: primaryColor,
      headerTextColor: '#ffffff',
      textColor: '#1e293b',
      showSchoolAddress: true,
      showSchoolPhone: true,
      showSchoolEmail: true,
      showGuardianName: true,
      showEmergencyContact: true,
      showStudentAddress: true,
      showBloodGroup: true,
      showPrincipalSignature: true,
      signatureLabel: 'Principal Signature',
      instructionsTitle: 'Important Instructions',
      instructions: [
        'This card is non-transferable and remains school property.',
        'Must be worn visibly during school hours and examinations.',
        'If lost, report immediately to the school office.',
      ],
      showQrCode: true,
      qrPayloadMode: 'ADMISSION_AND_SCHOOL',
    },
  };
}
