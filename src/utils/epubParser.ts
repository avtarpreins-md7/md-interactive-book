import JSZip from 'jszip';
import { resizeCoverImageToJpeg } from './imageResize';

export interface ParsedEpubChapter {
  id: string;
  title: string;
  paragraphs: string[];
}

export interface ParsedEpubResult {
  title: string;
  description: string;
  coverDataUrl: string;
  chapters: ParsedEpubChapter[];
}

function resolveZipPath(baseDir: string, relativePath: string): string {
  const cleanRel = decodeURIComponent(relativePath.split('#')[0].split('?')[0]).replace(/^\/+/, '');
  if (!baseDir) return cleanRel;
  const parts = `${baseDir}/${cleanRel}`.split('/');
  const resolved: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') resolved.pop();
    else resolved.push(part);
  }
  return resolved.join('/');
}

function getZipFileCaseInsensitive(zip: JSZip, targetPath: string): JSZip.JSZipObject | null {
  const direct = zip.file(targetPath);
  if (direct) return direct;
  const lower = targetPath.toLowerCase();
  const matchKey = Object.keys(zip.files).find((k) => k.toLowerCase() === lower);
  return matchKey ? zip.files[matchKey] : null;
}

function extractReadableTextFromHtml(html: string): { heading: string; paragraphs: string[] } {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');

  // Remove non-reading elements
  doc.querySelectorAll('script, style, svg, noscript').forEach((el) => el.remove());

  const h1 = doc.querySelector('h1, h2, title');
  const heading = h1?.textContent?.replace(/\s+/g, ' ').trim() || '';

  const blockNodes = Array.from(
    doc.body?.querySelectorAll('h1, h2, h3, h4, h5, h6, p, li, blockquote') || []
  );

  const paragraphs: string[] = [];
  const seen = new Set<string>();

  for (const node of blockNodes) {
    // Skip nested blocks that are already captured inside another block
    if (node.parentElement && ['P', 'LI', 'BLOCKQUOTE'].includes(node.parentElement.tagName)) {
      continue;
    }
    const text = (node.textContent || '').replace(/\s+/g, ' ').trim();
    if (text.length > 0 && !seen.has(`${paragraphs.length}:${text}`)) {
      seen.add(`${paragraphs.length}:${text}`);
      paragraphs.push(text);
    }
  }

  // Fallback for EPUBs using plain <div> or <br> text without <p> tags
  if (paragraphs.length === 0 && doc.body) {
    const rawLines = (doc.body.textContent || '')
      .split(/\n+/)
      .map((l) => l.replace(/\s+/g, ' ').trim())
      .filter((l) => l.length > 0);
    paragraphs.push(...rawLines);
  }

  return { heading, paragraphs };
}

export async function parseEpubFile(file: File): Promise<ParsedEpubResult> {
  const zip = await JSZip.loadAsync(file);

  // 1. Locate OPF path via META-INF/container.xml
  let opfPath = '';
  const containerFile = getZipFileCaseInsensitive(zip, 'META-INF/container.xml');
  if (containerFile) {
    const containerXml = await containerFile.async('text');
    const containerDoc = new DOMParser().parseFromString(containerXml, 'application/xml');
    const rootfile = containerDoc.querySelector('rootfile');
    opfPath = rootfile?.getAttribute('full-path') || '';
  }

  if (!opfPath) {
    const fallbackOpf = Object.keys(zip.files).find((f) => f.toLowerCase().endsWith('.opf'));
    if (!fallbackOpf) {
      throw new Error('ملف EPUB غير مكتمل (لم يتم العثور على بنية الكتاب OPF).');
    }
    opfPath = fallbackOpf;
  }

  const opfFile = getZipFileCaseInsensitive(zip, opfPath);
  if (!opfFile) {
    throw new Error('تعذر قراءة فهرس الكتاب داخل ملف EPUB.');
  }

  const opfDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/')) : '';
  const opfXml = await opfFile.async('text');
  const opfDoc = new DOMParser().parseFromString(opfXml, 'application/xml');

  const rawTitle =
    opfDoc.querySelector('title')?.textContent?.trim() ||
    file.name.replace(/\.epub$/i, '').trim() ||
    'كتاب جديد';

  const rawDescription =
    opfDoc.querySelector('description')?.textContent?.replace(/\s+/g, ' ').trim() || '';

  // 2. Manifest & Spine
  const manifestById = new Map<string, { href: string; mediaType: string; properties: string }>();
  opfDoc.querySelectorAll('manifest > item').forEach((item) => {
    const id = item.getAttribute('id') || '';
    const href = item.getAttribute('href') || '';
    const mediaType = item.getAttribute('media-type') || '';
    const properties = item.getAttribute('properties') || '';
    if (id && href) {
      manifestById.set(id, { href, mediaType, properties });
    }
  });

  // 3. Optional TOC titles from NCX or EPUB3 nav
  const tocTitlesByPath = new Map<string, string>();
  const ncxItem = Array.from(manifestById.values()).find(
    (m) => m.mediaType === 'application/x-dtbncx+xml' || m.href.toLowerCase().endsWith('.ncx')
  );
  if (ncxItem) {
    const ncxPath = resolveZipPath(opfDir, ncxItem.href);
    const ncxFile = getZipFileCaseInsensitive(zip, ncxPath);
    if (ncxFile) {
      const ncxDir = ncxPath.includes('/') ? ncxPath.slice(0, ncxPath.lastIndexOf('/')) : '';
      const ncxDoc = new DOMParser().parseFromString(await ncxFile.async('text'), 'application/xml');
      ncxDoc.querySelectorAll('navPoint').forEach((np) => {
        const label = np.querySelector('navLabel > text')?.textContent?.trim();
        const src = np.querySelector('content')?.getAttribute('src');
        if (label && src) {
          const fullSrc = resolveZipPath(ncxDir, src);
          if (!tocTitlesByPath.has(fullSrc)) tocTitlesByPath.set(fullSrc, label);
        }
      });
    }
  }

  const navItem = Array.from(manifestById.values()).find((m) =>
    m.properties.split(/\s+/).includes('nav')
  );
  if (navItem) {
    const navPath = resolveZipPath(opfDir, navItem.href);
    const navFile = getZipFileCaseInsensitive(zip, navPath);
    if (navFile) {
      const navDir = navPath.includes('/') ? navPath.slice(0, navPath.lastIndexOf('/')) : '';
      const navDoc = new DOMParser().parseFromString(await navFile.async('text'), 'text/html');
      navDoc.querySelectorAll('nav a[href]').forEach((a) => {
        const label = a.textContent?.replace(/\s+/g, ' ').trim();
        const href = a.getAttribute('href');
        if (label && href) {
          const fullSrc = resolveZipPath(navDir, href);
          if (!tocTitlesByPath.has(fullSrc)) tocTitlesByPath.set(fullSrc, label);
        }
      });
    }
  }

  // 4. Try extracting embedded cover image
  let coverDataUrl = '';
  const metaCoverId = opfDoc
    .querySelector('metadata > meta[name="cover"]')
    ?.getAttribute('content');
  const coverManifestItem =
    (metaCoverId ? manifestById.get(metaCoverId) : undefined) ||
    Array.from(manifestById.values()).find((m) => m.properties.includes('cover-image')) ||
    Array.from(manifestById.entries()).find(
      ([id, m]) => m.mediaType.startsWith('image/') && id.toLowerCase().includes('cover')
    )?.[1];

  if (coverManifestItem && coverManifestItem.mediaType.startsWith('image/')) {
    const coverPath = resolveZipPath(opfDir, coverManifestItem.href);
    const coverFile = getZipFileCaseInsensitive(zip, coverPath);
    if (coverFile) {
      try {
        const blob = await coverFile.async('blob');
        coverDataUrl = await resizeCoverImageToJpeg(blob);
      } catch {
        coverDataUrl = '';
      }
    }
  }

  // 5. Extract Spine Chapters
  const spineIds: string[] = [];
  opfDoc.querySelectorAll('spine > itemref').forEach((ref) => {
    const idref = ref.getAttribute('idref');
    if (idref) spineIds.push(idref);
  });

  const chapters: ParsedEpubChapter[] = [];
  let chapterCounter = 0;

  for (const idref of spineIds) {
    const item = manifestById.get(idref);
    if (!item) continue;
    // Skip nav document itself if listed in spine unless it's the only content
    if (item.properties.split(/\s+/).includes('nav') && spineIds.length > 1) continue;

    const fullPath = resolveZipPath(opfDir, item.href);
    const chapterFile = getZipFileCaseInsensitive(zip, fullPath);
    if (!chapterFile) continue;

    const html = await chapterFile.async('text');
    const { heading, paragraphs } = extractReadableTextFromHtml(html);
    if (paragraphs.length === 0) continue;

    chapterCounter += 1;
    const tocTitle = tocTitlesByPath.get(fullPath);
    const chapterTitle =
      tocTitle ||
      (heading && heading.length <= 100 && heading.toLowerCase() !== rawTitle.toLowerCase()
        ? heading
        : `الفصل ${chapterCounter}`);

    chapters.push({
      id: `ch_${chapterCounter}`,
      title: chapterTitle,
      paragraphs,
    });
  }

  if (chapters.length === 0) {
    throw new Error('لم يتم العثور على نصوص مقروءة داخل ملف EPUB.');
  }

  return {
    title: rawTitle,
    description: rawDescription,
    coverDataUrl,
    chapters,
  };
}
