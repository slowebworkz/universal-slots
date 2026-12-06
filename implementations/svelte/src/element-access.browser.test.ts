/**
 * Element access on both sides: the wrapper contributes an attachment; the
 * target has its own attachment and `bind:this`.
 */
import { createAttachmentKey } from "svelte/attachments";
import { describe, expect, it, vi } from "vitest";

import Access from "./test/components/Access.svelte";
import Composed from "./test/components/Composed.svelte";
import { flush, mount, only } from "./test/fixture.js";
import { reactive } from "./test/state.svelte.js";

function setup() {
  const sourceCleanup = vi.fn();
  const targetCleanup = vi.fn();
  const sourceAttach = vi.fn<(element: Element) => () => void>(
    () => sourceCleanup,
  );
  const targetAttach = vi.fn<(element: Element) => () => void>(
    () => targetCleanup,
  );
  const bound: { element?: Element | undefined } = {};
  const props = reactive({
    slot: { title: "a", [Symbol("@attach")]: sourceAttach } as Record<
      string | symbol,
      unknown
    >,
    own: {},
    variant: "button" as "button" | "link",
    targetAttach,
    bound,
  });
  const container = mount(Access, props);
  return {
    container,
    props,
    bound,
    sourceAttach,
    targetAttach,
    sourceCleanup,
    targetCleanup,
  };
}

describe("Svelte element access", () => {
  it("gives the wrapper's attachment, the target's attachment and bind:this the same element", () => {
    const s = setup();
    const el = only(s.container);
    expect(s.sourceAttach).toHaveBeenCalledExactlyOnceWith(el);
    expect(s.targetAttach).toHaveBeenCalledExactlyOnceWith(el);
    expect(s.props.bound.element).toBe(el);
  });

  it("does not re-run either attachment when an unrelated contribution changes", () => {
    const s = setup();
    s.props.slot["title"] = "b";
    flush();
    expect(only(s.container).title).toBe("b");
    expect(s.sourceAttach).toHaveBeenCalledOnce();
    expect(s.targetAttach).toHaveBeenCalledOnce();
    expect(s.sourceCleanup).not.toHaveBeenCalled();
  });

  it("re-runs the wrapper's attachment, with cleanup, when its identity changes", () => {
    const s = setup();
    const next = vi.fn();
    const key = Object.getOwnPropertySymbols(s.props.slot)[0] as symbol;
    s.props.slot[key] = next;
    flush();
    expect(s.sourceCleanup).toHaveBeenCalledOnce();
    expect(next).toHaveBeenCalledExactlyOnceWith(only(s.container));
    expect(s.targetAttach).toHaveBeenCalledOnce();
  });

  it("cleans up on the old element and attaches to the new one when the target switches", () => {
    const s = setup();
    const first = only(s.container);
    s.props.variant = "link";
    flush();
    const second = only(s.container);
    expect(second).not.toBe(first);
    expect(s.sourceCleanup).toHaveBeenCalledOnce();
    expect(s.targetCleanup).toHaveBeenCalledOnce();
    expect(s.sourceAttach).toHaveBeenLastCalledWith(second);
    expect(s.targetAttach).toHaveBeenLastCalledWith(second);
    expect(s.props.bound.element).toBe(second);
  });

  it("reaches a spreading component's root element", () => {
    const attach = vi.fn();
    const el = only(
      mount(Composed, {
        slot: { [Symbol("@attach")]: attach },
        own: { [Symbol("@attach")]: attach },
        target: "component",
      }),
    );
    expect(el.tagName).toBe("A");
    expect(attach).toHaveBeenCalledTimes(2);
    expect(attach).toHaveBeenNthCalledWith(1, el);
  });

  it("keeps keys made with createAttachmentKey from both sides", () => {
    const source = vi.fn();
    const target = vi.fn();
    const el = only(
      mount(Composed, {
        slot: { [createAttachmentKey()]: source },
        own: { [createAttachmentKey()]: target },
      }),
    );
    expect(source).toHaveBeenCalledExactlyOnceWith(el);
    expect(target).toHaveBeenCalledExactlyOnceWith(el);
  });
});
