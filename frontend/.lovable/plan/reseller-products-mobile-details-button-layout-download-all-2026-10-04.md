# Reseller Products: mobile details, button layout, download all images

## Problems
1. Mobile: tapping a product doesn't show details properly (popup too tall, no scrolling, content cut off).
2. Product card: "Copy" and "Images" buttons don't fit side by side; the download button is cut off.
3. "Download images" saves only 1 of many (e.g. 27) photos — the browser blocks quick back-to-back downloads.

## Fixes
**Product card**
- Whole card (photo + name) opens the details; add a clear "View details" button.
- Buttons stacked/compact so both always show fully: icon + short text, full width on small screens.

**Details popup (mobile-friendly)**
- On phones: near full-screen, scrollable, photo on top, info below, action buttons fixed at the bottom so they're always visible.
- Swipe/arrow photo slider with "1 / 27" counter and a small thumbnail row.
- "Download this image" button for the photo being viewed.

**Download all images (single files, no ZIP)**
- "Download all (27)" saves every photo as separate files, one after another with a short pause so the browser allows all of them.
- Progress shown on the button ("Downloading 5 / 27...") and a final message ("27 of 27 saved").
- First time, the browser may ask "Allow multiple downloads?" — a small note tells the reseller to press Allow.
- On phones that don't allow multiple downloads, each image can still be saved with "Download this image".

## Technical details
- File: `src/components/reseller/ResellerCatalog.tsx` only.
- Sequential fetch → blob → anchor click with ~600ms delay between files; progress state `{done,total}`; per-product downloading id instead of global flag.
- DialogContent: `max-h-[90dvh] overflow-y-auto`, sticky footer actions, `w-[95vw]`.
- Card buttons: `flex-col sm:flex-row`, `min-w-0`, truncation safe.
