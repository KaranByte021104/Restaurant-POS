import { Navigate, useSearchParams } from "react-router-dom";

/** PIN login UI lives on `/login` (PIN tab). This route keeps old bookmarks working. */
export function PinLoginPage() {
  const [sp] = useSearchParams();
  const qs = new URLSearchParams();
  qs.set("mode", "pin");
  const oid = sp.get("outletId");
  const oname = sp.get("outletName");
  if (oid) qs.set("outletId", oid);
  if (oname) qs.set("outletName", oname);
  return <Navigate to={`/login?${qs.toString()}`} replace />;
}
