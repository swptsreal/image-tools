import { wt } from "../i18n/locale";

export type LicenseKind = "runtime" | "asset" | "build";

export interface LicenseEntry {
  name: string;
  license: string;
  url: string;
  kind: LicenseKind;
  note?: string;
}

export const LICENSES: LicenseEntry[] = [
  {
    name: "React / React DOM",
    license: "MIT",
    url: "https://github.com/facebook/react",
    kind: "runtime",
  },
  {
    name: "React Router",
    license: "MIT",
    url: "https://github.com/remix-run/react-router",
    kind: "runtime",
  },
  {
    name: "Hono",
    license: "MIT",
    url: "https://github.com/honojs/hono",
    kind: "runtime",
  },
  {
    name: "jose",
    license: "MIT",
    url: "https://github.com/panva/jose",
    kind: "runtime",
  },
  {
    name: "fflate",
    license: "MIT",
    url: "https://github.com/101arrowz/fflate",
    kind: "runtime",
  },
  {
    name: "pdf-lib",
    license: "MIT",
    url: "https://github.com/Hopding/pdf-lib",
    kind: "runtime",
  },
  {
    name: "uqr",
    license: "MIT",
    url: "https://github.com/unjs/uqr",
    kind: "runtime",
    get note() {
      return wt("builtin.licenses.notes.uqr");
    },
  },
  {
    name: "MediaPipe Tasks Vision",
    license: "Apache-2.0",
    url: "https://github.com/google-ai-edge/mediapipe",
    kind: "runtime",
    get note() {
      return wt("builtin.licenses.notes.mediapipe");
    },
  },
  {
    name: "BlazeFace short-range",
    license: "Apache-2.0",
    url: "https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite",
    kind: "asset",
    get note() {
      return wt("builtin.licenses.notes.blazeface");
    },
  },
  {
    name: "MediaPipe Face Landmarker",
    license: "Apache-2.0",
    url: "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
    kind: "asset",
    get note() {
      return wt("builtin.licenses.notes.faceLandmarker");
    },
  },
  {
    name: "Tesseract.js",
    license: "Apache-2.0",
    url: "https://github.com/naptha/tesseract.js",
    kind: "runtime",
  },
  {
    name: "tessdata (vie)",
    license: "Apache-2.0",
    url: "https://github.com/tesseract-ocr/tessdata_best",
    kind: "asset",
    get note() {
      return wt("builtin.licenses.notes.tessdata");
    },
  },
  {
    name: "MI-GAN",
    license: "MIT",
    url: "https://github.com/Picsart-AI-Research/MI-GAN",
    kind: "asset",
    get note() {
      return wt("builtin.licenses.notes.migan");
    },
  },
  {
    name: "onnxruntime-web",
    license: "MIT",
    url: "https://github.com/microsoft/onnxruntime",
    kind: "runtime",
    get note() {
      return wt("builtin.licenses.notes.onnxruntime");
    },
  },
  {
    name: "Be Vietnam Pro",
    license: "SIL OFL 1.1",
    url: "/fonts/OFL.txt",
    kind: "asset",
    get note() {
      return wt("builtin.licenses.notes.beVietnamPro");
    },
  },
  {
    name: "Vite / TypeScript",
    license: "MIT / Apache-2.0",
    url: "https://vite.dev",
    kind: "build",
  },
];

export const KIND_LABELS: Record<LicenseKind, string> = {
  get runtime() {
    return wt("builtin.licenses.kinds.runtime");
  },
  get asset() {
    return wt("builtin.licenses.kinds.asset");
  },
  get build() {
    return wt("builtin.licenses.kinds.build");
  },
};
