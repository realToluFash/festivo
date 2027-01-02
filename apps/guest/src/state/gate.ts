const BOARD_BUILDS: readonly string[] = ['development', 'qa', 'phone'];

/** The drawn screens open in a development bundle, or a build made to try things: never one a store ships. */
export function boardsOpen(development: boolean, environment: string | undefined): boolean {
  return development || (environment != null && BOARD_BUILDS.includes(environment));
}
