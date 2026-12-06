/** Server rendering: a template composing with the directive, for the server and the client. */
import { html } from "lit";

import { compose } from "../../index.js";

export const clicks: string[] = [];

export const serverTemplate = () =>
  html`<a
    href="/p"
    class="own"
    ${compose({
      class: "src",
      attrs: { title: "src" },
      on: { click: () => clicks.push("source") },
    })}
    @click=${() => clicks.push("target")}
    >P</a
  >`;
