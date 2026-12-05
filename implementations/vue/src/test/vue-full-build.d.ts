// Vue's full build (runtime plus template compiler) ships without its own
// declaration; its `compile` has the same signature as the runtime's stub.
declare module "vue/dist/vue.esm-bundler.js" {
  export { compile } from "vue";
}
