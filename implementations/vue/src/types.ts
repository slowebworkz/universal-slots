import type {
  EventKey,
  SlotCompositionOptions,
} from "@universal-slots/adapter-utils";
import type { VNodeRef } from "vue";

/**
 * Listener props as Vue names them: `on` followed by a capital letter or
 * another non-lowercase character, such as `onClick` or `onUpdate:modelValue`.
 */
export type VueEventKey = EventKey;

/**
 * Optional policies for `Slot` (its `composition` prop) and `composeVNode`:
 * `eventPolicy`, `mergeEvent`, `mergeClass` and `mergeStyle`.
 */
export type VueSlotCompositionOptions = SlotCompositionOptions;

/**
 * Contributions composed onto a target: any props, attributes and listeners,
 * plus an optional `ref` set on the target alongside the target's own ref.
 */
export type VueCompositionSource = Record<string, unknown> & {
  ref?: VNodeRef;
};
