import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createElement, useCallback, useState } from "react";
import { api } from "../lib/api";
import { getApiErrorMessage } from "../lib/apiErrors";
import { downloadFile } from "../lib/download";
import { generateAndDownloadPdf, generatePdfBlob } from "../lib/pdf";
import { queryKeys } from "../lib/queryKeys";
import { InvoiceDocument } from "../pdf/InvoiceDocument";
const STALE_MS = 24 * 60 * 60 * 1000;
export function useInvoicePdfActions(orderId, options) {
    const queryClient = useQueryClient();
    const prefetch = options?.prefetch !== false;
    const invoiceQuery = useQuery({
        queryKey: orderId ? queryKeys.orders.invoiceData(orderId) : ["orders", "invoice", "none"],
        queryFn: async () => {
            const res = await api.get(`/orders/${orderId}/invoice`);
            return res.data;
        },
        enabled: Boolean(orderId) && prefetch,
        staleTime: STALE_MS,
    });
    const [isGeneratingClient, setIsGeneratingClient] = useState(false);
    const [isDownloadingServer, setIsDownloadingServer] = useState(false);
    const downloadClientPdf = useCallback(async () => {
        if (!orderId)
            return;
        setIsGeneratingClient(true);
        try {
            const data = await queryClient.fetchQuery({
                queryKey: queryKeys.orders.invoiceData(orderId),
                queryFn: async () => (await api.get(`/orders/${orderId}/invoice`)).data,
                staleTime: STALE_MS,
            });
            const safeName = `INV-${data.invoiceNumber}.pdf`.replace(/[/\\?%*:|"<>]/g, "-");
            await generateAndDownloadPdf(createElement(InvoiceDocument, { data }), safeName);
        }
        finally {
            setIsGeneratingClient(false);
        }
    }, [orderId, queryClient]);
    const openClientPdf = useCallback(async () => {
        if (!orderId)
            return;
        setIsGeneratingClient(true);
        let popup = null;
        try {
            popup = window.open("", "_blank");
        }
        catch {
            popup = null;
        }
        try {
            const data = await queryClient.fetchQuery({
                queryKey: queryKeys.orders.invoiceData(orderId),
                queryFn: async () => (await api.get(`/orders/${orderId}/invoice`)).data,
                staleTime: STALE_MS,
            });
            const safeName = `INV-${data.invoiceNumber}.pdf`.replace(/[/\\?%*:|"<>]/g, "-");
            const blob = await generatePdfBlob(createElement(InvoiceDocument, { data }));
            const url = URL.createObjectURL(blob);
            if (popup) {
                popup.location.href = url;
                // Give browser time to load PDF, then open native print dialog.
                setTimeout(() => {
                    try {
                        popup?.focus();
                        popup?.print();
                    }
                    catch {
                        /* noop */
                    }
                }, 600);
                setTimeout(() => URL.revokeObjectURL(url), 60_000);
            }
            else {
                downloadFile(blob, safeName);
                URL.revokeObjectURL(url);
            }
        }
        finally {
            setIsGeneratingClient(false);
        }
    }, [orderId, queryClient]);
    const downloadServerPdf = useCallback(async () => {
        if (!orderId)
            return;
        setIsDownloadingServer(true);
        try {
            const res = await api.get(`/orders/${orderId}/invoice/pdf`, { responseType: "blob" });
            const ctype = String(res.headers["content-type"] ?? "");
            if (ctype.includes("application/json")) {
                const text = await res.data.text();
                let msg = "Could not download PDF.";
                try {
                    const j = JSON.parse(text);
                    if (j.message)
                        msg = j.message;
                }
                catch {
                    /* ignore */
                }
                throw new Error(msg);
            }
            const cached = queryClient.getQueryData(queryKeys.orders.invoiceData(orderId));
            const num = cached?.invoiceNumber ?? orderId.slice(0, 8);
            const safeName = `INV-${num}.pdf`.replace(/[/\\?%*:|"<>]/g, "-");
            downloadFile(res.data, safeName);
        }
        finally {
            setIsDownloadingServer(false);
        }
    }, [orderId, queryClient]);
    return {
        invoiceQuery,
        downloadClientPdf,
        openClientPdf,
        downloadServerPdf,
        isGeneratingClient,
        isDownloadingServer,
        invoiceErrorMessage: invoiceQuery.isError ? getApiErrorMessage(invoiceQuery.error) : null,
    };
}
