import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { CheckCircle2 } from "lucide-react";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Input } from "../components/ui/Input";
function normalizeApiRoot(input) {
    const t = input.trim().replace(/\/$/, "");
    if (!t)
        return "";
    if (!/^https?:\/\//i.test(t))
        return `http://${t}`;
    return t;
}
export function SetupPage() {
    const navigate = useNavigate();
    const [serverUrl, setServerUrl] = useState("http://127.0.0.1:3001");
    const [healthOk, setHealthOk] = useState(null);
    const [healthMsg, setHealthMsg] = useState("");
    const [testing, setTesting] = useState(false);
    const [saving, setSaving] = useState(false);
    const root = normalizeApiRoot(serverUrl);
    useEffect(() => {
        if (typeof window === "undefined" || !window.electron?.getApiUrl) {
            void navigate("/login", { replace: true });
            return;
        }
        void window.electron.getApiUrl().then((url) => {
            if (!url)
                return;
            const normalized = url.trim().replace(/\/$/, "");
            localStorage.setItem("pos:api-url", normalized);
            setServerUrl(normalized);
        });
    }, [navigate]);
    const testConnection = async () => {
        setTesting(true);
        setHealthOk(null);
        setHealthMsg("");
        try {
            const res = await fetch(`${root}/health`, { method: "GET" });
            if (!res.ok) {
                throw new Error(`HTTP ${res.status}`);
            }
            setHealthOk(true);
            setHealthMsg("Connection successful.");
        }
        catch {
            setHealthOk(false);
            setHealthMsg("Could not reach server health endpoint.");
        }
        finally {
            setTesting(false);
        }
    };
    const saveAndContinue = async () => {
        if (!healthOk || !window.electron?.saveApiUrl)
            return;
        setSaving(true);
        try {
            const normalized = root.trim().replace(/\/$/, "");
            await window.electron.saveApiUrl(normalized);
            localStorage.setItem("pos:api-url", normalized);
            window.location.reload();
        }
        finally {
            setSaving(false);
        }
    };
    return (_jsx("div", { className: "mx-auto flex min-h-screen max-w-xl items-center justify-center p-6", children: _jsxs(Card, { className: "w-full p-6", children: [_jsxs("div", { className: "mb-6 text-center", children: [_jsx("h1", { className: "text-title font-semibold text-primary", children: "Restaurant POS" }), _jsx("p", { className: "mt-1 text-body text-muted", children: "Set up your POS server URL to continue." })] }), _jsxs("div", { className: "space-y-4", children: [_jsx(Input, { label: "POS Server URL", value: serverUrl, onChange: (e) => {
                                setServerUrl(e.target.value);
                                setHealthOk(null);
                                setHealthMsg("");
                            }, placeholder: "http://192.168.1.10:3001", autoComplete: "url" }), _jsxs("div", { className: "flex items-center gap-3", children: [_jsx(Button, { type: "button", variant: "secondary", onClick: () => void testConnection(), loading: testing, children: "Test Connection" }), healthOk === true ? (_jsxs("span", { className: "inline-flex items-center gap-1.5 text-body text-success", children: [_jsx(CheckCircle2, { className: "h-4 w-4" }), healthMsg] })) : null, healthOk === false ? _jsx("span", { className: "text-body text-danger", children: healthMsg }) : null] }), _jsx(Button, { type: "button", className: "w-full", disabled: !healthOk, loading: saving, onClick: () => void saveAndContinue(), children: "Save and Continue" })] })] }) }));
}
