import { Comment, Fragment, Text, defineComponent, isVNode } from "vue";

import type { DefineComponent, PropType, VNode, VNodeArrayChildren } from "vue";

import { composeVNode, isCompositionTarget } from "./compose-vnode.js";
import type { VueSlotCompositionOptions } from "./types.js";

/** Message of the error thrown when slot content is not one target. */
export const slotError =
  "UniversalSlots Vue Slot expects exactly one element or component child.";

/**
 * Flatten fragments and drop what is not content: comments (development
 * builds keep template comments, and a false `v-if` leaves one), nullish and
 * boolean children, and whitespace-only text.
 */
function slotContent(children: VNodeArrayChildren): unknown[] {
  const content: unknown[] = [];
  for (const child of children) {
    if (Array.isArray(child)) {
      content.push(...slotContent(child));
    } else if (isVNode(child) && child.type === Fragment) {
      content.push(
        ...slotContent((child.children ?? []) as VNodeArrayChildren),
      );
    } else if (isVNode(child) && child.type === Comment) {
      continue;
    } else if (
      child === null ||
      child === undefined ||
      typeof child === "boolean"
    ) {
      continue;
    } else if (isVNode(child) && child.type === Text) {
      if (String(child.children).trim() !== "") content.push(child);
    } else {
      content.push(child);
    }
  }
  return content;
}

/**
 * The single composition target in default-slot content, or `undefined` when
 * the slot has no content. Anything else throws.
 */
export function resolveSlotTarget(
  children: VNodeArrayChildren,
): VNode | undefined {
  const content = slotContent(children);
  if (content.length === 0) return undefined;
  const [first] = content;
  if (content.length > 1 || !isCompositionTarget(first)) {
    throw new Error(slotError);
  }
  return first;
}

/** Props declared by `Slot`; everything else is a contribution. */
export interface SlotProps {
  /** Optional policies: `eventPolicy`, `mergeEvent`, `mergeClass`, `mergeStyle`. */
  composition?: VueSlotCompositionOptions;
}

// Annotated rather than inferred: the inferred type spells out every
// DefineComponent parameter of the Vue version that built it, which older
// Vue 3.5 type declarations reject.
/**
 * Composes its own attributes and listeners onto the single element or
 * component in its default slot, which keeps rendering responsibility.
 *
 * `inheritAttrs` is off, so Vue's attribute fallthrough does not merge the same
 * attributes onto the target again with its own (source-wins) rules. A `ref`
 * on `Slot` refers to the `Slot` instance, whose `$el` is the target; to set a
 * ref on the target, use `composeVNode`.
 */
export const Slot: DefineComponent<SlotProps> = defineComponent({
  name: "UniversalSlot",
  inheritAttrs: false,
  props: {
    /** Optional policies: `eventPolicy`, `mergeEvent`, `mergeClass`, `mergeStyle`. */
    composition: {
      type: Object as PropType<VueSlotCompositionOptions>,
      default: undefined,
    },
  },
  setup(props, { attrs, slots }) {
    return () => {
      const target = resolveSlotTarget(slots.default?.() ?? []);
      if (!target) return null;
      return composeVNode(target, attrs, props.composition);
    };
  },
});
