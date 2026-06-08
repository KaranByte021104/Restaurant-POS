import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { cn } from "../../lib/cn";
import { Button } from "./Button";
const ROW123 = ["1", "2", "3"];
const ROW456 = ["4", "5", "6"];
const ROW789 = ["7", "8", "9"];
export function PinPad({ value, onChange, maxLength = 4, className }) {
    function press(key) {
        if (key === "back") {
            onChange(value.slice(0, -1));
            return;
        }
        if (!key)
            return;
        if (value.length >= maxLength)
            return;
        onChange(value + key);
    }
    const keyBtn = (k) => (_jsx(Button, { type: "button", variant: "secondary", size: "md", className: "h-12 w-full min-w-0 text-lg font-semibold", onClick: () => press(k), children: k }, k));
    return (_jsxs("div", { className: cn("mx-auto w-full max-w-xs space-y-2", className), children: [_jsxs("div", { className: "grid grid-cols-3 gap-2", children: [ROW123.map((k) => keyBtn(k)), ROW456.map((k) => keyBtn(k)), ROW789.map((k) => keyBtn(k))] }), _jsxs("div", { className: "flex justify-center gap-2", children: [_jsx(Button, { type: "button", variant: "secondary", size: "md", className: "h-12 min-w-[5.5rem] flex-1 max-w-[7.5rem] text-lg font-semibold sm:min-w-[6.5rem] sm:max-w-[8.5rem]", onClick: () => press("0"), children: "0" }), _jsx(Button, { type: "button", variant: "secondary", size: "md", className: "h-12 min-w-[5.5rem] flex-1 max-w-[7.5rem] text-lg font-semibold sm:min-w-[6.5rem] sm:max-w-[8.5rem]", onClick: () => press("back"), "aria-label": "Delete digit", children: "\u232B" })] })] }));
}
