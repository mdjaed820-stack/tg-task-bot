/**
 * Client-side HTML5 Canvas image compressor for manual screenshot proofs.
 * Resizes to maxWidth (default 600px) and encodes as JPEG (quality 0.6) -> ~20-40 KB Base64 data URI.
 */
export async function compressScreenshotToBase64(
  file: File,
  maxWidth = 600,
  quality = 0.6
): Promise<{ dataUrl: string; sizeKb: number }> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file (PNG, JPG, or WebP).');
  }

  const imageBitmap = await new Promise<HTMLImageElement>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Could not decode the selected image.'));
      img.src = typeof reader.result === 'string' ? reader.result : '';
    };
    reader.onerror = () => reject(new Error('Unable to read the selected file.'));
    reader.readAsDataURL(file);
  });

  const srcWidth = imageBitmap.naturalWidth || imageBitmap.width;
  const srcHeight = imageBitmap.naturalHeight || imageBitmap.height;
  if (!srcWidth || !srcHeight) {
    throw new Error('Selected image has invalid dimensions.');
  }

  const scale = srcWidth > maxWidth ? maxWidth / srcWidth : 1;
  const targetWidth = Math.max(1, Math.round(srcWidth * scale));
  const targetHeight = Math.max(1, Math.round(srcHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser canvas is unavailable for image compression.');
  }

  // Paint neutral dark background in case of transparent PNG before JPEG encoding
  ctx.fillStyle = '#0b0f19';
  ctx.fillRect(0, 0, targetWidth, targetHeight);
  ctx.drawImage(imageBitmap, 0, 0, targetWidth, targetHeight);

  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  const base64Part = dataUrl.split(',')[1] || '';
  const sizeBytes = Math.ceil((base64Part.length * 3) / 4);
  const sizeKb = Math.max(1, Math.round(sizeBytes / 1024));

  return { dataUrl, sizeKb };
}
