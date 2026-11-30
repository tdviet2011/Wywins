// Thu nhỏ ảnh minh họa ngay trên trình duyệt (tối đa 960px, JPEG) để nhúng vào slide mà không làm bài giảng quá nặng.
export async function resizeImage(file: File, maxSide = 960, quality = 0.8): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Hãy chọn một tệp ảnh');
  if (file.size > 8 * 1024 * 1024) throw new Error('Ảnh quá lớn (tối đa 8MB)');
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  const url = c.toDataURL('image/jpeg', quality);
  if (url.length > 400_000) throw new Error('Ảnh vẫn còn nặng sau khi thu nhỏ, hãy chọn ảnh khác');
  return url;
}
