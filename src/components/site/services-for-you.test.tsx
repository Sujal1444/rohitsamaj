import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { services } from "@/lib/directory-content";
import { ServicesForYou } from "./services-for-you";

vi.mock("@tanstack/react-router", async () => {
  const React = await import("react");
  return {
    Link: ({ children, to, ...props }: React.PropsWithChildren<{ to: string }>) =>
      React.createElement("a", { ...props, href: to }, children),
  };
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("ServicesForYou", () => {
  it("advances the strip when scroll offsets are rounded to whole pixels", () => {
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
      frames.push(callback);
      return frames.length;
    });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});

    const { getByLabelText } = render(
      <ServicesForYou
        country="UK"
        categories={services.filter((service) => service.country === "UK").slice(0, 2)}
      />,
    );
    const scroller = getByLabelText("Service categories");
    let scrollLeft = 0;
    Object.defineProperties(scroller, {
      clientWidth: { configurable: true, value: 100 },
      scrollWidth: { configurable: true, value: 500 },
      scrollLeft: {
        configurable: true,
        get: () => scrollLeft,
        set: (value: number) => {
          scrollLeft = Math.round(value);
        },
      },
    });

    frames.shift()?.(0);
    frames.shift()?.(50);

    expect(scroller.scrollLeft).toBe(1);
  });
});
