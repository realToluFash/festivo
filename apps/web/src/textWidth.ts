let pen: CanvasRenderingContext2D | null | undefined;

/** Measured in its font in a browser; where there is no canvas, the caller's estimate. */
export function textWidth(text: string, font: string, estimate: (text: string) => number): number {
  if (pen === undefined)
    pen = navigator.userAgent.includes('jsdom')
      ? null
      : document.createElement('canvas').getContext('2d');
  if (pen == null) return estimate(text);
  pen.font = font;
  return pen.measureText(text).width;
}
