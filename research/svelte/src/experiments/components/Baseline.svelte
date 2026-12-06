<!--
  Experiment 0: Praxis Kit's documented asChild pattern, without
  UniversalSlots. The child writes its own attributes and spreads the
  wrapper's props first or last.
-->
<script lang="ts">
  import AsChild from "./AsChild.svelte";

  type Props = Record<string | symbol, unknown>;

  let {
    slot,
    order,
    childClick,
    childAttach,
  }: {
    slot: Props;
    order: "first" | "last";
    childClick: (event: Event) => void;
    childAttach: (element: Element) => void;
  } = $props();
</script>

<AsChild provided={slot}>
  {#snippet children(props)}
    {#if order === "first"}
      <a
        {...props}
        href="/home"
        title="child"
        class="child"
        style="padding: 4px"
        onclick={childClick}
        {@attach childAttach}>Home</a
      >
    {:else}
      <a
        href="/home"
        title="child"
        class="child"
        style="padding: 4px"
        onclick={childClick}
        {@attach childAttach}
        {...props}>Home</a
      >
    {/if}
  {/snippet}
</AsChild>
