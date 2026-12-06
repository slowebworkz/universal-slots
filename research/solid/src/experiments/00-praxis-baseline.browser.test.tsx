/**
 * Experiment 0: Praxis Kit's documented `asChild` pattern without
 * UniversalSlots. The spread order in the consumer's JSX decides each key.
 */
import { describe, expect, it, vi } from "vitest";

import { mount, only } from "./fixture.js";
import { AsChild } from "./wrappers.js";

import type { Props } from "./wrappers.js";

function setup(position: "last" | "first") {
  const wrapperClick = vi.fn();
  const childClick = vi.fn();
  const wrapperRef = vi.fn();
  const childRef = vi.fn();
  const slot: Props = {
    title: "wrapper",
    class: "wrapper",
    style: { color: "blue", padding: "4px" },
    onClick: wrapperClick,
    ref: wrapperRef,
  };
  const el = only(
    mount(() => (
      <AsChild slot={slot}>
        {(props) =>
          position === "last" ? (
            <a
              title="child"
              class="child"
              style={{ color: "red" }}
              onClick={childClick}
              ref={childRef}
              {...props}
            />
          ) : (
            <a
              {...props}
              title="child"
              class="child"
              style={{ color: "red" }}
              onClick={childClick}
              ref={childRef}
            />
          )
        }
      </AsChild>
    )),
  );
  el.click();
  return { el, wrapperClick, childClick, wrapperRef, childRef };
}

describe("00 Praxis Kit baseline", () => {
  it("mismatch: spread last (the README's form) lets the wrapper replace every key", () => {
    const r = setup("last");
    expect(r.el.title).toBe("wrapper");
    expect(r.el.className).toBe("wrapper");
    expect(r.el.style.color).toBe("blue");
    expect(r.el.style.padding).toBe("4px");
    expect(r.wrapperClick).toHaveBeenCalledOnce();
    expect(r.childClick).not.toHaveBeenCalled();
    expect(r.wrapperRef).toHaveBeenCalledWith(r.el);
  });

  it("mismatch: spread first lets the child replace every key", () => {
    const r = setup("first");
    expect(r.el.title).toBe("child");
    expect(r.el.className).toBe("child");
    expect(r.el.style.color).toBe("red");
    expect(r.el.style.padding).toBe("");
    expect(r.childClick).toHaveBeenCalledOnce();
    expect(r.wrapperClick).not.toHaveBeenCalled();
    expect(r.childRef).toHaveBeenCalledWith(r.el);
  });

  it("platform: a ref on the element and a ref in the spread both run, in either position", () => {
    for (const position of ["last", "first"] as const) {
      const r = setup(position);
      expect(r.childRef).toHaveBeenCalledExactlyOnceWith(r.el);
      expect(r.wrapperRef).toHaveBeenCalledExactlyOnceWith(r.el);
    }
  });
});
