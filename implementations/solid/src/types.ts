import type {
  EventKey,
  SlotCompositionOptions,
} from "@universal-slots/adapter-utils";

/** Handler props as Solid names them: `on` followed by a capital letter. */
export type SolidEventKey = EventKey;

/**
 * Optional policies for `composeProps`: `eventPolicy`, `mergeEvent`,
 * `mergeClass` and `mergeStyle`.
 */
export type SolidCompositionOptions = SlotCompositionOptions;

/** A props object: plain values, getters, or a Solid props proxy. */
export type SolidProps = Record<string, unknown>;
