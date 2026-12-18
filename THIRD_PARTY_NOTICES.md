# Third-party notices

Dự án dùng các thành phần mã nguồn mở sau. Mỗi thành phần giữ giấy phép gốc của nó.

Trang công khai tương ứng: `/licenses`.

## Thư viện chạy

| Thành phần | Giấy phép | Nguồn |
| --- | --- | --- |
| React, React DOM | MIT | https://github.com/facebook/react |
| React Router | MIT | https://github.com/remix-run/react-router |
| Hono | MIT | https://github.com/honojs/hono |
| jose | MIT | https://github.com/panva/jose |
| fflate | MIT | https://github.com/101arrowz/fflate |
| pdf-lib | MIT | https://github.com/Hopding/pdf-lib |
| uqr | MIT | https://github.com/unjs/uqr |
| MediaPipe Tasks Vision | Apache-2.0 | https://github.com/google-ai-edge/mediapipe |
| Tesseract.js | Apache-2.0 | https://github.com/naptha/tesseract.js |
| onnxruntime-web (tải từ CDN) | MIT | https://github.com/microsoft/onnxruntime |

## Model và tài nguyên

| Thành phần | Giấy phép | Ghi chú |
| --- | --- | --- |
| BlazeFace short-range (`.tflite`) | Apache-2.0 | Tự host tại `web/public/models/`, 225 KB |
| MediaPipe Face Landmarker (`.task`) | Apache-2.0 | Tải lazy từ Google Storage CDN (~3.7 MB) khi dùng Retouch chân dung |
| tessdata_best — `vie` | Apache-2.0 | Tải từ CDN khi dùng OCR |
| MI-GAN (inpainting) | MIT | Tải từ Hugging Face khi dùng xoá vật thể |
| Be Vietnam Pro | SIL OFL 1.1 | Tự host tại `web/public/fonts/` |

Giấy phép đầy đủ của font: [`web/public/fonts/OFL.txt`](web/public/fonts/OFL.txt)

## Công cụ build

| Thành phần | Giấy phép |
| --- | --- |
| Vite | MIT |
| TypeScript | Apache-2.0 |
| Wrangler | MIT / Apache-2.0 |

## Lưu ý

- **Không** dùng model có giấy phép non-commercial. Các model từng bị loại: RMBG-1.4/2.0/3.0 (CC BY-NC), LaMa weights (CC BY-NC-SA), CodeFormer (S-Lab), GFPGAN (nhúng StyleGAN2 của NVIDIA), `@imgly/background-removal` (AGPL).
- MI-GAN được chọn thay LaMa vì code **và weights** đều MIT.
- Khi thêm model mới, cập nhật cả file này và `web/src/data/licenses.ts`.
