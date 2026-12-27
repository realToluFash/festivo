export function StatusMark({ lost }: { lost: boolean }) {
  return (
    <svg
      className="enq-mark"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      aria-hidden="true"
    >
      {lost ? (
        <>
          <rect x="2.5" y="2.5" width="11" height="11" rx="1.5" />
          <path d="M3 13 13 3" strokeLinecap="round" />
        </>
      ) : (
        <circle cx="8" cy="8" r="5.6" />
      )}
    </svg>
  );
}
