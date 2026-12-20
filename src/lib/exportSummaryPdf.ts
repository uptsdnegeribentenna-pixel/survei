import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { SCHOOL_INFO } from '../data/surveyInstrument';
import type {
  FeedbackSummaryData,
  SummaryThemeItem,
} from '../components/FeedbackSummaryPanel';
import type { SurveySettingsData } from './surveySettings';

async function loadImageAsDataUrl(src: string): Promise<string | null> {
  try {
    const response = await fetch(src);
    if (!response.ok) return null;
    const blob = await response.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () =>
        resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function sanitizeFilenamePart(value: string): string {
  return value
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'Semua-Kelas';
}

function formatIndonesianDate(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return new Intl.DateTimeFormat('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(new Date());
  }
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

interface JsPdfWithAutoTable extends jsPDF {
  lastAutoTable?: { finalY: number };
}

export async function exportFeedbackSummaryPdf(params: {
  summary: FeedbackSummaryData;
  selectedClass: string;
  totalRespondents: number;
  settings: SurveySettingsData;
}): Promise<void> {
  const { summary, selectedClass, totalRespondents, settings } = params;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  }) as JsPdfWithAutoTable;

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;
  const scopeLabel = selectedClass === 'Semua' ? 'Semua Kelas (1–6)' : selectedClass;

  // Header / Kop Surat
  const logoDataUrl = await loadImageAsDataUrl(SCHOOL_INFO.logoPath);
  const textCenterX = logoDataUrl ? pageWidth / 2 + 8 : pageWidth / 2;

  if (logoDataUrl) {
    try {
      doc.addImage(logoDataUrl, 'PNG', marginX, 11, 20, 22);
    } catch {
      // Ignore invalid image format gracefully
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(20, 83, 45);
  doc.setFontSize(9.5);
  doc.text(SCHOOL_INFO.government, textCenterX, 16, { align: 'center' });

  doc.setFontSize(13.5);
  doc.setTextColor(28, 25, 23);
  doc.text(SCHOOL_INFO.name, textCenterX, 22, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(87, 83, 78);
  doc.text(SCHOOL_INFO.address, textCenterX, 27, { align: 'center' });

  doc.setFontSize(8);
  doc.text(
    'Laporan Rangkuman & Skala Prioritas Masukan Orang Tua/Wali Murid Tahun 2026',
    textCenterX,
    31.5,
    { align: 'center' }
  );

  // Double Accent Line (Emerald + Gold)
  doc.setDrawColor(20, 83, 45);
  doc.setLineWidth(0.9);
  doc.line(marginX, 36, pageWidth - marginX, 36);
  doc.setDrawColor(197, 155, 39);
  doc.setLineWidth(0.35);
  doc.line(marginX, 37.4, pageWidth - marginX, 37.4);

  let cursorY = 44;

  // Report Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(28, 25, 23);
  doc.text('RANGKUMAN & SKALA PRIORITAS MASUKAN SERUPA', marginX, cursorY);
  cursorY += 5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(87, 83, 78);
  doc.text(
    `Cakupan: ${scopeLabel}   |   Total Responden: ${totalRespondents}   |   Dibuat: ${formatIndonesianDate(summary.generatedAt)}`,
    marginX,
    cursorY
  );
  cursorY += 6;

  // Compact Counts Summary Strip
  const boxGap = 4;
  const boxWidth = (contentWidth - boxGap * 2) / 3;
  const boxes = [
    {
      label: 'Perlu Diperbaiki',
      value: `${summary.totals.improvements} masukan (${summary.improvements.length} tema)`,
      bg: [254, 242, 242] as [number, number, number],
      border: [254, 202, 202] as [number, number, number],
      accent: [153, 27, 27] as [number, number, number],
    },
    {
      label: 'Kelebihan Layanan',
      value: `${summary.totals.strengths} masukan (${summary.strengths.length} tema)`,
      bg: [238, 246, 241] as [number, number, number],
      border: [187, 247, 208] as [number, number, number],
      accent: [20, 83, 45] as [number, number, number],
    },
    {
      label: 'Saran & Masukan',
      value: `${summary.totals.suggestions} masukan (${summary.suggestions.length} tema)`,
      bg: [255, 251, 235] as [number, number, number],
      border: [253, 230, 138] as [number, number, number],
      accent: [180, 83, 9] as [number, number, number],
    },
  ];

  boxes.forEach((box, idx) => {
    const x = marginX + idx * (boxWidth + boxGap);
    doc.setFillColor(box.bg[0], box.bg[1], box.bg[2]);
    doc.setDrawColor(box.border[0], box.border[1], box.border[2]);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, cursorY, boxWidth, 14, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(box.accent[0], box.accent[1], box.accent[2]);
    doc.text(box.label.toUpperCase(), x + 3, cursorY + 5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(28, 25, 23);
    doc.text(box.value, x + 3, cursorY + 10.2);
  });

  cursorY += 20;

  // Executive Note Box
  if (summary.executiveNote.trim()) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    const noteLines = doc.splitTextToSize(summary.executiveNote.trim(), contentWidth - 8);
    const noteHeight = noteLines.length * 4 + 10;

    doc.setFillColor(238, 246, 241);
    doc.setDrawColor(20, 83, 45);
    doc.setLineWidth(0.25);
    doc.roundedRect(marginX, cursorY, contentWidth, noteHeight, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(20, 83, 45);
    doc.text('CATATAN UTAMA HASIL RANGKUMAN', marginX + 4, cursorY + 5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(28, 25, 23);
    doc.text(noteLines, marginX + 4, cursorY + 9.5);

    cursorY += noteHeight + 7;
  }

  const renderCategoryTable = (
    sectionTitle: string,
    sectionSubtitle: string,
    items: SummaryThemeItem[],
    headerColor: [number, number, number],
    isStrength: boolean
  ) => {
    if (cursorY > pageHeight - 48) {
      doc.addPage();
      cursorY = 18;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(headerColor[0], headerColor[1], headerColor[2]);
    doc.text(sectionTitle, marginX, cursorY);
    cursorY += 4;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(87, 83, 78);
    doc.text(sectionSubtitle, marginX, cursorY);
    cursorY += 3;

    if (items.length === 0) {
      doc.setFillColor(251, 249, 245);
      doc.setDrawColor(214, 211, 209);
      doc.roundedRect(marginX, cursorY, contentWidth, 11, 1, 1, 'FD');
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(8);
      doc.setTextColor(120, 113, 108);
      doc.text(
        'Belum ada masukan substantif yang dapat dikelompokkan pada kategori ini.',
        marginX + 4,
        cursorY + 6.8
      );
      cursorY += 17;
      return;
    }

    const bodyRows = items.map((item) => {
      const sampleText =
        item.examples.length > 0
          ? `\nContoh: ${item.examples
              .slice(0, 2)
              .map((ex) => `"${ex.length > 110 ? `${ex.slice(0, 107)}...` : ex}"`)
              .join('; ')}`
          : '';
      const badge = isStrength
        ? item.rank === 1
          ? 'Keunggulan Utama'
          : `Peringkat ${item.rank}`
        : item.priorityLabel;

      return [
        String(item.rank),
        `${item.theme}\n${item.summary}${sampleText}`,
        badge,
        String(item.count),
        `${item.percentage.toFixed(1)}%`,
      ];
    });

    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX, bottom: 18 },
      head: [['No', 'Tema & Rangkuman Masukan', 'Prioritas', 'Jumlah', '%']],
      body: bodyRows,
      theme: 'grid',
      headStyles: {
        fillColor: headerColor,
        textColor: [255, 255, 255],
        fontSize: 8,
        fontStyle: 'bold',
        halign: 'left',
        cellPadding: 2.6,
      },
      bodyStyles: {
        fontSize: 7.8,
        textColor: [28, 25, 23],
        cellPadding: 2.6,
        valign: 'top',
        lineColor: [214, 211, 209],
        lineWidth: 0.2,
      },
      alternateRowStyles: {
        fillColor: [251, 249, 245],
      },
      columnStyles: {
        0: { cellWidth: 10, halign: 'center', fontStyle: 'bold' },
        1: { cellWidth: 'auto' },
        2: { cellWidth: 28, halign: 'center' },
        3: { cellWidth: 16, halign: 'center', fontStyle: 'bold' },
        4: { cellWidth: 16, halign: 'center' },
      },
    });

    cursorY = (doc.lastAutoTable?.finalY ?? cursorY) + 8;
  };

  renderCategoryTable(
    '1. SKALA PRIORITAS — HAL YANG PERLU DIPERBAIKI',
    'Diurutkan dari masukan perbaikan yang paling banyak disampaikan hingga paling sedikit.',
    summary.improvements,
    [153, 27, 27],
    false
  );

  renderCategoryTable(
    '2. RANGKUMAN — KELEBIHAN LAYANAN SEKOLAH',
    'Aspek positif yang paling sering diapresiasi oleh orang tua/wali murid.',
    summary.strengths,
    [20, 83, 45],
    true
  );

  renderCategoryTable(
    '3. SKALA PRIORITAS — SARAN & MASUKAN LAINNYA',
    'Usulan konstruktif yang dikelompokkan berdasarkan kemiripan topik dari terbanyak.',
    summary.suggestions,
    [180, 83, 9],
    false
  );

  // Official Signature Block (avoid awkward page split)
  if (cursorY > pageHeight - 46) {
    doc.addPage();
    cursorY = 20;
  } else {
    cursorY += 4;
  }

  const sigX = pageWidth - marginX - 68;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(28, 25, 23);
  doc.text(settings.dateLabel || SCHOOL_INFO.dateLabel, sigX, cursorY);
  doc.text(settings.principalTitle || SCHOOL_INFO.principalTitle, sigX, cursorY + 5);

  const nameY = cursorY + 23;
  doc.setFont('helvetica', 'bold');
  const principalName = settings.principalName.trim();
  doc.text(principalName || '(........................................)', sigX, nameY);
  if (principalName) {
    const nameWidth = doc.getTextWidth(principalName);
    doc.setDrawColor(28, 25, 23);
    doc.setLineWidth(0.25);
    doc.line(sigX, nameY + 0.8, sigX + nameWidth, nameY + 0.8);
  }

  if (settings.principalNip.trim()) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(87, 83, 78);
    doc.text(settings.principalNip.trim(), sigX, nameY + 4.5);
  }

  // Page Footer on all pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setDrawColor(214, 211, 209);
    doc.setLineWidth(0.2);
    doc.line(marginX, pageHeight - 12, pageWidth - marginX, pageHeight - 12);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(120, 113, 108);
    doc.text(
      `Survei Kepuasan Orang Tua/Wali Murid · ${SCHOOL_INFO.shortName}`,
      marginX,
      pageHeight - 8
    );
    doc.text(
      `Halaman ${p} dari ${totalPages}`,
      pageWidth - marginX,
      pageHeight - 8,
      { align: 'right' }
    );
  }

  const dateStamp = new Date().toISOString().slice(0, 10);
  const classSlug = sanitizeFilenamePart(selectedClass);
  doc.save(`Rangkuman-Masukan-SDN029-Bentenna-${classSlug}-${dateStamp}.pdf`);
}
