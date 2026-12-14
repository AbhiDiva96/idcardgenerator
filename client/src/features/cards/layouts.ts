import type { LayoutMode } from '../../types/api';

export const LAYOUTS: Record<LayoutMode, { label: string; short: string; hint: string; isSheet: boolean }> = {
  SHEET_17X11: { label: '17.6 × 11.6 in sheet (PDF)', short: '17.6 × 11.6 in sheet', hint: 'Cards lie sideways in 5 rows at actual size; 25 standard cards per sheet.', isSheet: true },
  A4_GRID_DUPLEX: { label: 'A4 sheet (PDF)', short: 'A4 grid', hint: 'As many cards as fit on A4, at actual size.', isSheet: true },
  SINGLE_CARD_DUPLEX: { label: 'One card per page (single PDF)', short: 'Card per page', hint: 'One PDF; each page is exactly the card size.', isSheet: false },
  ZIP_PDF: { label: 'Separate PDF per student (ZIP)', short: 'PDF files, ZIP', hint: 'One card-sized PDF for each student, named by admission number.', isSheet: false },
  ZIP_PNG: { label: 'Separate PNG image per student (ZIP)', short: 'PNG files, ZIP', hint: 'One 300 DPI image for each student, named by admission number.', isSheet: false },
};
