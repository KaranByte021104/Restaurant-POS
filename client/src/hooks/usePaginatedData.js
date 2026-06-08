import { useCallback, useMemo, useState } from "react";
export function usePaginatedData(items, pageSize) {
    const [page, setPage] = useState(1);
    const totalPages = Math.max(1, Math.ceil(items.length / pageSize) || 1);
    const safePage = Math.min(page, totalPages);
    const slice = useMemo(() => items.slice((safePage - 1) * pageSize, safePage * pageSize), [items, safePage, pageSize]);
    const resetPage = useCallback(() => setPage(1), []);
    return {
        page: safePage,
        setPage,
        totalPages,
        slice,
        resetPage,
    };
}
