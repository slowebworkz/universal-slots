/**
 * Experiment 9: the Solid 2 prop-composition prototype, unchanged, against
 * Solid 1.9: experiments 1, 3 and 4, and the forms only 1.9 has.
 */
import { createSignal, untrack } from "solid-js";
import { describe, expect, it, vi } from "vitest";

import { composeProps } from "../../solid/src/compose-props.js";
import { mount, only } from "./fixture.js";

import type { JSX } from "solid-js";

type Props = Record<string, unknown>;

function AsChild(props: {
  readonly slot: Props;
  readonly children: (slot: Props) => JSX.Element;
}): JSX.Element {
  return untrack(() => props.children(props.slot));
}

function composed(slot: Props, target: Props) {
  return only(
    mount(() => (
      <AsChild slot={slot}>
        {(props) => <button {...composeProps(props, target)} />}
      </AsChild>
    )),
  );
}

describe("09 Solid 1.9: the shared cases", () => {
  it("updates in place without re-running the child (experiment 1)", () => {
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
          const own = composeProps(props, { class: "link" });
          return <a {...own} />;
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

  it("lets the target win, explicit undefined included (experiment 3)", () => {
    const el = composed(
      { type: "button", title: "s", lang: "en" },
      { type: "submit", title: undefined },
    );
    expect((el as HTMLButtonElement).type).toBe("submit");
    expect(el.hasAttribute("title")).toBe(false);
    expect(el.lang).toBe("en");
  });

  it("runs handlers target first, bound pairs included (experiment 4)", () => {
    const order: unknown[] = [];
    const bound = (data: string) => order.push(data);
    composed(
      { onClick: () => order.push("source") },
      { onClick: [bound, "target"] },
    ).click();
    expect(order).toEqual(["target", "source"]);
  });

  it("platform: a 1.9 spread calls a ref only when it is a function", () => {
    const entry = vi.fn();
    composed({}, { ref: [entry] });
    expect(entry).not.toHaveBeenCalled();
  });

  it("calls both refs, target first, through one composed function (experiment 6)", () => {
    const order: string[] = [];
    const el = composed(
      { ref: () => order.push("source") },
      { ref: () => order.push("target") },
    );
    expect(el.tagName).toBe("BUTTON");
    expect(order).toEqual(["target", "source"]);
  });

  it("merges class strings and style the same way", () => {
    const el = composed(
      { class: "s", style: { color: "blue", padding: "4px" } },
      { class: "t", style: "color: red" },
    );
    expect(el.className).toBe("s t");
    expect(el.style.color).toBe("red");
    expect(el.style.padding).toBe("4px");
  });
});

describe("09 Solid 1.9: forms the Solid 2 prototype does not handle", () => {
  it("mismatch: lowercase onclick is a 1.9 handler, but the prototype treats it as ordinary and drops the source", () => {
    const order: string[] = [];
    composed(
      { onclick: () => order.push("source") },
      { onclick: () => order.push("target") },
    ).click();
    expect(order).toEqual(["target"]);
  });

  it("mismatch: classList is merged as an ordinary prop, so the target's object replaces the source's", () => {
    const el = composed({ classList: { s: true } }, { classList: { t: true } });
    expect(el.className).toBe("t");
  });
});
