/** Experiment 8: a template composing with the directive, for the server and the client. */
import { html } from "lit";

import { compose } from "../../prototypes/compose-directive.js";

export const clicks: string[] = [];

export const serverTemplate = () =>
  html`<a
    href="/p"
    class="own"
    @click=${() => clicks.push("target")}
    ${compose({
      class: "src",
      attrs: { title: "src" },
      on: { click: () => clicks.push("source") },
    })}
    >P</a
  >`;
