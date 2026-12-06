<!-- A component target with an `on`-prefixed callback prop of its own. -->
<script lang="ts">
  let {
    onValueChange,
    ...rest
  }: { onValueChange?: (value: string) => void; [key: string]: unknown } = $props();
</script>

<button {...rest} onclick={() => onValueChange?.("next")}>Go</button>
