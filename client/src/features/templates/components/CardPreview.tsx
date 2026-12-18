import { ZoomPan } from './ZoomPan';
import { isCustomKey } from '../customFields';
import { fontCssUrl, fontStack } from '../fonts';
import { ResizeHandle, WidthHandle } from './ResizeHandle';
import { ImageCard, type ImageCardItem } from './ImageCard';
import type {
  CardTemplate,
  SchoolSummary,
  Student,
  StudentFieldKey,
  CustomFieldKey,
  TextFieldKey,
  FrontFieldConfig,
} from '../../../types/api';

interface CardPreviewProps {
  template: CardTemplate;
  school: SchoolSummary;
  student?: Student | null;
  /** Preview pixels per millimetre at 100% zoom. */
  scale?: number;
  /** Wheel zoom and drag to move (off for thumbnails). */
  zoomable?: boolean;
  /** Overrides the stored photo, e.g. one picked but not uploaded yet. */
  photoUrl?: string | null;
  /** Editor only: drag items on an uploaded-image design. Id is 'photo' or a field key. */
  onMove?: (id: string, xPct: number, yPct: number) => void;
  /** Editor only: shows a handle for dragging the photo to a new size. */
  onResizePhoto?: (widthMm: number, heightMm: number) => void;
  /** Editor only: shows a corner handle on each text box: width and height. */
  onResizeField?: (key: string, wPct: number, hPct: number) => void;
}

const SAMPLE_STUDENT: Student = {
  id: 'sample-student',
  schoolId: 'sample-school',
  admissionNumber: 'ADM-2026-001',
  firstName: 'Aarav',
  lastName: 'Sharma',
  dateOfBirth: '2011-05-14',
  gender: 'Male',
  bloodGroup: 'O+',
  className: '10',
  section: 'A',
  rollNumber: '12',
  academicYear: '2026-27',
  guardianName: 'Rajesh Sharma',
  motherName: 'Sunita Sharma',
  panNumber: '12345678901',
  emergencyContact: '+91-9876543210',
  address: '42 Green Park Avenue',
  photoFileId: null,
  status: 'ACTIVE',
};

const isTextKey = (key: string): key is TextFieldKey => key.startsWith('text:');

function getFieldValue(student: Student, key: StudentFieldKey | CustomFieldKey | TextFieldKey): string {
  if (isTextKey(key)) return '';
  if (isCustomKey(key)) return student.customFields?.[key] ?? '';
  switch (key) {
    case 'fullName':
      return [student.firstName, student.lastName].filter(Boolean).join(' ');
    case 'admissionNumber':
      return student.admissionNumber;
    case 'classSection':
      return student.section ? `${student.className} - ${student.section}` : student.className;
    case 'rollNumber':
      return student.rollNumber ?? '';
    case 'dateOfBirth':
      return student.dateOfBirth ? student.dateOfBirth.slice(0, 10) : '';
    case 'bloodGroup':
      return student.bloodGroup ?? '';
    case 'academicYear':
      return student.academicYear ?? '';
    case 'className':
      return student.className;
    case 'section':
      return student.section ?? '';
    case 'motherName':
      return student.motherName ?? '';
    case 'panNumber':
      return student.panNumber ?? '';
    case 'guardianName':
      return student.guardianName ?? '';
    case 'emergencyContact':
      return student.emergencyContact ?? '';
    case 'address':
      return student.address ?? '';
  }
}

// Keep in step with the server PDF renderer
function fitPt(size: number, text: string, boxMm: number) {
  return Math.min(size, Math.max(4, boxMm / (text.length * 0.58 * 0.3528)));
}

function photoShapeStyle(shape: CardTemplate['configJson']['photo']['shape'], rounded: string, square: string | number) {
  if (shape === 'circle') return { borderRadius: '50%' };
  if (shape === 'hexagon') return { clipPath: 'polygon(27% 0,73% 0,100% 50%,73% 100%,27% 100%,0 50%)' };
  return { borderRadius: shape === 'rounded' ? rounded : square };
}

export function CardPreview(props: CardPreviewProps) {
  const { template, scale = 3.8, zoomable = true } = props;
  if (!zoomable) return <CardDrawing {...props} />;
  return (
    <ZoomPan height={Math.min(620, Math.round(template.heightMm * scale) + 40)}>
      {(zoom) => <CardDrawing {...props} scale={scale * zoom} />}
    </ZoomPan>
  );
}

function CardDrawing({ template, school, student, scale = 3.8, photoUrl, onMove, onResizePhoto, onResizeField }: CardPreviewProps) {
  const s = student ?? SAMPLE_STUDENT;
  const cfg = template.configJson;
  const photoSrc = photoUrl ?? (s.photoFileId ? `/api/files/${s.photoFileId}` : null);
  // 1mm * scale -> px
  const px = (mm: number) => `${Math.round(mm * scale * 10) / 10}px`;
  const pt = (ptVal: number) => `${Math.round(ptVal * (scale / 2.83) * 10) / 10}px`;

  const cardWidth = px(template.widthMm);
  const cardHeight = px(template.heightMm);
  const fontFamily = fontStack(cfg.fontFamily);

  const headerDirection =
    cfg.header.logoPosition === 'right'
      ? 'row-reverse'
      : cfg.header.logoPosition === 'center'
        ? 'column'
        : 'row';

  // optional title in front of the value, each with its own font (matches the PDF renderer)
  const content = (f: FrontFieldConfig, value: string, showByDefault: boolean) => {
    const title = (f.showLabel ?? showByDefault) && f.label ? `${f.label}: ` : '';
    return {
      plain: title + value,
      node: (
        <>
          {title && <span style={{ opacity: 0.72, fontWeight: 600, fontFamily: f.labelFont ? fontStack(f.labelFont) : undefined }}>{title}</span>}
          {value}
        </>
      ),
    };
  };
  const photo = cfg.photo;
  const resizeHandle = onResizePhoto && <ResizeHandle widthMm={photo.widthMm} heightMm={photo.heightMm} scale={scale} onResize={onResizePhoto} />;
  const fontCss = fontCssUrl(cfg);

  const isImage = cfg.layout === 'IMAGE';
  const imageFront = isImage && template.frontBackgroundFileId;

  // placeholders keep empty fields visible so they can be positioned (editor) or noticed (sample)
  const valueOf = (f: FrontFieldConfig) =>
    isTextKey(f.key) ? f.text || (onMove ? '[Text]' : '') : getFieldValue(s, f.key) || (onMove || (!student && isCustomKey(f.key)) ? `[${f.label}]` : '');

  // fallback positions match the server PDF renderer
  const frontItems: ImageCardItem[] = imageFront
    ? [
        {
          id: 'photo',
          xPct: cfg.photo.xPct ?? 30,
          yPct: cfg.photo.yPct ?? 22,
          minVisiblePct: Math.min(100, (cfg.photo.widthMm / template.widthMm) * 100),
          style: { width: px(cfg.photo.widthMm), height: px(cfg.photo.heightMm) },
          content: (
            <>
            <div style={{ width: '100%', height: '100%', ...photoShapeStyle(cfg.photo.shape, px(2.2), 0), overflow: 'hidden', background: '#f1f5f9', display: 'grid', placeItems: 'center' }}>
            {photoSrc ? (
            <img src={photoSrc} alt={s.firstName} draggable={false} style={{ width: '100%', height: '100%', objectFit: cfg.photo.objectFit }} />
          ) : (
            <span style={{ fontSize: pt(6), color: '#64748b', fontWeight: 600 }}>PHOTO</span>
          )}
            </div>
            {resizeHandle}
            </>
          ),
        },
        ...cfg.frontFields.flatMap((f, i): ImageCardItem[] => {
          let val = f.visible ? valueOf(f) : '';
          if (!val) return [];
          if (f.key === 'dateOfBirth') val = val.split('-').reverse().join('-');
          const split = f.labelXPct !== undefined && f.labelYPct !== undefined;
          const { plain, node } = content(split ? { ...f, showLabel: false } : f, val, Boolean(cfg.showFieldLabels));
          const x = f.xPct ?? 5;
          const y = f.yPct ?? 58 + i * 6;
          const w = Math.max(5, Math.min(f.wPct ?? 90, 100 - x)); // never past the card edge
          const h = f.hPct === undefined ? undefined : Math.max(2, Math.min(f.hPct, 100 - y));
          const boxed = h !== undefined;
          const size = boxed || f.key === 'address' ? f.fontSizePt : fitPt(f.fontSizePt, plain, (w / 100) * template.widthMm);
          const title = (f.showLabel ?? Boolean(cfg.showFieldLabels)) && f.label ? `${f.label}: ` : '';
          const items: ImageCardItem[] = [{
            id: f.key,
            xPct: x,
            yPct: y,
            minVisiblePct: Math.min(w, 15),
            style: { width: `${w}%`, fontSize: pt(size), fontWeight: f.bold ? 700 : 400, color: f.color, textAlign: f.align, lineHeight: 1.2, whiteSpace: boxed || f.key === 'address' ? 'normal' : 'nowrap', height: boxed ? `${h}%` : undefined, maxHeight: !boxed && f.key === 'address' ? '2.4em' : undefined, overflow: onResizeField ? 'visible' : boxed ? 'hidden' : 'clip', overflowClipMargin: px(0.8), textOverflow: 'ellipsis', fontFamily: f.font ? fontStack(f.font) : undefined },
            content: (
              <>
                {node}
                {onResizeField && <WidthHandle xPct={x} yPct={y} wPct={w} cardWidthPx={template.widthMm * scale} cardHeightPx={template.heightMm * scale} onResize={(wv, hv) => onResizeField(f.key, wv, hv)} />}
              </>
            ),
          }];
          if (split && title) {
            items.unshift({
              id: `label:${f.key}`,
              xPct: f.labelXPct!,
              yPct: f.labelYPct!,
              minVisiblePct: 8,
              style: { fontSize: pt(f.fontSizePt), fontWeight: f.bold ? 700 : 600, color: f.color, lineHeight: 1.2, whiteSpace: 'nowrap', maxWidth: `${100 - f.labelXPct!}%`, overflow: 'clip', fontFamily: f.labelFont ? fontStack(f.labelFont) : undefined },
              content: <span style={{ opacity: 0.72 }}>{title}</span>,
            });
          }
          return items;
        }),
      ]
    : [];
  return (
    <div className="preview-stage">
      {fontCss && <link rel="stylesheet" href={fontCss} />}
      <div>
        {imageFront ? (
          <ImageCard width={cardWidth} height={cardHeight} fontFamily={fontFamily} backgroundUrl={`/api/files/${template.frontBackgroundFileId}`} items={frontItems} onMove={onMove} />
        ) : (
        <div
          style={{
            width: cardWidth,
            height: cardHeight,
            borderRadius: px(cfg.borderRadiusMm),
            border: `1px solid ${cfg.borderColor}`,
            backgroundColor: cfg.frontBgColor,
            backgroundImage: template.frontBackgroundFileId
              ? `url(/api/files/${template.frontBackgroundFileId})`
              : undefined,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            boxShadow: '0 6px 18px rgba(15, 23, 42, 0.14)',
            fontFamily,
          }}
        >
          <div
            style={{
              backgroundColor: cfg.header.backgroundColor,
              color: cfg.header.textColor,
              borderBottom: `3px solid ${cfg.header.accentColor}`,
              padding: `${px(2)} ${px(2.5)}`,
              display: 'flex',
              flexDirection: headerDirection,
              alignItems: 'center',
              gap: px(2),
              flexShrink: 0,
            }}
          >
            {cfg.header.showLogo && (
              <div
                style={{
                  width: px(7),
                  height: px(7),
                  borderRadius: px(1),
                  background: '#fff',
                  display: 'grid',
                  placeItems: 'center',
                  overflow: 'hidden',
                  flexShrink: 0,
                }}
              >
                {school.logoFileId ? (
                  <img
                    src={`/api/files/${school.logoFileId}`}
                    alt={school.name}
                    style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                  />
                ) : (
                  <span style={{ fontSize: 9, fontWeight: 800, color: cfg.header.backgroundColor }}>
                    {school.code.slice(0, 3)}
                  </span>
                )}
              </div>
            )}
            <div style={{ minWidth: 0, flex: 1, textAlign: cfg.header.logoPosition === 'center' ? 'center' : 'left' }}>
              <div
                style={{
                  fontSize: pt(7.5),
                  fontWeight: 700,
                  lineHeight: 1.15,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {cfg.header.titleOverride?.trim() || school.name}
              </div>
              {cfg.header.subtitle && (
                <div style={{ fontSize: pt(5.5), opacity: 0.9, letterSpacing: '0.4px' }}>
                  {cfg.header.subtitle}
                </div>
              )}
            </div>
          </div>

          <div
            style={{
              flex: 1,
              padding: px(cfg.paddingMm),
              display: 'flex',
              flexDirection: template.orientation === 'LANDSCAPE' ? 'row' : 'column',
              alignItems: 'center',
              gap: px(2),
              overflow: 'hidden',
            }}
          >
            <div style={{ position: 'relative', flexShrink: 0 }}>
            <div
              style={{
                width: px(cfg.photo.widthMm),
                height: px(cfg.photo.heightMm),
                ...photoShapeStyle(cfg.photo.shape, px(2.2), px(0.5)),
                border: `1.5px solid ${cfg.photo.borderColor}`,
                background: '#f1f5f9',
                overflow: 'hidden',
                display: 'grid',
                placeItems: 'center',
                flexShrink: 0,
              }}
            >
              {photoSrc ? (
                <img
                  src={photoSrc}
                  alt={s.firstName}
                  style={{ width: '100%', height: '100%', objectFit: cfg.photo.objectFit }}
                />
              ) : (
                <span style={{ fontSize: pt(6), color: '#64748b', fontWeight: 600 }}>PHOTO</span>
              )}
            </div>
            {resizeHandle}
            </div>

            <div style={{ width: '100%', minWidth: 0, display: 'flex', flexDirection: 'column', gap: px(0.8) }}>
              {cfg.frontFields
                .filter((f) => f.visible)
                .map((f) => {
                  const val = valueOf(f);
                  if (!val) return null;
                  return (
                    <div
                      key={f.key}
                      style={{
                        fontSize: pt(f.fontSizePt),
                        fontWeight: f.bold ? 700 : 400,
                        color: f.color,
                        textAlign: f.align,
                        lineHeight: 1.2,
                        whiteSpace: 'nowrap',
                        overflow: 'clip',
                        overflowClipMargin: px(0.8),
                        textOverflow: 'ellipsis',
                        fontFamily: f.font ? fontStack(f.font) : undefined,
                      }}
                    >
                      {content(f, val, f.key !== 'fullName').node}
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
        )}
      </div>

    </div>
  );
}
