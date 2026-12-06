<!--
  The child composes the wrapper's props with its own and spreads the result
  onto an element, a spreading component, a component with an `on`-prefixed
  callback, or a component that does not spread.
-->
<script lang="ts">
  import { composeProps } from "../../index.js";
  import AsChild from "./AsChild.svelte";
  import Callback from "./Callback.svelte";
  import Closed from "./Closed.svelte";
  import Link from "./Link.svelte";

  import type { SvelteCompositionOptions } from "../../index.js";

  type Props = Record<string | symbol, unknown>;

  let {
    slot,
    own,
    options,
    target = "element",
    compose = composeProps,
  }: {
    slot: Props;
    own: Props;
    options?: SvelteCompositionOptions;
    target?: "element" | "component" | "closed" | "callback";
    compose?: typeof composeProps;
  } = $props();
</script>

<AsChild provided={slot}>
  {#snippet children(props)}
    {#if target === "element"}
      <button {...compose(props, own, options)}>Go</button>
    {:else if target === "component"}
      <Link {...compose(props, own, options)}>Go</Link>
    {:else if target === "callback"}
      <Callback {...compose(props, own, options)} />
    {:else}
      <Closed {...compose(props, own, options)} />
    {/if}
  {/snippet}
</AsChild>
