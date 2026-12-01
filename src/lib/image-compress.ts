// Client-side image compression for audit photos.
// Downscales to a max dimension and re-encodes as JPEG at a quality that
// keeps text/labels legible while dramatically reducing upload size.

export type CompressOptions = {
  maxDimension?: number; // longest edge in px
  quality?: number; // 0..1 JPEG quality
  mimeType?: "image/jpeg" | "image/webp";
};

const DEFAULTS: Required<CompressOptions> = {
  maxDimension: 1600,
  quality: 0.8,
  mimeType: "image/jpeg",
};

async function loadBitmap(file: File): Promise<{ width: number; height: number; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void; close: () => void }> {
  // Prefer createImageBitmap (respects EXIF orientation in modern browsers)
  if (typeof createImageBitmap === "function") {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: "from-image" } as ImageBitmapOptions);
      return {
        width: bmp.width,
        height: bmp.height,
        draw: (ctx, w, h) => ctx.drawImage(bmp, 0, 0, w, h),
        close: () => bmp.close?.(),
      };
    } catch {
      // fall through to <img> fallback
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Failed to decode image"));
      el.src = url;
    });
    return {
      width: img.naturalWidth,
      height: img.naturalHeight,
      draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
      close: () => URL.revokeObjectURL(url),
    };
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  }
}

/**
 * Compress an image file for audit storage. Returns the original file if
 * compression would not shrink it (e.g. already small) or if the input is
 * not a raster image we can decode (e.g. HEIC on some browsers, SVG).
 */
export async function compressImage(file: File, opts: CompressOptions = {}): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  // Skip GIF/SVG — canvas would drop animation / rasterize vectors poorly.
  if (file.type === "image/gif" || file.type === "image/svg+xml") return file;

  const { maxDimension, quality, mimeType } = { ...DEFAULTS, ...opts };

  let src: Awaited<ReturnType<typeof loadBitmap>>;
  try {
    src = await loadBitmap(file);
  } catch {
    return file; // fall back to original
  }

  try {
    const longest = Math.max(src.width, src.height);
    const scale = longest > maxDimension ? maxDimension / longest : 1;
    const targetW = Math.round(src.width * scale);
    const targetH = Math.round(src.height * scale);

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    src.draw(ctx, targetW, targetH);

    const blob: Blob | null = await new Promise((resolve) => canvas.toBlob(resolve, mimeType, quality));
    if (!blob) return file;
    // If compression didn't help (small originals), keep the original.
    if (blob.size >= file.size && scale === 1) return file;

    const ext = mimeType === "image/webp" ? "webp" : "jpg";
    const baseName = file.name.replace(/\.[^.]+$/, "") || "photo";
    return new File([blob], `${baseName}.${ext}`, { type: mimeType, lastModified: Date.now() });
  } finally {
    src.close();
  }
}
