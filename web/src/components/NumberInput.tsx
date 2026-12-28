import { useState, type InputHTMLAttributes } from "react";

type Props = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "type" | "value" | "defaultValue" | "onChange" | "min" | "max" | "step"
> & {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (value: number) => void;
  /** Giá trị ghi khi xoá trắng ô nhập. Nếu bỏ trống, blur sẽ khôi phục giá trị cũ. */
  emptyValue?: number;
  /** Hiển thị trống khi value bằng giá trị này (ví dụ 0 = tự động). */
  blankValue?: number;
};

function parseNumber(raw: string): number | null {
  if (raw.trim() === "") return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Ô nhập số cho phép xoá trắng và gõ số mới liên tục.
 * Giữ chuỗi nháp khi đang focus, chỉ clamp giá trị gửi lên state và chốt lại khi blur.
 */
export default function NumberInput({
  value,
  min,
  max,
  step,
  onChange,
  emptyValue,
  blankValue,
  onBlur,
  onKeyDown,
  ...rest
}: Props) {
  const [draft, setDraft] = useState<string | null>(null);

  function clampNumber(next: number): number {
    let out = next;
    if (min !== undefined && out < min) out = min;
    if (max !== undefined && out > max) out = max;
    return out;
  }

  function commitNumber(next: number) {
    onChange(
      emptyValue !== undefined && next === emptyValue
        ? next
        : clampNumber(next),
    );
  }

  const display =
    draft !== null
      ? draft
      : blankValue !== undefined && value === blankValue
        ? ""
        : Number.isFinite(value)
          ? String(value)
          : "";

  return (
    <input
      {...rest}
      type="number"
      min={min}
      max={max}
      step={step}
      value={display}
      onChange={(event) => {
        const raw = event.target.value;
        setDraft(raw);
        const parsed = parseNumber(raw);
        if (parsed === null) {
          if (raw.trim() === "" && emptyValue !== undefined) {
            onChange(emptyValue);
          }
          return;
        }
        commitNumber(parsed);
      }}
      onBlur={(event) => {
        if (draft !== null) {
          const parsed = parseNumber(draft);
          if (parsed === null) {
            if (draft.trim() === "" && emptyValue !== undefined) {
              onChange(emptyValue);
            }
          } else {
            commitNumber(parsed);
          }
          setDraft(null);
        }
        onBlur?.(event);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.currentTarget.blur();
        }
        onKeyDown?.(event);
      }}
    />
  );
}
