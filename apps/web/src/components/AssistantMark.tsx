/** The assistant's sparkle: the mark of its button, its panel and its Data and control row (sc-3982, sc-3991). */
export function AssistantMark({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 3.5 13.9 9.1 19.5 11 13.9 12.9 12 18.5 10.1 12.9 4.5 11 10.1 9.1Z" />
      <path d="M19 3v3.5M17.25 4.75h3.5" strokeLinecap="round" />
    </svg>
  );
}
