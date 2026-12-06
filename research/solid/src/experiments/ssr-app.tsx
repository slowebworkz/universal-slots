/**
 * Components for experiment 8. The browser test hydrates them; the
 * `renderOnServer` command loads this same file through Vite's SSR pipeline
 * and calls a `render*` export, so it is compiled for the server there.
 */
import { renderToString } from "@solidjs/web";

import { composeProps } from "../compose-props.js";
import { DomSlot } from "../dom-slot.js";
import { AsChild } from "./wrappers.js";

export const clicks: string[] = [];

export function ComposedApp() {
  const slot = {
    class: ["source", { on: true }],
    style: "color: blue; padding: 4px",
    title: "source",
    "data-source": "1",
    onClick: () => clicks.push("source"),
  };
  return (
    <AsChild slot={slot}>
      {(props) => {
        const own = composeProps(props, {
          class: "target",
          style: { color: "red" },
          title: "target",
          onClick: () => clicks.push("target"),
        });
        return <button {...own}>go</button>;
      }}
    </AsChild>
  );
}

export const renderComposed = (): string =>
  renderToString(() => <ComposedApp />);

export function DomApp() {
  return (
    <DomSlot class="source" title="source">
      <button class="target">go</button>
    </DomSlot>
  );
}

export const renderDom = (): string => renderToString(() => <DomApp />);
