import type { SlotCompositionOptions } from "@universal-slots/adapter-utils";

/**
 * Handler props as Svelte names them on an element: `on` followed by the
 * lowercase event name (`onclick`, `onkeydown`, `onclickcapture`).
 */
export type SvelteEventKey = `on${Lowercase<string>}`;

/**
 * Optional policies for `composeProps`: `eventPolicy`, `mergeEvent`,
 * `mergeClass` and `mergeStyle`.
 */
export type SvelteCompositionOptions = SlotCompositionOptions;

/**
 * A props object. Symbol keys carry attachments (`{@attach}`, or a key from
 * `createAttachmentKey()`).
 */
export type SvelteProps = Record<string | symbol, unknown>;
