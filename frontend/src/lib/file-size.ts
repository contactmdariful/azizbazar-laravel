import { toast } from "sonner";

// The old 100 KB cap existed only to keep a hosted (Supabase) storage quota small. Now that
// product-images/branding storage is self-hosted (StorageController.php: those two buckets already
// have NO server-side max -- `'product-images' => [true, null]`), there's no quota to protect, so
// this just has to stop obviously-wrong uploads (a multi-hundred-MB file picked by mistake) rather
// than ordinary photos. 8 MB comfortably covers full-resolution phone/DSLR photos.
export const MAX_IMAGE_SIZE_KB = 8192;
export const MAX_IMAGE_SIZE_BYTES = MAX_IMAGE_SIZE_KB * 1024;

/**
 * Returns true when the file is within the size limit.
 * Otherwise shows a Bengali warning toast and returns false.
 */
export function isImageSizeOk(file: File): boolean {
  if (file.size > MAX_IMAGE_SIZE_BYTES) {
    toast.error("ফাইল বেশি বড়!", {
      description: `আপনার ফাইলের সাইজ ${(file.size / 1024 / 1024).toFixed(1)} MB — এটি ${(MAX_IMAGE_SIZE_KB / 1024).toFixed(0)} MB এর বেশি। অনুগ্রহ করে একটু ছোট ফাইল বেছে নিন।`,
    });
    return false;
  }
  return true;
}
