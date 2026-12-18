/** Inline SVG placeholder, clearly marked, so a listing can exist before it has photographs. */
export function placeholderPhoto(title: string, hue: number, n = 1): string {
  const safe = title.replace(/[<>&"']/g, "").slice(0, 48);
  const wash = "hsl(" + hue + ", 28%, 90%)";
  const ink = "hsl(" + hue + ", 42%, 22%)";
  const svg = "<svg xmlns='http://www.w3.org/2000/svg' width='800' height='800' viewBox='0 0 800 800'>" +
    "<rect width='800' height='800' fill='" + wash + "'/>" +
    "<rect x='0' y='0' width='28' height='800' fill='" + ink + "'/>" +
    "<circle cx='400' cy='300' r='" + (70 + n * 18) + "' fill='none' stroke='" + ink + "' stroke-width='8'/>" +
    "<text x='400' y='318' text-anchor='middle' font-family='Georgia, serif' font-size='72' fill='" + ink + "'>" + n + "</text>" +
    "<text x='400' y='430' text-anchor='middle' font-family='system-ui,sans-serif' font-size='28' fill='#141413'>" + safe + "</text>" +
    "<text x='400' y='480' text-anchor='middle' font-family='system-ui,sans-serif' font-size='16' letter-spacing='3' fill='#5E5A54'>PHOTO " + n + "</text></svg>";
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
}
