import { toast } from "sonner";

/** Maximum allowed image upload size: 100 KB (keeps the site fast to load). */
export const MAX_IMAGE_SIZE_KB = 100;
export const MAX_IMAGE_SIZE_BYTES = MAX_IMAGE_SIZE_KB * 1024;

/**
 * Returns true when the file is within the 100 KB limit.
 * Otherwise shows a Bengali warning toast and returns false.
 */
export function isImageSizeOk(file: File): boolean {
  if (file.size > MAX_IMAGE_SIZE_BYTES) {
    toast.error("ফাইল বেশি বড়!", {
      description: `আপনার ফাইলের সাইজ ${(file.size / 1024).toFixed(0)} KB — এটি ১০০ KB এর বেশি। অনুগ্রহ করে ফাইলটি ১০০ KB এর নিচে নিয়ে আসুন।`,
    });
    return false;
  }
  return true;
}
