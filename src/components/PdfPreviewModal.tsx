"use client";

import React, { useEffect, useRef, useState } from "react";
import { Download, ExternalLink, FileText, Loader2, Printer, X } from "lucide-react";

interface PdfPreviewModalProps {
  url: string | null;
  title?: string;
  onClose: () => void;
}

export default function PdfPreviewModal({
  url,
  title = "PDF Document Preview",
  onClose,
}: PdfPreviewModalProps) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [contentType, setContentType] = useState<string>("application/pdf");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    if (!url) {
      setBlobUrl(null);
      setError(null);
      return;
    }

    const controller = new AbortController();
    let createdUrl: string | null = null;

    setLoading(true);
    setError(null);
    setBlobUrl(null);

    fetch(url, {
      credentials: "include",
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) {
          let errMsg = `Failed to load document (HTTP ${res.status})`;
          try {
            const j = await res.json();
            if (j?.error) errMsg = j.error;
          } catch {
            // ignore JSON parse errors on non-JSON responses
          }
          throw new Error(errMsg);
        }
        const cType = res.headers.get("content-type") || "application/pdf";
        setContentType(cType);
        const blob = await res.blob();
        const normalizedBlob =
          cType.includes("pdf") && blob.type !== "application/pdf"
            ? new Blob([blob], { type: "application/pdf" })
            : blob;
        createdUrl = URL.createObjectURL(normalizedBlob);
        setBlobUrl(createdUrl);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(
          err instanceof Error ? err.message : "Unable to load PDF preview."
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => {
      controller.abort();
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [url]);

  if (!url) return null;

  const downloadHref = `${url}${url.includes("?") ? "&" : "?"}download=1`;
  const isImage = contentType.startsWith("image/");

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/70 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl max-w-5xl w-full h-[90vh] flex flex-col overflow-hidden shadow-2xl border border-[#E5E7EB]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Bar */}
        <div className="bg-[#121214] text-white px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <FileText className="w-4 h-4 text-[#FF5800] shrink-0" />
            <span className="text-xs sm:text-sm font-bold truncate">
              {title}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {blobUrl && !isImage && (
              <button
                type="button"
                onClick={() => {
                  try {
                    iframeRef.current?.contentWindow?.focus();
                    iframeRef.current?.contentWindow?.print();
                  } catch {
                    window.open(url, "_blank", "noopener,noreferrer");
                  }
                }}
                className="rounded-lg bg-white/15 hover:bg-white/25 px-3 py-1.5 text-[11px] font-bold inline-flex items-center gap-1"
              >
                <Printer className="w-3.5 h-3.5" /> Print
              </button>
            )}
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              className="rounded-lg bg-white/15 hover:bg-white/25 px-3 py-1.5 text-[11px] font-bold inline-flex items-center gap-1"
            >
              <ExternalLink className="w-3.5 h-3.5" /> New Tab
            </a>
            <a
              href={downloadHref}
              className="rounded-lg bg-[#FF5800] hover:bg-[#E04E00] px-3 py-1.5 text-[11px] font-bold inline-flex items-center gap-1"
            >
              <Download className="w-3.5 h-3.5" /> Download
            </a>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-white/15 hover:bg-red-600 px-2.5 py-1.5 text-[11px] font-bold inline-flex items-center gap-1 transition"
              title="Close Preview"
            >
              <X className="w-3.5 h-3.5" /> Close
            </button>
          </div>
        </div>

        {/* Viewer Surface */}
        <div className="flex-1 bg-[#F4F5F7] relative overflow-auto flex items-center justify-center">
          {loading && (
            <div className="flex flex-col items-center gap-2.5 text-[#121214]">
              <Loader2 className="w-7 h-7 animate-spin text-[#FF5800]" />
              <div className="text-xs font-bold">
                Generating &amp; loading PDF preview...
              </div>
            </div>
          )}

          {!loading && error && (
            <div className="max-w-md mx-auto p-6 rounded-2xl bg-white border border-red-200 text-center space-y-3 shadow-sm">
              <div className="text-sm font-extrabold text-red-700">
                Preview Unavailable
              </div>
              <p className="text-xs text-[#52525B]">{error}</p>
              <div className="flex items-center justify-center gap-2 pt-1">
                <a
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-lg bg-[#121214] text-white px-3.5 py-2 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Open in Browser Tab
                </a>
                <a
                  href={downloadHref}
                  className="rounded-lg bg-[#FF5800] text-white px-3.5 py-2 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" /> Download PDF
                </a>
              </div>
            </div>
          )}

          {!loading && !error && blobUrl && isImage && (
            <img
              src={blobUrl}
              alt={title}
              className="max-w-full max-h-full object-contain p-4"
            />
          )}

          {!loading && !error && blobUrl && !isImage && (
            <iframe
              ref={iframeRef}
              src={`${blobUrl}#toolbar=1&navpanes=0&view=FitH`}
              className="w-full h-full border-0 bg-white"
              title={title}
            />
          )}
        </div>
      </div>
    </div>
  );
}
