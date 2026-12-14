export interface CompressedPhoto {
  buffer: ArrayBuffer;
  mimeType: string;
  fileName: string;
  sizeBytes: number;
}

const MAX_DIMENSION = 1280;
const JPEG_QUALITY = 0.78;

/**
 * Redimensiona y comprime fotos tomadas con la cámara del celular antes de persistirlas
 * en IndexedDB. Reduce un JPG típico de 4-8 MB a ~150-250 KB, evitando saturar la cuota
 * de almacenamiento en iOS Safari y acelerando la sincronización en redes rurales lentas.
 */
export async function compressCameraPhoto(file: File): Promise<CompressedPhoto> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    const buffer = await file.arrayBuffer();
    return {
      buffer,
      mimeType: file.type || 'image/jpeg',
      fileName: file.name || 'photo.jpg',
      sizeBytes: buffer.byteLength,
    };
  }

  try {
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = objectUrl;
      });

      let { width, height } = img;
      if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
        const scale = Math.min(MAX_DIMENSION / width, MAX_DIMENSION / height);
        width = Math.round(width * scale);
        height = Math.round(height * scale);
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Canvas 2D no disponible');
      }

      ctx.drawImage(img, 0, 0, width, height);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY),
      );
      if (!blob) {
        throw new Error('No se pudo comprimir la imagen');
      }

      const buffer = await blob.arrayBuffer();
      const baseName = file.name ? file.name.replace(/\.[^.]+$/, '') : 'monitoreo';
      return {
        buffer,
        mimeType: 'image/jpeg',
        fileName: `${baseName}.jpg`,
        sizeBytes: buffer.byteLength,
      };
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch {
    // Fallback si el navegador no soporta decodificar el formato (ej. HEIC en desktop)
    const buffer = await file.arrayBuffer();
    return {
      buffer,
      mimeType: file.type || 'image/jpeg',
      fileName: file.name || 'monitoreo.jpg',
      sizeBytes: buffer.byteLength,
    };
  }
}
