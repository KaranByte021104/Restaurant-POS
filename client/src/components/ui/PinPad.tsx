import { cn } from "../../lib/cn";
import { Button } from "./Button";

type PinPadProps = {
  value: string;
  onChange: (next: string) => void;
  maxLength?: number;
  className?: string;
};

const ROW123 = ["1", "2", "3"] as const;
const ROW456 = ["4", "5", "6"] as const;
const ROW789 = ["7", "8", "9"] as const;

export function PinPad({ value, onChange, maxLength = 4, className }: PinPadProps) {
  function press(key: string) {
    if (key === "back") {
      onChange(value.slice(0, -1));
      return;
    }
    if (!key) return;
    if (value.length >= maxLength) return;
    onChange(value + key);
  }

  const keyBtn = (k: string) => (
    <Button
      key={k}
      type="button"
      variant="secondary"
      size="md"
      className="h-12 w-full min-w-0 text-lg font-semibold"
      onClick={() => press(k)}
    >
      {k}
    </Button>
  );

  return (
    <div className={cn("mx-auto w-full max-w-xs space-y-2", className)}>
      <div className="grid grid-cols-3 gap-2">
        {ROW123.map((k) => keyBtn(k))}
        {ROW456.map((k) => keyBtn(k))}
        {ROW789.map((k) => keyBtn(k))}
      </div>
      <div className="flex justify-center gap-2">
        <Button
          type="button"
          variant="secondary"
          size="md"
          className="h-12 min-w-[5.5rem] flex-1 max-w-[7.5rem] text-lg font-semibold sm:min-w-[6.5rem] sm:max-w-[8.5rem]"
          onClick={() => press("0")}
        >
          0
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="md"
          className="h-12 min-w-[5.5rem] flex-1 max-w-[7.5rem] text-lg font-semibold sm:min-w-[6.5rem] sm:max-w-[8.5rem]"
          onClick={() => press("back")}
          aria-label="Delete digit"
        >
          ⌫
        </Button>
      </div>
    </div>
  );
}
