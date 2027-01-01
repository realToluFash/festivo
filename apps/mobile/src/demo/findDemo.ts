interface Listed {
  title: string;
  what: string;
}

const plain = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').replace(/’/g, "'").toLowerCase();

/** The pages and boards that hold every word typed: a page whose own name holds them all keeps all its boards. */
export function findDemos<B extends Listed>(
  pages: readonly { page: string; boards: readonly B[] }[],
  typed: string,
): readonly { page: string; boards: readonly B[] }[] {
  const words = plain(typed).split(/\s+/u).filter(Boolean);
  if (words.length === 0) return pages;
  const holds = (text: string) => words.every((word) => plain(text).includes(word));

  return pages
    .map(({ page, boards }) => ({
      page,
      boards: holds(page)
        ? boards
        : boards.filter(({ title, what }) => holds(`${page} ${title} ${what}`)),
    }))
    .filter(({ boards }) => boards.length > 0);
}
