'use client';

// This is our custom image loader for Next.js
// An image loader takes a relative image URL and gives the final image URL
// This is needed since next.js creates images of different sizes for different screen resolutions and can return the right one
export default function customImageLoader({ src, width, quality }) {
  if (src.startsWith('http')) {
    // external URL image (e.g. to google profile photos)
    // Google user content supports a size suffix such as "=s96-c". Rewrite it
    // to the requested width so next/image can generate a real srcSet. Without
    // this, next/image warns that the loader does not implement width because
    // the URL never changes. If no size suffix is present we return the URL
    // unchanged (we cannot resize arbitrary third-party images ourselves).
    return src.replace(/=s(\d+)([^/]*)$/, `=s${width}$2`);
  } else {
    if (src.startsWith('/')) {
      // trim off any starting /
      src = src.slice(1);
    }
    const baseURL =
      process.env.NEXT_PUBLIC_API_BASE_URL ||
      (process.env.NEXT_PUBLIC_HOSTNAME === 'localhost'
        ? `http://${process.env.NEXT_PUBLIC_HOSTNAME}:${process.env.NEXT_PUBLIC_DEV_PORT}`
        : `https://${process.env.NEXT_PUBLIC_HOSTNAME}`);
    return `${baseURL}/${src}?w=${width}&q=${quality || 75}`;
  }
}
