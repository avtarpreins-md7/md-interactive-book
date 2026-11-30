/**
 * Resize and re-encode an uploaded image Blob/File to a crisp lightweight JPEG data URL.
 * Ensures output remains well below Firestore 500KB limit for coverDataUrl.
 */
export async function resizeCoverImageToJpeg(
  file: Blob,
  maxWidth = 420,
  maxHeight = 600
): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('تعذر قراءة ملف الصورة.'));
      image.src = objectUrl;
    });

    const scale = Math.min(1, maxWidth / img.width, maxHeight / img.height);
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('تعذر معالجة الصورة.');

    ctx.fillStyle = '#0B1633';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    let dataUrl = canvas.toDataURL('image/jpeg', 0.78);
    if (dataUrl.length > 420_000) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.58);
    }
    if (dataUrl.length > 480_000) {
      throw new Error('حجم صورة الغلاف كبير جداً، يرجى اختيار صورة أصغر.');
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Center-crop and resize a user profile avatar into a lightweight 240x240 JPEG
 * returning both a Blob (for Firebase Storage `avatars/{uid}.jpg`) and a Base64 fallback string (< 180KB).
 */
export async function resizeAvatarImage(
  file: Blob,
  targetSize = 240
): Promise<{ blob: Blob; dataUrl: string }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('تعذر قراءة صورة الملف الشخصي.'));
      image.src = objectUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = targetSize;
    canvas.height = targetSize;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('تعذر معالجة الصورة.');

    const minSide = Math.min(img.width, img.height);
    const sx = Math.max(0, Math.floor((img.width - minSide) / 2));
    const sy = Math.max(0, Math.floor((img.height - minSide) / 2));

    ctx.fillStyle = '#0B1633';
    ctx.fillRect(0, 0, targetSize, targetSize);
    ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, targetSize, targetSize);

    let quality = 0.78;
    let dataUrl = canvas.toDataURL('image/jpeg', quality);
    if (dataUrl.length > 160_000) {
      quality = 0.56;
      dataUrl = canvas.toDataURL('image/jpeg', quality);
    }
    if (dataUrl.length > 190_000) {
      throw new Error('حجم الصورة كبير جداً، يرجى اختيار صورة أصغر.');
    }

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('تعذر تحويل الصورة.'))),
        'image/jpeg',
        quality
      );
    });

    return { blob, dataUrl };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
