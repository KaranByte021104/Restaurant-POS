import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useNavigate } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';
import { Button } from './Button';
export function BackButton({ fallback, label = 'Back' }) {
    const navigate = useNavigate();
    const handleBack = () => {
        if (window.history.length > 1) {
            navigate(-1);
        }
        else {
            navigate(fallback);
        }
    };
    return (_jsx("div", { className: "mb-4", children: _jsxs(Button, { variant: "ghost", size: "sm", onClick: handleBack, className: "flex items-center gap-2 -ml-2 text-gray-600 hover:text-gray-900", children: [_jsx(ChevronLeft, { className: "w-4 h-4" }), _jsx("span", { children: label })] }) }));
}
