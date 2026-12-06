/**
 * Candidate 2, attachment composition: an attachment that overlays a
 * wrapper's contributions onto the element it is attached to with
 * `composeElement` from `lib/dom`, as the Web adapter does.
 *
 * Research prototype only: not a public API.
 */
import { composeElement } from "@universal-slots/dom";

import { mergeSvelteClass } from "./compose-props.js";

import type {
  DomCompositionLayer,
  DomEventPolicy,
  ListenerValue,
} from "@universal-slots/dom";

type Props = Readonly<Record<string, unknown>>;

/** Maps Svelte-style props to a `lib/dom` layer: `onclick` → `on.click`. */
export function toLayer(props: Props): DomCompositionLayer {
  const attrs: Record<string, string> = {};
  const on: Record<string, ListenerValue> = {};
  let className: string | undefined;
  let style: Record<string, string> | undefined;
  for (const [key, value] of Object.entries(props)) {
    if (key === "class") {
      const merged = mergeSvelteClass(value, undefined);
      if (typeof merged === "string") className = merged;
    } else if (key === "style") style = value as Record<string, string>;
    else if (/^on[a-z]/.test(key) && typeof value === "function") {
      const name = key.slice(2);
      on[name.endsWith("capture") ? name.slice(0, -7) : name] = name.endsWith(
        "capture",
      )
        ? { handler: value as ListenerValue as never, capture: true }
        : (value as ListenerValue);
    } else if (value != null && typeof value !== "function")
      attrs[key] = String(value);
  }
  return {
    attrs,
    on,
    ...(className === undefined ? {} : { class: className }),
    ...(style === undefined ? {} : { style }),
  };
}

/**
 * `{@attach composeAttachment(props)}`. Reading `props` inside the
 * attachment makes it re-run (dispose, then compose again) when a
 * contribution changes.
 */
export function composeAttachment(
  props: Props,
  eventPolicy: DomEventPolicy = "chain",
): (element: Element) => () => void {
  return (element) => {
    const handle = composeElement(element, toLayer({ ...props }), {
      eventPolicy,
    });
    return () => handle.dispose();
  };
}
