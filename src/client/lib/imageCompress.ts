/**
 * 촬영한 사진을 서버로 보내기 전에 줄인다(긴 변 1280px, 1.5MB 미만). 사진 판독이 켜졌을 때만 쓴다.
 */

export const MAX_EDGE = 1280;
export const MAX_BYTES = 1_500_000;

export function fitWithin(width: number, height: number, max = MAX_EDGE) {
  const ratio = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * ratio)), height: Math.max(1, Math.round(height * ratio)) };
}

const toBlob = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('encode failed'))), 'image/jpeg', quality));

const toBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

export async function compressImage(source: Blob | HTMLVideoElement): Promise<{ imageBase64: string; mimeType: 'image/jpeg' }> {
  const image = source instanceof Blob ? await createImageBitmap(source, { imageOrientation: 'from-image' }) : source;
  const size = image instanceof ImageBitmap ? fitWithin(image.width, image.height) : fitWithin(image.videoWidth, image.videoHeight);
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('canvas unavailable');
  context.drawImage(image, 0, 0, size.width, size.height);
  if (image instanceof ImageBitmap) image.close();
  for (const quality of [0.8, 0.65, 0.5, 0.35]) {
    const blob = await toBlob(canvas, quality);
    if (blob.size < MAX_BYTES) return { imageBase64: await toBase64(blob), mimeType: 'image/jpeg' };
  }
  throw new Error('too large');
}
