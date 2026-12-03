const sprites = new Map<string, HTMLImageElement>();

export function spriteImage(url: string): HTMLImageElement {
  const cached = sprites.get(url);
  if (cached) return cached;
  const image = new Image();
  image.decoding = "async";
  image.src = url;
  sprites.set(url, image);
  return image;
}
