import { maxPhotoBytes } from '../shared/postcards';

export async function preparePhoto(file: File): Promise<string> {
  if (file.size > 20 * 1024 * 1024) throw Error('请选择 20 MB 以内的照片。');
  if (!['image/jpeg','image/png','image/webp'].includes(file.type)) throw Error('请选择 JPG、PNG 或 WebP 照片。');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    try { await image.decode(); } catch { throw Error('这张照片无法打开，请换一张。'); }
    const canvas = document.createElement('canvas');
    const ratio = 1.6;
    const cropWidth = Math.min(image.naturalWidth, image.naturalHeight * ratio);
    const cropHeight = cropWidth / ratio;
    canvas.width = Math.max(1, Math.round(Math.min(cropWidth,1200)));
    canvas.height = Math.max(1, Math.round(canvas.width/ratio));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw Error('无法处理照片，请重新选择。');
    ctx.fillStyle = '#f7f1e3';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(image,(image.naturalWidth-cropWidth)/2,(image.naturalHeight-cropHeight)/2,cropWidth,cropHeight,0,0,canvas.width,canvas.height);
    for (const quality of [.86,.72,.54]) {
      const jpeg = canvas.toDataURL('image/jpeg',quality);
      if (jpeg.startsWith('data:image/jpeg;base64,') && jpeg.length <= 23 + Math.floor(maxPhotoBytes/3)*4) return jpeg;
    }
    throw Error('这张照片太大，请换一张尺寸较小的照片。');
  } finally { URL.revokeObjectURL(url); }
}
