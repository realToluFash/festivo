/** A hyphenated word ("e-mail") kept on one line, so a footer's label never breaks a word at its hyphen (sc-159620). */
export function WholeWords({ text }: { text: string }) {
  return text.split(/(\S+-\S+)/u).map((part, at) =>
    at % 2 === 1 ? (
      <span key={at} className="mg-whole">
        {part}
      </span>
    ) : (
      part
    ),
  );
}
