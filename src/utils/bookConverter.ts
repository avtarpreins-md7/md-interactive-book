import JSZip from 'jszip';
import { jsPDF } from 'jspdf';
import { ParsedEpubChapter } from './epubParser';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function isHeadingLine(line: string): boolean {
  return /^(الفصل|الباب|القسم|المقدمة|الخاتمة|Chapter|Part|Section|#)\b/i.test(line.trim());
}

/**
 * Converts raw formatted text into structured chapters while preserving paragraph formatting.
 */
export function convertRawTextToChapters(
  rawText: string,
  fallbackChapterTitle = 'الفصل الأول'
): ParsedEpubChapter[] {
  const normalized = rawText.replace(/\r\n/g, '\n').trim();
  if (!normalized) {
    throw new Error('يرجى كتابة أو رفع نص لتحويله إلى كتاب.');
  }

  // Preserve paragraph formatting: split on blank lines or single newlines cleanly
  const rawLines = normalized.split('\n');
  const chapters: ParsedEpubChapter[] = [];
  let currentTitle = fallbackChapterTitle.trim() || 'الفصل الأول';
  let currentParagraphs: string[] = [];
  let foundExplicitHeadings = false;

  const flushChapter = () => {
    if (currentParagraphs.length > 0) {
      chapters.push({
        id: `ch_${chapters.length + 1}`,
        title: currentTitle,
        paragraphs: currentParagraphs,
      });
      currentParagraphs = [];
    }
  };

  for (const line of rawLines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    if (isHeadingLine(trimmed) && trimmed.length <= 90) {
      if (currentParagraphs.length > 0) {
        flushChapter();
      }
      currentTitle = trimmed.replace(/^#+\s*/, '').trim();
      foundExplicitHeadings = true;
    } else {
      currentParagraphs.push(trimmed);
    }
  }
  flushChapter();

  // If no explicit headings were used and text is long, optionally keep single named chapter or clean chunks
  if (!foundExplicitHeadings && chapters.length === 1) {
    chapters[0].title = fallbackChapterTitle.trim() || 'الفصل الأول';
  }

  if (chapters.length === 0) {
    throw new Error('النص المدخل لا يحتوي على فقرات صالحة.');
  }

  return chapters;
}

function base64DataUrlToUint8Array(dataUrl: string): Uint8Array | null {
  try {
    const idx = dataUrl.indexOf('base64,');
    if (idx === -1) return null;
    const b64 = dataUrl.slice(idx + 7);
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

export async function generateEpubBlob(params: {
  title: string;
  authorName: string;
  description?: string;
  coverDataUrl?: string;
  chapters: { title: string; paragraphs: string[] }[];
}): Promise<Blob> {
  const zip = new JSZip();
  const bookUuid = `urn:uuid:${
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`
  }`;

  // 1. Mimetype MUST be uncompressed and first
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });

  // 2. META-INF/container.xml
  zip.file(
    'META-INF/container.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`
  );

  // 3. CSS
  zip.file(
    'OEBPS/styles.css',
    `body {
  font-family: "Amiri", "Cairo", serif;
  direction: rtl;
  text-align: right;
  line-height: 1.9;
  margin: 1.5em;
  color: #1e1e1e;
}
h1, h2 {
  color: #2b1c11;
  border-bottom: 1px solid #d4af37;
  padding-bottom: 0.4em;
  margin-bottom: 1em;
}
p {
  margin-bottom: 1em;
  font-size: 1.05em;
}
.cover-box {
  text-align: center;
  margin-top: 2em;
}
.cover-box img {
  max-width: 100%;
  max-height: 85vh;
}`
  );

  const manifestItems: string[] = [
    '<item id="css" href="styles.css" media-type="text/css"/>',
    '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>',
    '<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>',
  ];
  const spineItems: string[] = [];
  const navLinks: string[] = [];
  const ncxNavPoints: string[] = [];

  // Optional Cover Image
  const coverBytes = params.coverDataUrl ? base64DataUrlToUint8Array(params.coverDataUrl) : null;
  let coverMetaTag = '';
  if (coverBytes) {
    zip.file('OEBPS/cover.jpg', coverBytes);
    manifestItems.push(
      '<item id="cover-image" href="cover.jpg" media-type="image/jpeg" properties="cover-image"/>'
    );
    manifestItems.push(
      '<item id="cover-page" href="cover.xhtml" media-type="application/xhtml+xml"/>'
    );
    zip.file(
      'OEBPS/cover.xhtml',
      `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8"/>
  <title>${escapeXml(params.title)}</title>
  <link rel="stylesheet" type="text/css" href="styles.css"/>
</head>
<body>
  <div class="cover-box">
    <img src="cover.jpg" alt="${escapeXml(params.title)}"/>
    <h1>${escapeXml(params.title)}</h1>
    <p>${escapeXml(params.authorName)}</p>
  </div>
</body>
</html>`
    );
    spineItems.push('<itemref idref="cover-page"/>');
    coverMetaTag = '<meta name="cover" content="cover-image"/>';
  }

  // Chapters
  params.chapters.forEach((ch, idx) => {
    const num = idx + 1;
    const chId = `ch${num}`;
    const chHref = `chapter_${num}.xhtml`;
    manifestItems.push(
      `<item id="${chId}" href="${chHref}" media-type="application/xhtml+xml"/>`
    );
    spineItems.push(`<itemref idref="${chId}"/>`);
    navLinks.push(`<li><a href="${chHref}">${escapeXml(ch.title)}</a></li>`);
    ncxNavPoints.push(
      `<navPoint id="navPoint-${num}" playOrder="${num}">
        <navLabel><text>${escapeXml(ch.title)}</text></navLabel>
        <content src="${chHref}"/>
      </navPoint>`
    );

    const paragraphsHtml = ch.paragraphs.map((p) => `  <p>${escapeXml(p)}</p>`).join('\n');
    zip.file(
      `OEBPS/${chHref}`,
      `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8"/>
  <title>${escapeXml(ch.title)}</title>
  <link rel="stylesheet" type="text/css" href="styles.css"/>
</head>
<body>
  <h2>${escapeXml(ch.title)}</h2>
${paragraphsHtml}
</body>
</html>`
    );
  });

  // Nav XHTML
  zip.file(
    'OEBPS/nav.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8"/>
  <title>الفهرس</title>
  <link rel="stylesheet" type="text/css" href="styles.css"/>
</head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>فهرس الكتاب</h1>
    <ol>
      ${navLinks.join('\n      ')}
    </ol>
  </nav>
</body>
</html>`
  );

  // NCX
  zip.file(
    'OEBPS/toc.ncx',
    `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head>
    <meta name="dtb:uid" content="${bookUuid}"/>
  </head>
  <docTitle><text>${escapeXml(params.title)}</text></docTitle>
  <navMap>
    ${ncxNavPoints.join('\n    ')}
  </navMap>
</ncx>`
  );

  // OPF
  zip.file(
    'OEBPS/content.opf',
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="BookId" xml:lang="ar">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="BookId">${bookUuid}</dc:identifier>
    <dc:title>${escapeXml(params.title)}</dc:title>
    <dc:creator>${escapeXml(params.authorName)}</dc:creator>
    <dc:language>ar</dc:language>
    ${params.description ? `<dc:description>${escapeXml(params.description)}</dc:description>` : ''}
    <meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d+Z$/, 'Z')}</meta>
    ${coverMetaTag}
  </metadata>
  <manifest>
    ${manifestItems.join('\n    ')}
  </manifest>
  <spine toc="ncx" page-progression-direction="rtl">
    ${spineItems.join('\n    ')}
  </spine>
</package>`
  );

  return zip.generateAsync({
    type: 'blob',
    mimeType: 'application/epub+zip',
  });
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

/**
 * Renders formatted Arabic & LTR chapters via high-DPI HTML5 Canvas into a genuine A4 PDF Blob.
 * Preserves native Arabic ligatures, punctuation, and RTL layout completely locally.
 */
export async function generatePdfBlob(params: {
  title: string;
  authorName: string;
  description?: string;
  coverDataUrl?: string;
  chapters: { title: string; paragraphs: string[] }[];
}): Promise<Blob> {
  const pageW = 1190; // 2x A4 ~150dpi
  const pageH = 1684;
  const marginX = 110;
  const topY = 140;
  const bottomY = pageH - 120;
  const maxTextW = pageW - marginX * 2;

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
    compress: true,
  });
  const pdfPageW = pdf.internal.pageSize.getWidth();
  const pdfPageH = pdf.internal.pageSize.getHeight();

  const canvas = document.createElement('canvas');
  canvas.width = pageW;
  canvas.height = pageH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('تعذر إنشاء مستند PDF.');

  const isArabic = (s: string) => /[\u0600-\u06FF]/.test(s);

  // Page 1: Cover Page
  ctx.fillStyle = '#070B17';
  ctx.fillRect(0, 0, pageW, pageH);
  ctx.strokeStyle = '#D4AF37';
  ctx.lineWidth = 6;
  ctx.strokeRect(48, 48, pageW - 96, pageH - 96);

  let coverTextStartY = 480;
  if (params.coverDataUrl) {
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const im = new Image();
        im.onload = () => resolve(im);
        im.onerror = reject;
        im.src = params.coverDataUrl!;
      });
      const maxImgW = 540;
      const maxImgH = 740;
      const sc = Math.min(maxImgW / img.width, maxImgH / img.height);
      const dw = img.width * sc;
      const dh = img.height * sc;
      ctx.drawImage(img, (pageW - dw) / 2, 160, dw, dh);
      ctx.strokeStyle = '#D4AF37';
      ctx.lineWidth = 4;
      ctx.strokeRect((pageW - dw) / 2, 160, dw, dh);
      coverTextStartY = 160 + dh + 110;
    } catch {
      coverTextStartY = 520;
    }
  }

  ctx.fillStyle = '#F3E5AB';
  ctx.textAlign = 'center';
  ctx.direction = isArabic(params.title) ? 'rtl' : 'ltr';
  ctx.font = 'bold 58px Cairo, sans-serif';
  const titleLines = wrapTextLines(ctx, params.title, maxTextW);
  titleLines.forEach((line, idx) => {
    ctx.fillText(line, pageW / 2, coverTextStartY + idx * 78);
  });

  const authorY = coverTextStartY + titleLines.length * 78 + 40;
  ctx.fillStyle = '#CBD5E1';
  ctx.font = 'bold 34px Cairo, sans-serif';
  ctx.fillText(params.authorName, pageW / 2, authorY);

  if (params.description) {
    ctx.fillStyle = '#94A3B8';
    ctx.font = '26px Cairo, sans-serif';
    const descLines = wrapTextLines(ctx, params.description, maxTextW - 100).slice(0, 4);
    descLines.forEach((line, idx) => {
      ctx.fillText(line, pageW / 2, authorY + 75 + idx * 42);
    });
  }

  pdf.addImage(canvas.toDataURL('image/jpeg', 0.88), 'JPEG', 0, 0, pdfPageW, pdfPageH);

  // Content Pages
  let pageCount = 1;

  const startFreshContentPage = (chapterTitle: string) => {
    ctx.fillStyle = '#FFFDF8';
    ctx.fillRect(0, 0, pageW, pageH);

    // Header accent
    ctx.fillStyle = '#6D4C24';
    ctx.font = 'bold 22px Cairo, sans-serif';
    ctx.textAlign = 'right';
    ctx.direction = 'rtl';
    ctx.fillText(params.title, pageW - marginX, 78);

    ctx.textAlign = 'left';
    ctx.fillText(chapterTitle.slice(0, 45), marginX, 78);

    ctx.strokeStyle = '#D4AF37';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(marginX, 96);
    ctx.lineTo(pageW - marginX, 96);
    ctx.stroke();

    pageCount += 1;
    // Page footer number
    ctx.fillStyle = '#64748B';
    ctx.font = '20px Cairo, sans-serif';
    ctx.textAlign = 'center';
    ctx.direction = 'rtl';
    ctx.fillText(`صفحة ${pageCount - 1}`, pageW / 2, pageH - 55);
  };

  for (const ch of params.chapters) {
    startFreshContentPage(ch.title);
    let y = topY + 20;

    // Chapter heading
    const rtlChapter = isArabic(ch.title);
    ctx.fillStyle = '#2B1C11';
    ctx.font = 'bold 40px Amiri, Cairo, serif';
    ctx.direction = rtlChapter ? 'rtl' : 'ltr';
    ctx.textAlign = rtlChapter ? 'right' : 'left';
    const chLines = wrapTextLines(ctx, ch.title, maxTextW);
    for (const hl of chLines) {
      ctx.fillText(hl, rtlChapter ? pageW - marginX : marginX, y);
      y += 56;
    }

    ctx.strokeStyle = '#D4AF37';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(marginX, y - 24);
    ctx.lineTo(pageW - marginX, y - 24);
    ctx.stroke();
    y += 30;

    // Paragraphs
    ctx.fillStyle = '#1E293B';
    ctx.font = '30px Amiri, Cairo, sans-serif';

    for (const para of ch.paragraphs) {
      const rtlPara = isArabic(para);
      ctx.direction = rtlPara ? 'rtl' : 'ltr';
      ctx.textAlign = rtlPara ? 'right' : 'left';
      const lines = wrapTextLines(ctx, para, maxTextW);

      for (const line of lines) {
        if (y > bottomY) {
          pdf.addPage();
          pdf.addImage(
            canvas.toDataURL('image/jpeg', 0.88),
            'JPEG',
            0,
            0,
            pdfPageW,
            pdfPageH
          );
          startFreshContentPage(ch.title);
          ctx.fillStyle = '#1E293B';
          ctx.font = '30px Amiri, Cairo, sans-serif';
          ctx.direction = rtlPara ? 'rtl' : 'ltr';
          ctx.textAlign = rtlPara ? 'right' : 'left';
          y = topY + 10;
        }
        ctx.fillText(line, rtlPara ? pageW - marginX : marginX, y);
        y += 48;
      }
      y += 22; // paragraph spacing
    }

    pdf.addPage();
    pdf.addImage(canvas.toDataURL('image/jpeg', 0.88), 'JPEG', 0, 0, pdfPageW, pdfPageH);
  }

  return pdf.output('blob');
}

export function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
