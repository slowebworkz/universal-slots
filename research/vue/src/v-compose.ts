/**
 * Research prototype: the DOM primitive (`lib/dom`) as a Vue directive, the
 * alternative mechanism the plan asks to compare. NOT a public API.
 *
 *   h("a", …) with withDirectives(vnode, [[vCompose, layer]])
 */
import { composeElement } from "@universal-slots/dom";
import type {
  CompositionHandle,
  DomCompositionLayer,
} from "@universal-slots/dom";
import type { Directive } from "vue";

const handles = new WeakMap<Element, CompositionHandle>();

function apply(
  el: Element,
  layer: DomCompositionLayer | null | undefined,
): void {
  const handle = handles.get(el);
  if (!layer) {
    handle?.dispose();
    handles.delete(el);
  } else if (handle) {
    handle.update(layer);
  } else {
    handles.set(el, composeElement(el, layer));
  }
}

export const vCompose: Directive<Element, DomCompositionLayer | null> = {
  mounted: (el, binding) => apply(el, binding.value),
  updated: (el, binding) => apply(el, binding.value),
  beforeUnmount: (el) => apply(el, null),
  // Server rendering never runs the hooks above; this is the only way to put
  // the contribution into server markup.
  getSSRProps: (binding) => {
    const layer = binding.value;
    if (!layer) return undefined;
    const attrs: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(layer.attrs ?? {})) {
      if (value !== false && value != null) attrs[key] = value;
    }
    if (layer.class !== undefined) attrs["class"] = layer.class;
    return attrs;
  },
};
