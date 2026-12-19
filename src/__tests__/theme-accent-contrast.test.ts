import { describe, expect, it } from "vitest";
import { THEME_CATALOG } from "../theme-catalog";

// The project has no Node type definitions; give fs the one call used here.
const { readFileSync } = (await import("node:fs" as string)) as {
  readFileSync: (path: string, encoding: "utf8") => string;
};

const themesCss = readFileSync("src/themes.css", "utf8");
const textCss = ["src/styles.css", "src/workbench.css", "src/settings-screen/settings-screen.css", "src/git/git.css", "src/writing-goals/goals.css"]
  .map((path) => [path, readFileSync(path, "utf8")] as const);

type Rgb = [number, number, number];

function themeVars(id: string): Record<string, string> {
  const start = themesCss.indexOf(`:root[data-theme="${id}"]`);
  expect(start, `themes.css has a block for ${id}`).toBeGreaterThanOrEqual(0);
  const body = themesCss.slice(themesCss.indexOf("{", start) + 1, themesCss.indexOf("}", start));
  return Object.fromEntries(Array.from(body.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g), (m) => [m[1], m[2]]));
}

function rgb(hex: string): Rgb {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
}

function luminance([r, g, b]: Rgb): number {
  const channel = (v: number): number => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** `over` with `share` of `top` laid on it, like color-mix(in srgb, top share, over). */
function tint(top: Rgb, over: Rgb, share: number): Rgb {
  return top.map((v, i) => v * share + over[i] * (1 - share)) as Rgb;
}

describe("accent text contrast", () => {
  it.each(THEME_CATALOG.map((theme) => theme.id))("%s: accent-coloured text reaches 4.5:1 where active items sit", (id) => {
    const vars = themeVars(id);
    const accent = rgb(vars.accent);
    const text = rgb(vars["accent-text"] ?? vars.accent);
    const surfaces = [vars.bg, vars["bg-elev"] ?? vars.bg].map(rgb).flatMap((bg) => [bg, tint(accent, bg, 0.14)]);
    const worst = Math.min(...surfaces.map((surface) => contrast(text, surface)));
    expect(worst, `${id} accent text ${vars["accent-text"] ?? vars.accent}`).toBeGreaterThanOrEqual(4.5);
  });

  it("measures a known pair correctly, and fails the faint accents the check exists for", () => {
    expect(contrast([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 5);
    // Ayu Light's own accent on its background, and the old grey Dark accent: both too faint for text.
    expect(contrast(rgb("#ff9940"), rgb("#fafafa"))).toBeLessThan(4.5);
    expect(contrast(rgb("#6a6a7a"), rgb("#1b1b1f"))).toBeLessThan(4.5);
  });

  it("draws text with --accent-text, keeping --accent for borders, rings and fills", () => {
    for (const [path, css] of textCss) {
      expect(css.match(/(^|[^-\w])color:\s*var\(--accent\)/m), `${path} uses color: var(--accent)`).toBeNull();
    }
    expect(themesCss).toMatch(/:root\s*\{\s*--accent-text:\s*var\(--accent\);/);
  });
});
