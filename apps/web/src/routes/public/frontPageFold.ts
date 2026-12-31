interface FoldParts {
  leadBottom: number;
  supports: number;
  ask: number;
  gap: number;
  window: number;
}

export function supportsFitAboveAsk(parts: FoldParts): boolean {
  return parts.leadBottom + parts.gap + parts.supports + parts.gap + parts.ask <= parts.window;
}
