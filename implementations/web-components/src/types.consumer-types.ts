/**
 * Type-level consumer checks for the public `universal-slots/web` surface.
 * Checked by `tsc --noEmit`; excluded from the build.
 */
import { composeElement, composeSlottedChild } from "./index.js";
import type {
  CompositionHandle,
  DomCompositionLayer,
  SlottedComposition,
} from "./index.js";

type Equal<Left, Right> =
  (<Value>() => Value extends Left ? 1 : 2) extends <
    Value,
  >() => Value extends Right ? 1 : 2
    ? true
    : false;
type Expect<Value extends true> = Value;

declare const element: HTMLElement;

// Known event types receive their specific event; custom types receive Event.
const typed: DomCompositionLayer = {
  on: {
    click: (event) => {
      type Click = Expect<Equal<typeof event, HTMLElementEventMap["click"]>>;
      void (0 as unknown as Click);
    },
    keydown: { handler: (event) => void event.key, capture: true },
    "praxis-press": (event) => {
      type Custom = Expect<Equal<typeof event, Event>>;
      void (0 as unknown as Custom);
    },
  },
};

const wrongEvent: DomCompositionLayer = {
  on: {
    // @ts-expect-error A click listener cannot require a KeyboardEvent.
    click: (event: KeyboardEvent) => void event.key,
  },
};

const wrongAttribute: DomCompositionLayer = {
  // @ts-expect-error Attribute contributions are primitives; objects go in props.
  attrs: { "data-config": { a: 1 } },
};

const wrongStyle: DomCompositionLayer = {
  // @ts-expect-error Inline style values are strings.
  style: { padding: 4 },
};

const wrongPolicy = composeElement(element, typed, {
  // @ts-expect-error Only the built-in event policies exist.
  eventPolicy: "source-first",
});

const handle: CompositionHandle = composeElement(element, {
  attrs: { "aria-pressed": false, hidden: true, tabindex: 0 },
  props: { config: { nested: true } },
  class: "btn",
  style: { marginTop: "4px", "--gap": "2px" },
  owner: element,
  order: 1,
});
type HandleTarget = Expect<Equal<typeof handle.target, Element>>;

const slotted: SlottedComposition = composeSlottedChild(element, typed, {
  onInvalidTarget: (error) => void error.message,
});
type SlottedTarget = Expect<Equal<typeof slotted.target, Element | undefined>>;

void wrongEvent;
void wrongAttribute;
void wrongStyle;
void wrongPolicy;
type _Assertions = [HandleTarget, SlottedTarget];
