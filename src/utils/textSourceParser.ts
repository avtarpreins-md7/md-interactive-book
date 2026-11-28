import mammoth from 'mammoth';

export async function parseTextOrWordFile(file: File): Promise<string> {
  const lower = file.name.toLowerCase();

  if (lower.endsWith('.txt')) {
    const text = await file.text();
    const cleaned = text.replace(/\r\n/g, '\n').trim();
    if (!cleaned) {
      throw new Error('ملف TXT فارغ ولا يحتوي على نص.');
    }
    return cleaned;
  }

  if (lower.endsWith('.docx')) {
    const arrayBuffer = await file.arrayBuffer();
    const result = await mammoth.extractRawText({ arrayBuffer });
    const cleaned = result.value.replace(/\r\n/g, '\n').trim();
    if (!cleaned) {
      throw new Error('لم يتم العثور على نص مقروء داخل ملف Word.');
    }
    return cleaned;
  }

  throw new Error('يرجى رفع ملف بصيغة Word (.docx) أو ملف نصي (.txt).');
}
