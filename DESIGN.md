# Briefly interface direction

## References explored

Reviewed these live websites on December 13, 2026:

- [Lusion](https://lusion.co/): an interactive visual as the centerpiece, expressive scale, and tactile depth. Applied as an original paper-stack preview with a page/brief switch and restrained hover motion.
- [Linear](https://linear.app/): disciplined hierarchy, fine separators, and product-focused controls. Applied to the URL workspace, compact reading toolbar, and structured summary view.
- [Cosmos](https://www.cosmos.so/): confident typography, generous whitespace, and visual discovery. Applied to the mixed sans/serif headline and illustrated article shortcuts.
- [Awwwards](https://www.awwwards.com/sites/phantom): explored its interaction-design examples as a broader reference for distinctive, intentional motion.

These are design references, not reused templates or assets. All interface layouts and SVG illustrations were authored for Briefly.

## Direction

An editorial tool for curious readers: a cool white canvas, dark ink, cobalt interaction color, and lime accents. Oversized DM Sans typography contrasts with italic Instrument Serif. The preview physically brings a concise brief in front of a busy source page, expressing what the product does.

The actual summarizer stays one click away. Article illustrations are working shortcuts, summary information uses real response data, and the preview is clearly separate from generated results.

## Interaction and accessibility

- Keyboard-operable page/brief preview with explicit pressed states.
- Native modal dialog with focus containment and Escape support.
- `/` focuses the URL field; Escape exits focus mode.
- Decorative motion has a pause control and respects `prefers-reduced-motion`.
- Motion controls store only a preference, never page content.
- Plain-text rendering of all source and model content.
- A failed or canceled request preserves the previous successful brief.
- Copy and `.txt` export include the original URL and long-page truncation notice.
- Mobile layouts use a single column, larger input text, and compact horizontal discovery cards.

## Themes and reading highlight

Light and charcoal dark surfaces share the same visual hierarchy. The theme is applied before styles load to avoid a flash on reload. The header control is keyboard accessible, exposes its state, and stores an explicit preference locally.

The user-supplied lime swatch was sampled as `#DCFA8A`. Hover highlighting paints a DOM Range from the start of the current sentence through the hovered word, including attached punctuation, with dark ink in both themes. `Intl.Segmenter` handles word/sentence boundaries. The CSS Custom Highlight API preserves document structure, inline emphasis, line wrapping, copy, and screen-reader content. The effect clears for selection, scrolling, pointer exit, and content changes, and does not intercept clicks.

## Assets

DM Sans and Instrument Serif are self-hosted from their Fontsource packages. Their SIL Open Font License files are supplied in `public/fonts/`. Illustrations are inline SVG with no third-party asset requests. CSS handles motion; no animation framework or rendering engine is required.
