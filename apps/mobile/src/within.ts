export function within<T>(work: Promise<T>, ms: number, otherwise: T): Promise<T> {
  return Promise.race([
    work,
    new Promise<T>((done) => {
      setTimeout(() => done(otherwise), ms);
    }),
  ]);
}
