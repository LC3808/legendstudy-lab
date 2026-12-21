import { expect, it, vi } from "vitest";
import RouteError from "./error";

it.each(["ChunkLoadError", "Error"])("retries %s without automatic reloads", (name) => {
  const reload = vi.fn(), reset = vi.fn();
  vi.stubGlobal("window", { location: { reload } });
  try {
    const error = Object.assign(new Error("test"), { name });
    const view = RouteError({ error, reset });
    expect(reload).not.toHaveBeenCalled();
    view.props.children.props.children.at(-1).props.onClick();
    expect(reload).toHaveBeenCalledTimes(name === "ChunkLoadError" ? 1 : 0);
    expect(reset).toHaveBeenCalledTimes(name === "ChunkLoadError" ? 0 : 1);
  } finally {
    vi.unstubAllGlobals();
  }
});
