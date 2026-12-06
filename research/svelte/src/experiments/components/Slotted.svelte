<!-- Candidate 3: the Slot component around each child shape. -->
<script lang="ts">
  import Slot from "../../Slot.svelte";
  import Link from "./Link.svelte";

  type Props = Record<string, unknown>;

  let {
    slot,
    own,
    shape,
    onreport,
  }: {
    slot: Props;
    own: Props;
    shape: "one" | "two" | "none" | "text" | "component" | "switch-a" | "switch-b";
    onreport: (message: string) => void;
  } = $props();
</script>

<Slot {...slot} {onreport}>
  {#if shape === "one"}
    <button {...own}>Go</button>
  {:else if shape === "two"}
    <button>One</button><button>Two</button>
  {:else if shape === "text"}
    Plain text
  {:else if shape === "component"}
    <Link {...own}>Go</Link>
  {:else if shape === "switch-a"}
    <button {...own}>A</button>
  {:else if shape === "switch-b"}
    <a href="/b" {...own}>B</a>
  {/if}
</Slot>
