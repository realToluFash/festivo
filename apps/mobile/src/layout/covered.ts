export interface StackRoutes {
  index: number;
  routes: readonly { key: string; name: string }[];
}

/** The root stack's screens that show the page under them on a phone. */
export const SEE_THROUGH: readonly string[] = ['due/[reminderId]'];

/** Whether a screen that fills the window is on top of this one. */
export function covered({ index, routes }: StackRoutes, key: string): boolean {
  const own = routes.findIndex((route) => route.key === key);

  return (
    own !== -1 && routes.slice(own + 1, index + 1).some(({ name }) => !SEE_THROUGH.includes(name))
  );
}
