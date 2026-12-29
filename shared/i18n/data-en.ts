// English (default) tool UI and SEO content for v2.7 i18n.

export const EN_TOOL_UI = {
  compress: {
    title: "Compress Image",
    short: "Compress",
    blurb: "Reduce file size while keeping the image sharp. Choose the compression level for your use case.",
    note: "Metadata (EXIF/GPS) is always removed when re-encoding.",
  },
  "target-kb": {
    title: "Compress to Target Size",
    short: "Target KB",
    blurb: "Set a target file size (for example 200 KB) and compress right in your browser.",
    note: "Runs entirely in your browser — images are not uploaded and no credits are used.",
  },
  convert: {
    title: "Convert Image",
    short: "Convert",
    blurb: "Convert between JPG, PNG, WebP and AVIF. HEIC photos from iPhone are supported.",
    note: "Most conversions run locally; AVIF output uses Cloudflare Images (1 credit).",
  },
  resize: {
    title: "Resize & Transform",
    short: "Transform",
    blurb: "Resize images, adjust canvas size, trim borders, create ID photos and e-commerce product photos.",
    note: "Presets for ID photos, Instagram, Facebook and YouTube are included.",
  },
  "canvas-size": {
    title: "Canvas Size",
    short: "Canvas Size",
    blurb: "Expand or shrink the canvas in pixels without stretching the image — every layer shifts with the chosen anchor.",
    note: "Runs in your browser — 0 credits, keeps all layers and shifts them by the anchor point.",
  },
  crop: {
    title: "Crop Image",
    short: "Crop",
    blurb: "Drag a free crop box, pick an aspect ratio and see exact pixel dimensions on the image.",
    note: "Runs entirely in your browser — 0 credits, keeps the selected region pixel-exact.",
  },
  trim: {
    title: "Trim White Borders",
    short: "Trim Borders",
    blurb: "Automatically remove excess white or solid-color borders from scans, logos and product photos.",
    note: "Higher sensitivity trims more aggressively but may affect areas close to the border color.",
  },
  adjust: {
    title: "Color Adjust & Filters",
    short: "Color Adjust",
    blurb: "Drag sliders for brightness, contrast, saturation, temperature and filters with live preview.",
    note: "Runs in your browser with 0 credits. Preview is capped at 1400px; the final result keeps full resolution.",
  },
  "remove-bg": {
    title: "Remove Background",
    short: "Remove BG",
    blurb: "Isolate the subject with AI. Export a transparent PNG or replace the background with a solid color.",
    note: "Works best on photos with a clear subject that contrasts with the background.",
  },
  upscale: {
    title: "AI Upscale",
    short: "Upscale",
    blurb: "Upscale 2× or 4× with AI and recover detail in small or blurry photos.",
    note: "Supports JPG, PNG and WebP, up to 2000×2000 pixels after upscaling.",
  },
  "id-photo": {
    title: "ID Photo",
    short: "ID Photo",
    blurb: "Remove the background, switch backdrop colors and crop to standard ID photo sizes with a printable 10×15 cm sheet.",
    note: "Produces exact pixel dimensions. Use “Print sheet PDF” for a true 300 DPI 10×15 cm print.",
  },
  "product-photo": {
    title: "Product Photo",
    short: "Product Photo",
    blurb: "Remove the background and center the product on a white 1:1 canvas for e-commerce marketplaces.",
    note: "The product is padded on white without stretching.",
  },
  edit: {
    title: "Edit",
    short: "Edit",
    blurb: "Edit directly in your browser: text, curved text, logos, QR codes, shapes, stickers, 4 brush tools, templates and multi-page designs.",
    note: "Runs in your browser with 0 credits. Layers are kept non-destructively with full Undo support.",
  },
  "image-to-pdf": {
    title: "Images to PDF",
    short: "Images → PDF",
    blurb: "Combine multiple images into one A4 PDF, one image per page.",
    note: "Runs entirely in your browser — no processing credits are used.",
  },
  "face-blur": {
    title: "Blur Faces",
    short: "Blur Faces",
    blurb: "Automatically detect and blur faces before sharing an image. Runs on your device.",
    note: "Uses MediaPipe in your browser — images never leave your device and no credits are used.",
  },
  redact: {
    title: "Redact Info",
    short: "Redact",
    blurb: "Hide faces, license plates, phone numbers and IDs with black boxes, mosaic or blur.",
    note: "Draw directly on the image. Runs on your device — no upload, no credits.",
  },
  canvas: {
    title: "Background & Frame",
    short: "Background",
    blurb: "Add backgrounds, margins and aspect-ratio frames for product photos or social posts.",
    note: "Runs on your device — 0 credits, images stay in your browser.",
  },
  ocr: {
    title: "Text Recognition (OCR)",
    short: "OCR",
    blurb: "Extract text from receipts, documents and screenshots. Supports Vietnamese and English.",
    note: "Tesseract.js runs in your browser — the first run downloads about 10MB of language data.",
  },
  "icon-export": {
    title: "Export ICO / BMP",
    short: "ICO / BMP",
    blurb: "Create multi-size favicon .ico files or 24-bit .bmp images from any image.",
    note: "Cloudflare Images cannot output ICO/BMP, so this tool runs entirely in your browser.",
  },
  "grid-split": {
    title: "Grid Split",
    short: "Grid Split",
    blurb: "Split an image into a grid or carousel and download every tile as a ZIP.",
    note: "Exports a ZIP with the cropped tiles; drag the white grid lines to resize regions.",
  },
  collage: {
    title: "Collage",
    short: "Collage",
    blurb: "Arrange multiple images in a customizable grid with spacing, rounded corners and background color.",
    note: "Runs in your browser — no credits are used.",
  },
  utilities: {
    title: "Utilities",
    short: "Utilities",
    blurb: "Images to PDF, OCR, ICO/BMP export, grid split, collage and image frames.",
    note: "Runs entirely in your browser — 0 processing credits.",
  },
  inpaint: {
    title: "Remove Objects (AI)",
    short: "Object Removal",
    blurb: "Brush over the area to remove and AI fills it with matching surroundings.",
    note: "Experimental: the MI-GAN model runs in your browser and downloads about 27MB on first use.",
  },
  clone: {
    title: "Clone Stamp",
    short: "Clone",
    blurb: "Sample with Alt + Click to duplicate details or cover blemishes on a separate non-destructive Retouch layer.",
    note: "All strokes are saved on a separate Retouch layer.",
  },
  retouch: {
    title: "Spot Healing",
    short: "Spot Healing",
    blurb: "Click or drag to remove blemishes, dust and wires with automatic edge blending on a separate non-destructive layer.",
    note: "All strokes are saved on a separate Retouch layer.",
  },
  "portrait-retouch": {
    title: "Portrait Retouch",
    short: "Portrait",
    blurb: "Smooth skin, brighten faces and eyes, whiten teeth, remove red-eye and blur the portrait background.",
    note: "Uses MediaPipe Face Landmarker with a BlazeFace fallback.",
  },
  "batch-recipe": {
    title: "Batch Recipe",
    short: "Batch",
    blurb: "Run a chain of operations (resize, color, watermark, target KB, background removal) across many images and download a ZIP.",
    note: "Client-side steps cost 0 credits; AI steps clearly show how many Cloudflare credits they use.",
  },
} as const;

export const EN_TOOL_SEO = [
  {
    path: "/edit",
    name: "Edit — Multi-layer Photo Editing & Design Studio",
    title: "Free Online Multi-layer Photo Editor & Design Studio | Image Tools",
    description:
      "Edit photos directly in your browser: text, curved text, logos, QR codes, shapes, stickers, 4 brush tools, layer masks, multi-page templates and Brand Kit — free, 0 credits.",
    category: "Editing & Design",
  },
  {
    path: "/compress-image",
    name: "Compress Image Online",
    title: "Compress JPG, PNG, WebP & AVIF Online Without Losing Quality | Image Tools",
    description:
      "Reduce image file size quickly while keeping it sharp. Export JPEG, WebP or AVIF and automatically strip EXIF/GPS metadata for privacy.",
    category: "Image Tools",
  },
  {
    path: "/compress-to-size",
    name: "Compress to Target Size (KB)",
    title: "Compress Image to Exact KB (100KB, 200KB, 500KB) in Your Browser | Image Tools",
    description:
      "Set an exact target size in KB for applications, government portals or websites. 100% local browser compression — images never leave your device.",
    category: "Image Tools",
  },
  {
    path: "/convert-image",
    name: "Convert Image Format",
    title: "Convert JPG, PNG, WebP, AVIF & HEIC Images Free | Image Tools",
    description:
      "Convert between JPG, PNG, WebP and AVIF, and turn HEIC photos from iPhone into common formats, with optional EXIF removal.",
    category: "Image Tools",
  },
  {
    path: "/resize-image",
    name: "Resize Image (Resize & Transform)",
    title: "Resize Images Online to Exact Pixels | Image Tools",
    description:
      "Resize by width, height or aspect ratio (scale-down, contain, cover, pad) with presets for ID photos, Instagram, Facebook and YouTube.",
    category: "Image Tools",
  },
  {
    path: "/canvas-size",
    name: "Canvas Size",
    title: "Change Canvas Size Online Without Stretching the Image | Image Tools",
    description:
      "Expand or shrink the canvas in pixels with 9 anchor points, keep original image sharpness and every layer intact in your browser.",
    category: "Image Tools",
  },
  {
    path: "/crop-image",
    name: "Crop, Straighten & Perspective",
    title: "Crop Images Online, Straighten Horizons & Fix Perspective | Image Tools",
    description:
      "Drag a free crop box or choose a preset ratio, straighten by -45° to +45° and correct 4-corner perspective right in your browser — 0 credits.",
    category: "Image Tools",
  },
  {
    path: "/trim-image",
    name: "Trim White Borders Automatically",
    title: "Auto Trim White & Solid Color Borders from Images | Image Tools",
    description:
      "Automatically remove excess white or solid-color borders from scans, logos and product photos with adjustable color sensitivity.",
    category: "Image Tools",
  },
  {
    path: "/adjust-image",
    name: "Color Adjust, Filters & LUT",
    title: "Online Color Adjustments: Filters, Curves, Levels, HSL & LUT | Image Tools",
    description:
      "Adjust brightness, contrast, saturation, color temperature and view RGB histograms; use non-destructive Curves/Levels/HSL adjustment layers and import .cube LUT files.",
    category: "Image Tools",
  },
  {
    path: "/remove-background",
    name: "Remove & Replace Background with AI",
    title: "Free AI Background Remover — Export Transparent PNG | Image Tools",
    description:
      "Isolate subjects accurately with BiRefNet AI, export transparent PNGs without watermarks, or replace the background with colors, gradients, bokeh and studio scenes.",
    category: "AI Tools",
  },
  {
    path: "/upscale",
    name: "AI Upscale & Enhance",
    title: "AI Upscale & Sharpen Blurry Photos 2×, 4× Free | Image Tools",
    description:
      "Upscale images 2× or 4× with ESRGAN AI and restore crisp details in small, old or blurry photos — no sign-up required.",
    category: "AI Tools",
  },
  {
    path: "/id-photo",
    name: "ID Photos 3×4, 4×6 & Passport",
    title: "Create ID Photos 3×4, 4×6 & Passport Online — 300 DPI PDF | Image Tools",
    description:
      "Remove the background, switch white/blue/red backdrops, align faces to 3×4, 4×6, 2×3 or passport standards and export a ready-to-print 10×15 cm PDF.",
    category: "Specialized",
  },
  {
    path: "/product-photo",
    name: "E-commerce Product Photos",
    title: "Create 1:1 White-Background Product Photos for Shopee, Lazada & TikTok | Image Tools",
    description:
      "Remove backgrounds with AI and center products on a white 1000×1000 (Shopee, Lazada, Tiki) or 1080×1080 (TikTok Shop) canvas without distortion.",
    category: "Specialized",
  },
  {
    path: "/inpaint",
    name: "Remove Unwanted Objects (AI)",
    title: "Remove Objects & People from Photos with AI Free | Image Tools",
    description:
      "Brush over objects or text to remove and AI fills the area seamlessly with matching surroundings right in your browser — no account needed.",
    category: "AI Tools",
  },
  {
    path: "/clone",
    name: "Clone Stamp — Duplicate Image Areas",
    title: "Clone Stamp Online — Duplicate Areas Non-Destructively | Image Tools",
    description:
      "Alt + Click to sample and clone details or cover blemishes on a separate non-destructive Retouch layer with easy undo.",
    category: "Image Tools",
  },
  {
    path: "/retouch",
    name: "Spot Healing & Blemish Removal",
    title: "Remove Blemishes, Dust & Wires Online (Spot Healing) | Image Tools",
    description:
      "Click or drag to remove pimples, dust, wires and spots with edge-blending on a non-destructive Retouch layer, running fully in your browser.",
    category: "AI Tools",
  },
  {
    path: "/portrait-retouch",
    name: "Portrait Retouch",
    title: "Online Portrait Retouch: Smooth Skin, Brighten Face & Remove Red-Eye | Image Tools",
    description:
      "Smooth skin while keeping detail, brighten face and eyes, whiten teeth, remove red-eye and blur portrait backgrounds in your browser with MediaPipe.",
    category: "AI Tools",
  },
  {
    path: "/face-blur",
    name: "Automatic Face Blur",
    title: "Automatically Blur Faces in Photos Before Sharing | Image Tools",
    description:
      "AI powered by MediaPipe detects and blurs faces directly on your device — images are never uploaded, fully private and 0 credits.",
    category: "AI Tools",
  },
  {
    path: "/redact",
    name: "Redact Sensitive Information",
    title: "Redact Sensitive Info, License Plates & Phone Numbers in Photos | Image Tools",
    description:
      "Quickly hide phone numbers, ID cards, addresses and license plates with black boxes, mosaic or blur directly in your browser — images never leave your device.",
    category: "Specialized",
  },
  {
    path: "/image-to-pdf",
    name: "Combine Images into PDF",
    title: "Combine Multiple Images into One A4 PDF Online Free | Image Tools",
    description:
      "Convert and merge multiple JPG, PNG and WebP images into one compact A4 PDF in your browser — no uploads, no watermark.",
    category: "Utilities",
  },
  {
    path: "/ocr",
    name: "Extract Text from Images (OCR)",
    title: "Free Online Image to Text OCR (Vietnamese & English) | Image Tools",
    description:
      "Recognize and copy Vietnamese and English text from documents, receipts and screenshots in your browser with Tesseract.js.",
    category: "Utilities",
  },
  {
    path: "/icon-export",
    name: "Create Favicon .ico & Export BMP",
    title: "Create Multi-size Favicon.ico & Export BMP Images Online | Image Tools",
    description:
      "Convert PNG/JPG/SVG into multi-size favicon.ico for websites or 24-bit BMP images directly in your browser, 100% free.",
    category: "Utilities",
  },
  {
    path: "/grid-split",
    name: "Split Image into a Grid for Instagram",
    title: "Split Images into a 3×3 Grid & Instagram Carousel ZIP | Image Tools",
    description:
      "Cut a large image into multiple tiles for a profile grid or Instagram carousel and download all tiles in one ZIP file.",
    category: "Utilities",
  },
  {
    path: "/collage",
    name: "Combine Photos into a Collage",
    title: "Create a Photo Collage Online Free | Image Tools",
    description:
      "Arrange multiple photos into a customizable grid layout with spacing, rounded corners and background colors — no software required.",
    category: "Utilities",
  },
  {
    path: "/canvas",
    name: "Add Background & Frame",
    title: "Add Background Colors, Margins, Frames & Shadows to Photos Online | Image Tools",
    description:
      "Change aspect ratio to 1:1, 4:5 or 16:9, add background colors, borders, rounded corners and shadows for product photos or social posts.",
    category: "Utilities",
  },
  {
    path: "/utilities",
    name: "Browser Image Utilities",
    title: "Online Image Utilities: PDF, OCR, ICO/BMP, Grid Split & Collage | Image Tools",
    description:
      "A collection of browser-based image utilities: images to PDF, Vietnamese OCR, favicon ICO, grid split, collage and image frames.",
    category: "Utilities",
  },
  {
    path: "/batch-recipe",
    name: "Batch Recipe — Process Images in Bulk",
    title: "Bulk Image Processing (Batch Recipe) & ZIP Export | Image Tools",
    description:
      "Build reusable workflows (resize, color adjust, watermark, target KB, background removal) to process many images at once and download a ZIP.",
    category: "Utilities",
  },
] as const;

export const EN_FAQ = [
  {
    question: "Is Image Tools free and does it add watermarks?",
    answer:
      "Completely free, no account required and no watermarks on exported images. Browser-based tools are unlimited; AI tasks using Cloudflare GPUs have a free daily quota that resets at 00:00 UTC.",
  },
  {
    question: "Are my uploaded images stored or used to train AI?",
    answer:
      "No. Most tools process images directly in your browser — they never leave your device. For tools using Cloudflare GPUs (AI background removal, AI upscaling, server compression/conversion), input images are deleted immediately after processing and results are automatically removed within 24 hours.",
  },
  {
    question: "Which tools run entirely on my device with no credits?",
    answer:
      "Compress to KB, crop, straighten, perspective, color adjustments with Curves/HSL/LUT layers, multi-layer Edit studio, Clone Stamp, Spot Healing, Portrait Retouch, Face Blur, Redact, Images to PDF, OCR, ICO/BMP export, Grid Split, Collage and client-side Batch Recipes all run 100% locally.",
  },
  {
    question: "Which image formats and exports are supported?",
    answer:
      "Reads JPG, PNG, WebP, AVIF, SVG and HEIC photos from iPhone. Exports JPG, PNG, WebP, AVIF, ICO, BMP, SVG, multi-page PDF documents (including 300 DPI print sheets), ZIP bundles and .itdesign project files.",
  },
  {
    question: "How do I use the AI Assistant to edit images with prompts?",
    answer:
      "Open Editor and press Ctrl/Cmd+K to open the AI Assistant. Bring your own Google Gemini API key; the key is encrypted with a passphrase and stored only in your browser, and calls Google Gemini API directly without going through Image Tools servers.",
  },
  {
    question: "Can Image Tools create print-ready ID photos and Shopee/TikTok product photos?",
    answer:
      "Yes. The ID Photo tool removes backgrounds, switches to white/blue/red backdrops, crops to 3×4, 4×6, 2×3 or passport sizes and exports a 10×15 cm 300 DPI print PDF. The Product Photo tool centers products on a white 1:1 1000×1000 (Shopee, Lazada, Tiki) or 1080×1080 (TikTok Shop) canvas.",
  },
] as const;
