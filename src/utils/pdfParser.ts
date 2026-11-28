import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { ParsedEpubChapter, ParsedEpubResult } from './epubParser';
import { resizeCoverImageToJpeg } from './imageResize';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PdfTextItem {
  str: string;
  transform?: number[];
  hasEOL?: boolean;
}

export async function parsePdfFile(file: File): Promise<ParsedEpubResult> {
  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
  const pdf = await loadingTask.promise;

  const baseTitle = file.name.replace(/\.pdf$/i, '').trim() || 'كتاب PDF';
  let coverDataUrl = '';

  // Render first page thumbnail as optional default cover preview
  try {
    const firstPage = await pdf.getPage(1);
    const viewport = firstPage.getViewport({ scale: 1.1 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      await firstPage.render({ canvasContext: ctx, viewport, canvas }).promise;
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.8)
      );
      if (blob) {
        coverDataUrl = await resizeCoverImageToJpeg(blob);
      }
    }
  } catch {
    coverDataUrl = '';
  }

  const allPagesParagraphs: { pageNum: number; paragraphs: string[] }[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const textContent = await page.getTextContent();
    const lines: string[] = [];
    let currentLine = '';
    let lastY: number | null = null;

    for (const rawItem of textContent.items) {
      const item = rawItem as PdfTextItem;
      if (typeof item.str !== 'string') continue;
      const y = Array.isArray(item.transform) ? item.transform[5] : null;

      if (lastY !== null && y !== null && Math.abs(y - lastY) > 6) {
        if (currentLine.trim()) lines.push(currentLine.trim());
        currentLine = item.str;
      } else {
        currentLine += (currentLine && item.str ? ' ' : '') + item.str;
      }

      if (item.hasEOL) {
        if (currentLine.trim()) lines.push(currentLine.trim());
        currentLine = '';
      }
      if (y !== null) lastY = y;
    }
    if (currentLine.trim()) lines.push(currentLine.trim());

    const cleanedLines = lines.map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
    if (cleanedLines.length > 0) {
      allPagesParagraphs.push({ pageNum, paragraphs: cleanedLines });
    }
  }

  if (allPagesParagraphs.length === 0) {
    throw new Error('لم يتم العثور على نص مقروء داخل ملف PDF (قد يكون ملفاً مصوراً بدون نص).');
  }

  // Group pages cleanly into chapters (10 pages per chapter for smooth reading)
  const pagesPerChapter = allPagesParagraphs.length <= 12 ? allPagesParagraphs.length : 10;
  const chapters: ParsedEpubChapter[] = [];

  for (let i = 0; i < allPagesParagraphs.length; i += pagesPerChapter) {
    const group = allPagesParagraphs.slice(i, i + pagesPerChapter);
    const startPage = group[0].pageNum;
    const endPage = group[group.length - 1].pageNum;
    const chapterIndex = chapters.length + 1;
    chapters.push({
      id: `ch_${chapterIndex}`,
      title:
        allPagesParagraphs.length <= 12
          ? 'محتوى الكتاب'
          : `الفصل ${chapterIndex} (ص ${startPage} - ${endPage})`,
      paragraphs: group.flatMap((g) => g.paragraphs),
    });
  }

  return {
    title: baseTitle,
    description: '',
    coverDataUrl,
    chapters,
  };
}
