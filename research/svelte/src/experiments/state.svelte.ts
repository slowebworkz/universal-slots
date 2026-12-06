/** A deeply reactive object, for tests written outside components. */
export function reactive<T extends object>(initial: T): T {
  const value = $state(initial);
  return value;
}
