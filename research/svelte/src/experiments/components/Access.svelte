<!--
  Candidate 1 with element access on both sides: the wrapper contributes an
  attachment, and the target has its own attachment and `bind:this`. The
  target switches element behind `{#if}`.
-->
<script lang="ts">
  import { composeProps } from "../../compose-props.js";
  import AsChild from "./AsChild.svelte";

  type Props = Record<string | symbol, unknown>;

  let {
    slot,
    own,
    variant,
    targetAttach,
    bound,
  }: {
    slot: Props;
    own: Props;
    variant: "button" | "link";
    targetAttach: (element: Element) => () => void;
    bound: { element?: Element | undefined };
  } = $props();
</script>

<AsChild provided={slot}>
  {#snippet children(props)}
    {#if variant === "button"}
      <button {...composeProps(props, own)} bind:this={bound.element} {@attach targetAttach}
        >Go</button
      >
    {:else}
      <a href="/go" {...composeProps(props, own)} bind:this={bound.element} {@attach targetAttach}
        >Go</a
      >
    {/if}
  {/snippet}
</AsChild>
