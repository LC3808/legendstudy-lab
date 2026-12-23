"use client";
import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { openPdf } from "@/lib/materials/pdf";
/** load must return ONLY the authorized asset, never an original masked by page UI. */
export function MaterialPdfViewer({
  load,
  positionKey,
  jumpPage = 1,
  jump,
  anchor,
  onRendered,
  onUnavailable,
}: {
  load: () => Promise<Uint8Array>;
  positionKey: string;
  jumpPage?: number;
  jump?: { passage: boolean };
  anchor?: { page: number; box?: number[] };
  onUnavailable?: () => void;
  onRendered?: (page: number) => void;
}) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null),
    [error, setError] = useState(false),
    [attempt, setAttempt] = useState(0),
    [page, setPage] = useState(1),
    [manualZoom, setZoom] = useState<number>(),
    [overview, showOverview] = useState(jump?.passage ?? false);
  const [unavailable, markUnavailable] = useState(false);
  const previousTarget = useRef(jump);
  const previousJump = useRef(jumpPage);
  const [width, setWidth] = useState(600);
  const canvas = useRef<HTMLCanvasElement>(null),
    viewport = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    let active = true;
    let loaded: PDFDocumentProxy | undefined;
    load()
      .then((bytes) => openPdf(bytes, canvas.current?.ownerDocument))
      .then((d) => {
        loaded = d;
        if (!active) {
          void d.destroy();
          return;
        }
        let p = previousJump.current;
        if (!onRendered)
          try {
            p = Number(sessionStorage.getItem(positionKey)) || p;
          } catch {}
        if (onRendered && (p < 1 || p > d.numPages)) throw Error("PDF_CHANGED");
        setPage(Math.min(d.numPages, Math.max(1, p)));
        setDoc(d);
        setError(false);
      })
      .catch((reason) => {
        if (active) {
          setError(true);
          markUnavailable(reason instanceof Error && ["PDF_UNAVAILABLE", "PDF_CHANGED", "PDF_DENIED"].includes(reason.message));
          onUnavailable?.();
        }
      });
    return () => {
      active = false;
      setDoc(null);
      void loaded?.destroy();
    };
  }, [load, positionKey, attempt, onRendered, onUnavailable]); // position is deliberately independent of a question jump
  useEffect(() => {
    if (
      !doc ||
      (previousJump.current === jumpPage && previousTarget.current === jump)
    )
      return;
    previousJump.current = jumpPage;
    previousTarget.current = jump;
    queueMicrotask(() => {
      setPage(Math.max(1, Math.min(doc.numPages, jumpPage)));
      setZoom(undefined);
      showOverview(jump?.passage ?? false);
    });
  }, [jumpPage, jump, doc]);
  const box = anchor?.box;
  const pinned =
    !!box &&
    box.length === 4 &&
    box.every((n) => Number.isFinite(n) && n >= 0 && n <= 1) &&
    box[0] < box[2] &&
    box[1] < box[3];
  const focused = pinned && anchor?.page === page && !overview;
  const zoom = manualZoom ?? (focused ? (width < 600 ? 1.5 : 1.2) : 1);
  useEffect(() => {
    if (!doc || !canvas.current) return;
    let active = true;
    let cancel: (() => void) | undefined;
    const render = async () => {
      try {
        const p = await doc.getPage(page);
        if (!active || !canvas.current) return;
        const natural = p.getViewport({ scale: 1 });
        const view = p.getViewport({
          scale: Math.min(2, (width - 16) / natural.width) * zoom,
        });
        const el = canvas.current;
        el.width = view.width * 2;
        el.height = view.height * 2;
        el.style.width = `${view.width}px`;
        el.style.height = `${view.height}px`;
        const task = p.render({
          canvas: el,
          viewport: view,
          transform: [2, 0, 0, 2, 0, 0],
        });
        cancel = () => task.cancel();
        await task.promise;
        if (active) {
          // Outline the verified question number only. Keep the surrounding page intact.
          if (anchor && viewport.current) {
            viewport.current.scrollTop = 0;
            viewport.current.scrollLeft = 0;
          }
          if (anchor?.page === page && pinned && box) {
            const [x, y, r, b] = box;
            const ctx = el.getContext("2d");
            if (ctx && x < r && y < b) {
              ctx.save();
              ctx.resetTransform();
              ctx.strokeStyle = "#2563EB";
              ctx.lineWidth = 4;
              ctx.strokeRect(
                x * el.width - 4,
                y * el.height - 4,
                (r - x) * el.width + 8,
                (b - y) * el.height + 8,
              );
              ctx.restore();
              if (viewport.current && focused) {
                viewport.current.scrollTop = Math.max(
                  0,
                  y * el.clientHeight - 40,
                );
                viewport.current.scrollLeft = Math.max(
                  0,
                  x * el.clientWidth - 28,
                );
              }
            }
          }
          if (onRendered) onRendered(page);
          else
            try {
              sessionStorage.setItem(positionKey, String(page));
            } catch {}
        }
      } catch (e) {
        if (
          active &&
          !(e instanceof Error && e.name === "RenderingCancelledException")
        ) {
          setError(true);
          onUnavailable?.();
        }
      }
    };
    void render();
    return () => {
      active = false;
      cancel?.();
    };
  }, [
    doc,
    page,
    zoom,
    positionKey,
    width,
    onRendered,
    onUnavailable,
    anchor,
    box,
    pinned,
    focused,
    jump,
  ]);
  return (
    <section className="material-pdf" aria-label="PDF 문제 뷰어">
      <div className="material-toolbar">
        <button
          disabled={!doc || page <= 1}
          onClick={() => setPage((p) => p - 1)}
          aria-label="이전 페이지"
        >
          ←
        </button>
        <label>
          페이지{" "}
          <input
            type="number"
            min={1}
            max={doc?.numPages ?? 1}
            value={page}
            onChange={(e) =>
              setPage(
                Math.max(
                  1,
                  Math.min(doc?.numPages ?? 1, Number(e.target.value) || 1),
                ),
              )
            }
          />
        </label>
        <span>/ {doc?.numPages ?? "—"}</span>
        <button
          disabled={!doc || page >= doc.numPages}
          onClick={() => setPage((p) => p + 1)}
          aria-label="다음 페이지"
        >
          →
        </button>
        <button
          onClick={() => setZoom(Math.max(0.5, zoom - 0.25))}
          aria-label="축소"
        >
          −
        </button>
        <button
          onClick={() => setZoom(Math.min(3, zoom + 0.25))}
          aria-label="확대"
        >
          ＋
        </button>
        {anchor && pinned && (
          <button
            disabled={!doc}
            onClick={() => {
              setPage(anchor.page);
              setZoom(undefined);
              showOverview(focused && manualZoom == null);
            }}
          >
            {focused && manualZoom == null ? "전체 쪽 보기" : "번호로 이동"}
          </button>
        )}
      </div>
      {error ? (
        <div role="alert">
          {onUnavailable
            ? unavailable
              ? "등록된 문제지가 변경되었거나 이용할 수 없어요. 자료가 복구되어야 채점할 수 있어요."
              : "문제지를 확인하지 못해 채점할 수 없어요. 연결 상태를 확인해 주세요."
            : "PDF를 열지 못했어요."}{" "}
          {onUnavailable && <p>제출한 답은 유지돼요. 문제 선택으로 돌아가 나중에 이어 풀 수 있어요.</p>}
          <button
            onClick={() => {
              setError(false);
              markUnavailable(false);
              setAttempt((x) => x + 1);
            }}
          >
            다시 시도
          </button>
        </div>
      ) : !doc ? (
        <p role="status">PDF를 불러오고 있어요.</p>
      ) : null}
      <div className="material-pdf-scroll" ref={viewport}>
        <canvas ref={canvas} aria-label={`PDF ${page}페이지`} role="img" />
      </div>
    </section>
  );
}
