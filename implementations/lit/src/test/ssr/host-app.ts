/** Server rendering: a controller host with a slotted child, for the server and the client. */
import { html } from "lit";

import "../hosts.js";

export const serverTemplate = () =>
  html`<lit-controller-host .layer=${{ class: "src", attrs: { title: "src" } }}
    ><a href="/p" class="own">P</a></lit-controller-host
  >`;
