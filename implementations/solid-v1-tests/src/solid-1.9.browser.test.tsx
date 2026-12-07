/**
 * universal-slots/solid against Solid 1.9: the shared behavior, and the forms
 * only 1.9 has, which the adapter declares as ordinary props.
 */
import { composeProps } from "@universal-slots/solid";
import { createSignal, mergeProps, splitProps, untrack } from "solid-js";
import { describe, expect, it, vi } from "vitest";

import { mount, only } from "./fixture.js";

import type { JSX } from "solid-js";

type Props = Record<string, unknown>;

function AsChild(props: {
  readonly slot: Props;
  readonly children: (slot: Props) => JSX.Element;
}): JSX.Element {
  return untrack(() => props.children(props.slot));
}

function button(slot: Props, own: Props = {}): HTMLButtonElement {
  return only(
    mount(() => (
      <AsChild slot={slot}>
        {(props) => {
          const composed = composeProps(props, own);
          return <button {...composed}>target</button>;
        }}
      </AsChild>
    )),
  ) as HTMLButtonElement;
}

describe("Solid 1.9: shared behavior", () => {
  it("updates in place without re-running the child", () => {
    const [tone, setTone] = createSignal("a");
    const render = vi.fn();
    const slot = {
      get class() {
        return `tone-${tone()}`;
      },
    };
    const container = mount(() => (
      <AsChild slot={slot}>
        {(props) => {
          render();
          const composed = composeProps(props, { class: "link" });
          return <a {...composed} />;
        }}
      </AsChild>
    ));
    const el = only(container);
    expect(el.className).toBe("tone-a link");
    setTone("b");
    expect(only(container)).toBe(el);
    expect(el.className).toBe("tone-b link");
    expect(render).toHaveBeenCalledOnce();
  });

  it("P-02/P-04a lets the target win, explicit undefined included", () => {
    const el = button(
      { type: "button", title: "s", lang: "en" },
      { type: "submit", title: undefined },
    );
    expect(el.type).toBe("submit");
    expect(el.hasAttribute("title")).toBe(false);
    expect(el.lang).toBe("en");
  });

  it("E-01 runs handlers target first, bound pairs included", () => {
    const order: unknown[] = [];
    const bound = (data: string) => order.push(data);
    button(
      { onClick: () => order.push("source") },
      { onClick: [bound, "target"] },
    ).click();
    expect(order).toEqual(["target", "source"]);
  });

  it("skips the source after preventDefault under skip-source-on-default-prevented", () => {
    const source = vi.fn();
    const el = only(
      mount(() => {
        const composed = composeProps(
          { onClick: source },
          { onClick: (event: Event) => event.preventDefault() },
          { eventPolicy: "skip-source-on-default-prevented" },
        );
        return <button {...composed} />;
      }),
    );
    el.click();
    expect(source).not.toHaveBeenCalled();
  });

  it("C-01/S-02 merges class and style", () => {
    const el = button(
      { class: "s", style: { color: "blue", padding: "4px" } },
      { class: "t", style: "color: red" },
    );
    expect(el.className).toBe("s t");
    expect(el.style.color).toBe("red");
    expect(el.style.padding).toBe("4px");
  });

  it("R-01 calls both refs, target first", () => {
    const order: string[] = [];
    const el = button(
      { ref: () => order.push("source") },
      { ref: () => order.push("target") },
    );
    expect(el.tagName).toBe("BUTTON");
    expect(order).toEqual(["target", "source"]);
  });

  it("R-08 calls the same ref on both sides once", () => {
    const shared = vi.fn();
    const el = button({ ref: shared }, { ref: shared });
    // The ref is passed through as is, and 1.9's spread calls a ref with a
    // second, undefined argument.
    expect(shared).toHaveBeenCalledOnce();
    expect(shared.mock.calls[0]?.[0]).toBe(el);
  });

  it("adds an attribute when a props proxy gains a key, beside another attribute", () => {
    const [on, setOn] = createSignal(false);
    const render = vi.fn();
    const slot = mergeProps(() => (on() ? { lang: "en" } : {}));
    const el = only(
      mount(() => (
        <AsChild slot={slot}>
          {(props) => {
            render();
            const composed = composeProps(props, {});
            // Compiles to mergeProps(composed, …), which reads keys live only
            // for a source it recognizes as a props proxy.
            return <a {...composed} dir="rtl" />;
          }}
        </AsChild>
      )),
    );
    expect(el.hasAttribute("lang")).toBe(false);
    setOn(true);
    expect(el.getAttribute("lang")).toBe("en");
    expect(el.getAttribute("dir")).toBe("rtl");
    expect(render).toHaveBeenCalledOnce();
  });

  it("splitProps sees a key the source gains later", () => {
    const [on, setOn] = createSignal(false);
    const slot = mergeProps(() => (on() ? { lang: "en" } : {}));
    const [, rest] = splitProps(composeProps(slot, { dir: "rtl" }), ["dir"]);
    setOn(true);
    expect(rest["lang"]).toBe("en");
  });

  it("platform: a 1.9 spread calls a ref only when it is a function", () => {
    const entry = vi.fn();
    const el = only(mount(() => <button {...({ ref: [entry] } as Props)} />));
    expect(el.tagName).toBe("BUTTON");
    expect(entry).not.toHaveBeenCalled();
  });
});

describe("Solid 1.9: declared forms", () => {
  it("declared: lowercase onclick is a 1.9 handler but is merged as an ordinary prop", () => {
    const order: string[] = [];
    button(
      { onclick: () => order.push("source") },
      { onclick: () => order.push("target") },
    ).click();
    expect(order).toEqual(["target"]);
  });

  it("declared: classList is merged as an ordinary prop; the target's object wins", () => {
    expect(
      button({ classList: { s: true } }, { classList: { t: true } }).className,
    ).toBe("t");
  });
});
