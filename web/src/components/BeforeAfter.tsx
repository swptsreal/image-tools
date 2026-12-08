import { useRef, useState } from "react";

interface Props {
  before: string;
  after: string;
  mode?: "overlay" | "split";
}

export default function BeforeAfter({ before, after, mode = "overlay" }: Props) {
  const [pct, setPct] = useState(50);
  const ref = useRef<HTMLDivElement>(null);

  function updateFrom(clientX: number) {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0) return;
    const next = ((clientX - rect.left) / rect.width) * 100;
    setPct(Math.min(100, Math.max(0, next)));
  }

  if (mode === "split") {
    return (
      <div className="ba" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 2 }}>
        <div style={{ position: "relative" }}>
          <img src={before} alt="Ảnh gốc" />
          <span className="ba-tag left">Trước</span>
        </div>
        <div style={{ position: "relative" }}>
          <img src={after} alt="Ảnh sau xử lý" />
          <span className="ba-tag right">Sau</span>
        </div>
      </div>
    );
  }

  return (
    <div
      className="ba"
      ref={ref}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        updateFrom(e.clientX);
      }}
      onPointerMove={(e) => {
        if (e.buttons > 0) updateFrom(e.clientX);
      }}
    >
      <img src={after} alt="Ảnh sau xử lý" />
      <div className="ba-before" style={{ clipPath: `inset(0 ${100 - pct}% 0 0)` }}>
        <img src={before} alt="Ảnh gốc" />
      </div>
      <div className="ba-handle" style={{ left: `${pct}%` }}>
        <span className="ba-knob" aria-hidden="true">
          ⇄
        </span>
      </div>
      <span className="ba-tag left">Trước</span>
      <span className="ba-tag right">Sau</span>
    </div>
  );
}
