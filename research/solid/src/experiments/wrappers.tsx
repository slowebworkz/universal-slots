/**
 * Shared shapes for the experiments: a Praxis Kit-style `asChild` wrapper
 * that hands its contributions to a render prop, and a component target that
 * spreads what it receives onto its root.
 */
import { untrack } from "solid-js";

import type { JSX } from "@solidjs/web";

export type Props = Record<string, unknown>;

/**
 * Calls its render prop once, untracked, with `slot`, as Praxis Kit's
 * `tryRenderAsChild` does. `slot` may hold getters, so contributions stay
 * reactive through it.
 */
export function AsChild(props: {
  readonly slot: Props;
  readonly children: (slot: Props) => JSX.Element;
}): JSX.Element {
  return untrack(() => props.children(props.slot));
}

/** A component target that forwards every prop to its root anchor. */
export function Link(props: Props): JSX.Element {
  return <a {...props} />;
}
