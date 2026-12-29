/**
 * Client-side Canvas image compressor.
 * Compresses any uploaded image to strictly <= 500KB (target 460KB for safety margin).
 */
export async function compressImageUnder500KB(
  file: File,
  maxBytes: number = 460 * 1024
): Promise<{ file: File; originalSize: number; compressedSize: number }> {
  const originalSize = file.size;

  // Load image via ObjectURL
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    const url = URL.createObjectURL(file);
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('无法读取该图片，请确认文件未损坏'));
    };
    image.src = url;
  });

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('浏览器不支持图片压缩');
  }

  const renderToBlob = (maxDim: number, quality: number): Promise<Blob> => {
    let { width, height } = img;
    if (width > maxDim || height > maxDim) {
      if (width >= height) {
        height = Math.round((height * maxDim) / width);
        width = maxDim;
      } else {
        width = Math.round((width * maxDim) / height);
        height = maxDim;
      }
    }
    canvas.width = Math.max(1, width);
    canvas.height = Math.max(1, height);
    // White background so transparent PNGs convert cleanly to JPEG
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    return new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error('图片压缩失败'));
        },
        'image/jpeg',
        quality
      );
    });
  };

  // Progressive dimension + quality reduction until <= maxBytes (460KB, strictly < 500KB)
  const dimensionSteps = [1600, 1280, 1024, 800, 640];
  const qualitySteps = [0.85, 0.72, 0.6, 0.48, 0.36, 0.25];

  let bestBlob: Blob | null = null;
  for (const dim of dimensionSteps) {
    for (const q of qualitySteps) {
      const blob = await renderToBlob(dim, q);
      bestBlob = blob;
      if (blob.size <= maxBytes) {
        const baseName = file.name.replace(/\.[^.]+$/, '') || 'image';
        const compressedFile = new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' });
        return {
          file: compressedFile,
          originalSize,
          compressedSize: blob.size,
        };
      }
    }
  }

  if (!bestBlob || bestBlob.size > 500 * 1024) {
    throw new Error('图片体积过大，压缩后仍超过 500KB，请更换较小图片');
  }

  const baseName = file.name.replace(/\.[^.]+$/, '') || 'image';
  const compressedFile = new File([bestBlob], `${baseName}.jpg`, { type: 'image/jpeg' });
  return {
    file: compressedFile,
    originalSize,
    compressedSize: bestBlob.size,
  };
}

export function sanitizeImageList(images: unknown): string[] {
  if (!Array.isArray(images)) return [];
  return images
    .filter((u): u is string => typeof u === 'string' && /^\/api\/supply-demand\/image\/[a-zA-Z0-9_\-\.]+$/.test(u))
    .slice(0, 3);
}
