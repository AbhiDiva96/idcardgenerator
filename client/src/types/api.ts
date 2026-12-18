export type UserRole = 'MAIN_ADMIN' | 'SCHOOL_ADMIN' | 'VENDOR';

export interface SchoolSummary {
  id: string;
  name: string;
  code: string;
  isActive: boolean;
  primaryColor: string;
  accentColor: string;
  logoFileId: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  website?: string | null;
  principalName?: string | null;
  activeStudentCount?: number;
  createdBy?: { id: string; name: string; role: UserRole } | null;
  _count?: {
    students: number;
    cardTemplates: number;
    importJobs: number;
    cardGenerationJobs: number;
  };
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  schools: SchoolSummary[];
}

export interface VendorOverview {
  id: string;
  email: string;
  name: string;
  isActive: boolean;
  createdAt: string;
  schools: Array<{ id: string; name: string; code: string; isActive: boolean; createdAt: string; studentCount: number }>;
}

export interface ManagedUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
  schools: Array<{ id: string; name: string; code: string; isActive: boolean }>;
}

export interface Student {
  id: string;
  schoolId: string;
  admissionNumber: string;
  firstName: string;
  lastName: string | null;
  dateOfBirth: string | null;
  gender: string | null;
  bloodGroup: string | null;
  className: string;
  section: string | null;
  rollNumber: string | null;
  academicYear: string | null;
  guardianName: string | null;
  motherName?: string | null;
  panNumber?: string | null;
  customFields?: Record<string, string>;
  emergencyContact: string | null;
  address: string | null;
  photoFileId: string | null;
  status: 'ACTIVE' | 'INACTIVE';
  school?: { id: string; name: string; code: string };
}

export type CustomFieldKey = `custom:${string}`;
/** Fixed text: the same words on every card. */
export type TextFieldKey = `text:${string}`;

export interface CardFont {
  id: string;
  name: string;
  group: string;
}

export type StudentFieldKey =
  | 'fullName'
  | 'admissionNumber'
  | 'classSection'
  | 'rollNumber'
  | 'dateOfBirth'
  | 'bloodGroup'
  | 'academicYear'
  | 'className'
  | 'section'
  | 'motherName'
  | 'panNumber'
  | 'guardianName'
  | 'emergencyContact'
  | 'address';

export interface FrontFieldConfig {
  key: StudentFieldKey | CustomFieldKey | TextFieldKey;
  text?: string;
  showLabel?: boolean;
  font?: string;
  labelFont?: string;
  label: string;
  visible: boolean;
  fontSizePt: number;
  bold: boolean;
  color: string;
  align: 'left' | 'center' | 'right';
  xPct?: number;
  yPct?: number;
  wPct?: number;
  hPct?: number;
  labelXPct?: number;
  labelYPct?: number;
}

export interface CardTemplateConfig {
  schemaVersion: 1;
  layout?: 'STANDARD' | 'IMAGE';
  showFieldLabels?: boolean;
  fontFamily: string;
  frontBgColor: string;
  backBgColor: string;
  borderColor: string;
  borderRadiusMm: number;
  paddingMm: number;
  header: {
    showLogo: boolean;
    logoPosition: 'left' | 'center' | 'right';
    titleOverride?: string;
    subtitle: string;
    backgroundColor: string;
    textColor: string;
    accentColor: string;
  };
  photo: {
    shape: 'rect' | 'rounded' | 'circle' | 'hexagon';
    widthMm: number;
    heightMm: number;
    objectFit: 'cover' | 'contain';
    borderColor: string;
    xPct?: number;
    yPct?: number;
  };
  frontFields: FrontFieldConfig[];
  back: {
    title: string;
    headerBgColor: string;
    headerTextColor: string;
    textColor: string;
    qrXPct?: number;
    qrYPct?: number;
    showSchoolAddress: boolean;
    showSchoolPhone: boolean;
    showSchoolEmail: boolean;
    showGuardianName: boolean;
    showEmergencyContact: boolean;
    showStudentAddress: boolean;
    showBloodGroup: boolean;
    showPrincipalSignature: boolean;
    signatureLabel: string;
    instructionsTitle: string;
    instructions: string[];
    showQrCode: boolean;
    qrPayloadMode: 'ADMISSION_AND_SCHOOL' | 'VERIFICATION_JSON';
  };
}

export interface CardTemplate {
  id: string;
  schoolId: string | null;
  createdById?: string | null;
  name: string;
  description: string | null;
  version: number;
  isDefault: boolean;
  isActive: boolean;
  orientation: 'PORTRAIT' | 'LANDSCAPE';
  widthMm: number;
  heightMm: number;
  frontBackgroundFileId: string | null;
  backBackgroundFileId: string | null;
  configJson: CardTemplateConfig;
  school: { id: string; name: string; code: string } | null;
  updatedAt: string;
}

export interface ImportRowError {
  id: string;
  rowNumber: number;
  admissionNumber: string | null;
  field: string | null;
  errorType: 'VALIDATION' | 'DUPLICATE_IN_FILE' | 'DUPLICATE_IN_DB' | 'SYSTEM';
  message: string;
}

export interface ImportJob {
  id: string;
  schoolId: string;
  templateId: string | null;
  status: 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'COMPLETED_WITH_ERRORS' | 'FAILED';
  duplicateMode: 'SKIP' | 'UPDATE';
  totalRows: number;
  processedRows: number;
  successCount: number;
  skippedCount: number;
  errorCount: number;
  errorMessage: string | null;
  createdAt: string;
  completedAt: string | null;
  school?: { id: string; name: string; code: string };
  template?: { id: string; name: string; orientation: string } | null;
  originalFile?: { id: string; originalName: string; sizeBytes: number };
  rowErrors?: ImportRowError[];
}

export interface CardGenerationJob {
  id: string;
  schoolId: string;
  templateId: string;
  status: 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'FAILED';
  layoutMode: 'SINGLE_CARD_DUPLEX' | 'A4_GRID_DUPLEX' | 'SHEET_17X11' | 'ZIP_PDF' | 'ZIP_PNG';
  includeCutMarks: boolean;
  totalCards: number;
  processedCards: number;
  outputFileId: string | null;
  errorMessage: string | null;
  createdAt: string;
  completedAt: string | null;
  school?: { id: string; name: string; code: string };
  template?: { id: string; name: string; orientation: string; widthMm: number; heightMm: number };
  outputFile?: { id: string; originalName: string; sizeBytes: number } | null;
}

export interface PlatformSettings {
  platformName: string;
  defaultAcademicYear: string;
  allowSchoolCustomTemplates: boolean;
  supportEmail: string;
}

export interface Pagination {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface StudentListResult {
  students: Student[];
  pagination: Pagination;
  filters: { classes: string[]; sections: string[] };
}

export interface StudentListQuery {
  schoolId?: string;
  q?: string;
  className?: string;
  section?: string;
  status?: 'ACTIVE' | 'INACTIVE' | '';
  page?: number;
  pageSize?: number;
}

export type StudentInput = Partial<
  Pick<
    Student,
    | 'admissionNumber'
    | 'firstName'
    | 'lastName'
    | 'dateOfBirth'
    | 'gender'
    | 'bloodGroup'
    | 'className'
    | 'section'
    | 'rollNumber'
    | 'academicYear'
    | 'guardianName'
    | 'motherName'
    | 'panNumber'
    | 'customFields'
    | 'emergencyContact'
    | 'address'
    | 'status'
  >
> & { schoolId?: string };

export type SchoolInput = Partial<
  Pick<
    SchoolSummary,
    'name' | 'code' | 'address' | 'phone' | 'email' | 'website' | 'principalName' | 'primaryColor' | 'accentColor' | 'isActive'
  >
>;

export interface AuditLogEntry {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  createdAt: string;
  actor: { id: string; name: string; email: string; role: UserRole } | null;
  school: { id: string; name: string; code: string } | null;
}

export type ImportStatus = ImportJob['status'];
export type GenerationStatus = CardGenerationJob['status'];
export type LayoutMode = CardGenerationJob['layoutMode'];
