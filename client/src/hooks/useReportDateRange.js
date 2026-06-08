import { useCallback, useEffect, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { differenceInCalendarDays, format, parseISO, startOfDay, subDays } from "date-fns";
function defaultRangeStrings() {
    const to = startOfDay(new Date());
    const from = subDays(to, 6);
    return { from: format(from, "yyyy-MM-dd"), to: format(to, "yyyy-MM-dd") };
}
/**
 * Persists report date range in the URL as `?from=YYYY-MM-DD&to=YYYY-MM-DD`.
 * Default: last 7 inclusive calendar days (including today).
 */
export function useReportDateRange() {
    const [searchParams, setSearchParams] = useSearchParams();
    const fromStr = searchParams.get("from");
    const toStr = searchParams.get("to");
    useEffect(() => {
        if (fromStr && toStr)
            return;
        const d = defaultRangeStrings();
        const next = new URLSearchParams(searchParams);
        next.set("from", d.from);
        next.set("to", d.to);
        setSearchParams(next, { replace: true });
    }, [fromStr, toStr, searchParams, setSearchParams]);
    const { dateFrom, dateTo } = useMemo(() => {
        if (fromStr && toStr)
            return { dateFrom: fromStr, dateTo: toStr };
        const d = defaultRangeStrings();
        return { dateFrom: d.from, dateTo: d.to };
    }, [fromStr, toStr]);
    const range = useMemo(() => ({
        from: parseISO(`${dateFrom}T12:00:00`),
        to: parseISO(`${dateTo}T12:00:00`),
    }), [dateFrom, dateTo]);
    const setRange = useCallback((next) => {
        if (!next.from || !next.to)
            return;
        const p = new URLSearchParams(searchParams);
        p.set("from", format(startOfDay(next.from), "yyyy-MM-dd"));
        p.set("to", format(startOfDay(next.to), "yyyy-MM-dd"));
        setSearchParams(p, { replace: true });
    }, [searchParams, setSearchParams]);
    const apiParams = useMemo(() => ({ dateFrom, dateTo }), [dateFrom, dateTo]);
    const previousPeriodParams = useMemo(() => {
        const from = parseISO(`${dateFrom}T12:00:00`);
        const to = parseISO(`${dateTo}T12:00:00`);
        const days = differenceInCalendarDays(to, from) + 1;
        const prevTo = subDays(from, 1);
        const prevFrom = subDays(prevTo, days - 1);
        return { dateFrom: format(prevFrom, "yyyy-MM-dd"), dateTo: format(prevTo, "yyyy-MM-dd") };
    }, [dateFrom, dateTo]);
    return { range, setRange, apiParams, previousPeriodParams };
}
