/**
 * Candidate 2, DOM composition: a `Slot` that resolves its single child to an
 * element and overlays its own props onto it with `composeElement` from
 * `lib/dom`, as the Web adapter does.
 *
 * Research prototype only: not a public API.
 */
import { composeElement } from "@universal-slots/dom";
import { children, createEffect, omit } from "solid-js";

import type { JSX } from "@solidjs/web";
import type {
  DomCompositionLayer,
  DomEventPolicy,
  ListenerValue,
} from "@universal-slots/dom";

export interface DomSlotProps {
  readonly children?: JSX.Element;
  readonly eventPolicy?: DomEventPolicy;
  readonly [key: string]: unknown;
}

/** Maps Solid-style props to a `lib/dom` layer: `onClick` → `on.click`. */
function toLayer(
  props: Readonly<Record<string, unknown>>,
): DomCompositionLayer {
  const attrs: Record<string, string> = {};
  const on: Record<string, ListenerValue> = {};
  let className: string | undefined;
  let style: Record<string, string> | undefined;
  for (const [key, value] of Object.entries(props)) {
    if (key === "class") className = value as string;
    else if (key === "style") style = value as Record<string, string>;
    else if (/^on[A-Z]/.test(key))
      on[key.slice(2).toLowerCase()] = value as ListenerValue;
    else if (value != null) attrs[key] = String(value);
  }
  return {
    attrs,
    on,
    ...(className === undefined ? {} : { class: className }),
    ...(style === undefined ? {} : { style }),
  };
}

export function DomSlot(props: DomSlotProps): JSX.Element {
  const resolved = children(() => props.children);
  const contributions = omit(props, "children", "eventPolicy");
  createEffect(
    () => {
      const nodes = resolved.toArray();
      // No DOM on the server: there is nothing to compose onto there.
      const element =
        typeof Element !== "undefined" &&
        nodes.length === 1 &&
        nodes[0] instanceof Element
          ? nodes[0]
          : undefined;
      return { element, layer: toLayer({ ...contributions }) };
    },
    ({ element, layer }) => {
      if (!element) return;
      const handle = composeElement(element, layer, {
        eventPolicy: props.eventPolicy ?? "chain",
      });
      return () => handle.dispose();
    },
  );
  return <>{resolved()}</>;
}
