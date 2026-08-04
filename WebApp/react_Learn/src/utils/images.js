import { apiOrigin } from "../api/client.js";

export const DEFAULT_PRODUCT_IMAGE = "/product-placeholder.svg";

export function resolveImageUrl(imagePath) {
  if (!imagePath) return DEFAULT_PRODUCT_IMAGE;
  if (/^https?:\/\//i.test(imagePath)) return imagePath;
  return `${apiOrigin}${imagePath}`;
}

// Swaps a broken/404'd image (not just a missing one — resolveImageUrl already
// handles that) to the same default placeholder, so a bad URL never shows a
// browser's broken-image icon.
export function handleImageError(event) {
  if (event.currentTarget.src.endsWith(DEFAULT_PRODUCT_IMAGE)) return;
  event.currentTarget.src = DEFAULT_PRODUCT_IMAGE;
}
