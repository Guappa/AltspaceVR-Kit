# Words in the player's language

- Every word a player reads is a keyed row in the world's language files (one JSON file per language tag, such as
  `page/src/words/en.json` and `sv.json`), never a sentence in code or English output matched afterwards. A row is
  text with `{name}` placeholders, or a plural row with a form for each count the language tells apart (`one`, `few`,
  `many`, `other`), chosen by its `count`.
- `pageWords({ en, sv }, { fallback: "en", appLanguage })` in `altspacevr-kit/ui` picks the player's language: the
  app's first, then the browser's, then the fallback, matching a tag, the same language of another region, or a
  language's name. The app tells a graph the player's language (Get Local User Language in the
  [visual scripting overview](https://github.com/SideQuestVR/BanterSDK/blob/main/Docs/visual-scripting/overview.md)),
  which hands it to the page with Inject BullSchript; it can land after the page starts, so pass it to `useLanguage`
  and redraw when that answers true.
- `say(key, values)` fills a row and formats each number for the language with `Intl`, and `number(value, options)`
  formats the rest (a percentage for odds). `fitted(element, style, measure)` writes a row into a page-board element
  through the kit's text fit, which shrinks it to the readable floor and only then shortens it.
- Any large number reads well through `formatBigNumber` (`altspacevr-kit/math`): `12.5M`,
  `1.23Dc`, `1.23Ce` and on to 10^3000, then `1.23e3003`, at three significant figures so a ticking counter keeps its width. Keep the count as a
  BigInt once it can pass 2^53, since a number loses its low digits there and overflows to Infinity past 1.8e308;
  `formatBigNumber` reads the BigInt directly. Pass the language's scale names as `suffixes` and its decimal separator,
  and hand the text to `say` as a string value.
- Players like big numbers spelled out: `style: "long"` reads `1.23 quadrillion`, with the language's words as
  `names`. On a board, `fitBigNumber(value, style, measure, { names, suffixes, decimalSeparator, row })`
  (`altspacevr-kit/ui`) keeps the long name while the row fits and falls back to short, then scientific; `row` builds
  the sentence from `say`, and a `fittedPageText` writer shows the result.
- Fit boards to the longest language, not the first: German and Finnish run long, and a CJK line measures by its own
  glyphs. A world test fits each board's rows in every language.
- The world's test runs `catalogProblems(catalog, "en")` and expects none: every key in every language, the same
  placeholders in each, and every plural form each language needs. A missing row reads the fallback's in the app and
  warns once.
- A world with many languages fetches only the player's file from its WebRoot rather than bundling them all, which
  keeps the script Quest parses small.

