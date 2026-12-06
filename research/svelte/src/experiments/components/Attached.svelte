<!--
  Candidate 2: the child keeps its own attributes and attaches the wrapper's
  contributions with `composeAttachment`, on an element or on a spreading
  component.
-->
<script lang="ts">
  import { composeAttachment } from "../../compose-attachment.js";
  import AsChild from "./AsChild.svelte";
  import Link from "./Link.svelte";

  import type { DomEventPolicy } from "@universal-slots/dom";

  type Props = Record<string | symbol, unknown>;

  let {
    slot,
    own,
    eventPolicy,
    target = "element",
  }: {
    slot: Props;
    own: Props;
    eventPolicy?: DomEventPolicy;
    target?: "element" | "component";
  } = $props();
</script>

<AsChild provided={slot}>
  {#snippet children(props)}
    {#if target === "element"}
      <button {...own} {@attach composeAttachment(props, eventPolicy)}>Go</button>
    {:else}
      <Link {...own} {@attach composeAttachment(props, eventPolicy)}>Go</Link>
    {/if}
  {/snippet}
</AsChild>
