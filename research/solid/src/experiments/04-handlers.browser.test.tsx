/**
 * Experiment 4: handlers from both sides, with each mechanism.
 */
import { createSignal } from "solid-js";
import { describe, expect, it, vi } from "vitest";

import { composeProps } from "../compose-props.js";
import { DomSlot } from "../dom-slot.js";
import { flush, mount, only } from "./fixture.js";
import { AsChild } from "./wrappers.js";

import type { SolidCompositionOptions } from "../compose-props.js";
import type { Props } from "./wrappers.js";

function composed(
  slot: Props,
  target: Props,
  options?: SolidCompositionOptions,
) {
  return only(
    mount(() => (
      <AsChild slot={slot}>
        {(props) => <button {...composeProps(props, target, options)} />}
      </AsChild>
    )),
  );
}

describe("04 handlers: prop composition", () => {
  it("runs a delegated target handler, then the source", () => {
    const order: string[] = [];
    composed(
      { onClick: () => order.push("source") },
      { onClick: () => order.push("target") },
    ).click();
    expect(order).toEqual(["target", "source"]);
  });

  it("runs a non-delegated handler target first", () => {
    const order: string[] = [];
    const el = composed(
      { onPing: () => order.push("source") },
      { onPing: () => order.push("target") },
    );
    el.dispatchEvent(new Event("ping"));
    expect(order).toEqual(["target", "source"]);
  });

  it("runs an identical function once", () => {
    const handler = vi.fn();
    composed({ onClick: handler }, { onClick: handler }).click();
    expect(handler).toHaveBeenCalledOnce();
  });

  it("calls a bound pair with its data, then the source", () => {
    const order: unknown[] = [];
    const bound = (data: string, event: Event) =>
      order.push([data, event.type]);
    composed(
      { onClick: () => order.push("source") },
      { onClick: [bound, "row-1"] },
    ).click();
    expect(order).toEqual([["row-1", "click"], "source"]);
  });

  it("calls a listener object's handleEvent, then the source", () => {
    const order: string[] = [];
    const listener = { handleEvent: () => order.push("target") };
    const el = composed(
      { onPing: () => order.push("source") },
      { onPing: listener },
    );
    el.dispatchEvent(new Event("ping"));
    expect(order).toEqual(["target", "source"]);
  });

  it("limitation: stopImmediatePropagation in the target does not stop the source (one composed function)", () => {
    const source = vi.fn();
    composed(
      { onClick: source },
      { onClick: (event: Event) => event.stopImmediatePropagation() },
    ).click();
    expect(source).toHaveBeenCalledOnce();
  });

  it("skips the source after preventDefault under skip-source-on-default-prevented", () => {
    const source = vi.fn();
    composed(
      { onClick: source },
      { onClick: (event: Event) => event.preventDefault() },
      { eventPolicy: "skip-source-on-default-prevented" },
    ).click();
    expect(source).not.toHaveBeenCalled();
  });

  function pingBinds(form: "inline" | "variable" | "uncomposed"): number {
    const [tone, setTone] = createSignal("a");
    const add = vi.spyOn(HTMLButtonElement.prototype, "addEventListener");
    const slot = {
      onPing: () => undefined,
      get class() {
        return tone();
      },
    };
    try {
      const el = only(
        mount(() => (
          <AsChild slot={slot}>
            {(props) => {
              if (form === "inline")
                return (
                  <button
                    {...composeProps(props, { onPing: () => undefined })}
                  />
                );
              if (form === "uncomposed") return <button {...props} />;
              const own = composeProps(props, { onPing: () => undefined });
              return <button {...own} />;
            }}
          </AsChild>
        )),
      );
      setTone("b");
      flush();
      expect(el.className).toBe("b");
      return add.mock.calls.filter(([type]) => type === "ping").length;
    } finally {
      add.mockRestore();
    }
  }

  it("platform: the development build re-binds a non-delegated spread handler on every spread run, even with a stable identity", () => {
    // web.dev.js wraps the handler and stores the wrapper as the previous
    // value, so the next run never matches it; web.js stores the handler.
    expect(pingBinds("uncomposed")).toBe(2);
  });

  it("re-binds no more often than an uncomposed spread when the composed props are a variable", () => {
    expect(pingBinds("variable")).toBe(pingBinds("uncomposed"));
  });

  it("limitation: an inline composeProps call is re-evaluated on every spread run", () => {
    let calls = 0;
    const [tone, setTone] = createSignal("a");
    const slot = {
      get class() {
        return tone();
      },
    };
    const counted = (source: Props) => {
      calls += 1;
      return composeProps(source, { title: "t" });
    };
    mount(() => (
      <AsChild slot={slot}>{(props) => <button {...counted(props)} />}</AsChild>
    ));
    const atMount = calls;
    setTone("b");
    flush();
    expect(calls).toBeGreaterThan(atMount);
  });
});

describe("04 handlers: DOM composition", () => {
  it("mismatch: a source listener on the element runs before the target's delegated handler", () => {
    const order: string[] = [];
    const el = only(
      mount(() => (
        <DomSlot onClick={() => order.push("source")}>
          <button onClick={() => order.push("target")} />
        </DomSlot>
      )),
    );
    el.click();
    expect(order).toEqual(["source", "target"]);
  });

  it("mismatch: the target's stopPropagation cannot stop a source listener that already ran", () => {
    const source = vi.fn();
    const el = only(
      mount(() => (
        <DomSlot onClick={source}>
          <button onClick={(event) => event.stopPropagation()} />
        </DomSlot>
      )),
    );
    el.click();
    expect(source).toHaveBeenCalledOnce();
  });

  it("keeps target-first order for a non-delegated event", () => {
    const order: string[] = [];
    const el = only(
      mount(() => (
        <DomSlot onPing={() => order.push("source")}>
          {/* A custom event: spread, since the JSX types list only known events. */}
          <button
            {...({ onPing: () => order.push("target") } as Record<
              string,
              unknown
            >)}
          />
        </DomSlot>
      )),
    );
    el.dispatchEvent(new Event("ping"));
    expect(order).toEqual(["target", "source"]);
  });
});
