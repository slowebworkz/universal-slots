<!--
  Candidate 3: a `Slot` that renders a plain child snippet and composes onto
  the one element it produces. A snippet's output cannot be inspected, and a
  component has no handle on its own DOM range, so the Slot brackets the
  output with two marker elements and looks between them after mount.

  Research prototype only: not a public API.
-->
<script lang="ts">
  import { composeElement } from "@universal-slots/dom";

  import { toLayer } from "./compose-attachment.js";

  import type { DomEventPolicy } from "@universal-slots/dom";
  import type { Snippet } from "svelte";

  let {
    children,
    eventPolicy = "chain",
    onreport,
    ...contributions
  }: {
    children?: Snippet;
    eventPolicy?: DomEventPolicy;
    onreport?: (message: string) => void;
    [key: string]: unknown;
  } = $props();

  let start: HTMLTemplateElement | undefined = $state();
  let end: HTMLTemplateElement | undefined = $state();

  /** Element children between the markers; text that is not whitespace counts as a node. */
  function between(): { elements: Element[]; text: boolean } {
    const elements: Element[] = [];
    let text = false;
    for (let node = start?.nextSibling; node && node !== end; node = node.nextSibling) {
      if (node instanceof Element) elements.push(node);
      else if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) text = true;
    }
    return { elements, text };
  }

  $effect(() => {
    const layer = toLayer({ ...contributions });
    const { elements, text } = between();
    if (elements.length !== 1 || text) {
      onreport?.(
        `Slot expects one element, found ${String(elements.length)}${text ? " and text" : ""}.`,
      );
      return;
    }
    const handle = composeElement(elements[0] as Element, layer, { eventPolicy });
    return () => handle.dispose();
  });
</script>

<template data-slot-start bind:this={start}></template>{@render children?.()}<template
  data-slot-end
  bind:this={end}
></template>
