// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { MaterialPdfViewer } from "./pdf-viewer";

vi.mock("@/lib/materials/pdf", () => ({
  openPdf: async () => ({
    numPages: 3,
    destroy: vi.fn(),
    getPage: async () => ({
      getViewport: ({ scale }: { scale: number }) => ({
        width: 400 * scale,
        height: 600 * scale,
      }),
      render: () => ({ promise: Promise.resolve(), cancel: vi.fn() }),
    }),
  }),
}));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("keeps a full page for the passage, refocuses its number without reloading, and ignores invalid anchors", async () => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  const context = {
    save: vi.fn(),
    restore: vi.fn(),
    resetTransform: vi.fn(),
    strokeRect: vi.fn(),
  };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    context as unknown as CanvasRenderingContext2D,
  );
  vi.spyOn(HTMLCanvasElement.prototype, "clientHeight", "get").mockReturnValue(
    800,
  );
  vi.spyOn(HTMLCanvasElement.prototype, "clientWidth", "get").mockReturnValue(
    600,
  );
  const load = vi.fn(async () => new Uint8Array(1));
  const onRendered = vi.fn();
  const view = (passage: boolean, box = [0.52, 0.4, 0.56, 0.44]) => (
    <MaterialPdfViewer
      load={load}
      onRendered={onRendered}
      jump={{ passage }}
      jumpPage={2}
      anchor={{ page: 2, box }}
      positionKey="isolated"
    />
  );
  const { rerender } = render(view(true));
  await waitFor(() => expect(onRendered).toHaveBeenCalledWith(2));
  const canvas = screen.getByRole("img") as HTMLCanvasElement;
  const viewport = canvas.parentElement!;
  const overviewWidth = canvas.width;
  expect(overviewWidth).toBeGreaterThan(0);
  expect(viewport.scrollTop).toBe(0);
  rerender(view(false));
  await waitFor(() => expect(viewport.scrollTop).toBe(280));
  expect(viewport.scrollLeft).toBe(284);
  expect(canvas.width).toBeGreaterThan(overviewWidth);
  expect(context.strokeRect).toHaveBeenCalled();
  fireEvent.click(screen.getByText("전체 쪽 보기"));
  await waitFor(() => expect(canvas.width).toBe(overviewWidth));
  expect(viewport.scrollTop).toBe(0);
  fireEvent.click(screen.getByText("번호로 이동"));
  await waitFor(() => expect(viewport.scrollTop).toBe(280));
  rerender(view(true));
  await waitFor(() => expect(viewport.scrollTop).toBe(0));
  rerender(view(false, [0, 0.2, 1, 0.1]));
  await waitFor(() => expect(screen.queryByText("번호로 이동")).toBeNull());
  expect(canvas.width).toBe(overviewWidth);
  expect(load).toHaveBeenCalledTimes(1);
});
