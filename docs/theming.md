# Theming &lt;verified-tape&gt;

Every visual value is a CSS custom property on the host element. Nothing is
hardcoded in the SVG-drawing code — that split (colors living in both JS and
CSS, independently, able to drift) is exactly what this component was built
to avoid. Set the ones you want to change; the rest fall back to the
defaults in `tokens.js`.

```css
verified-tape {
  --rt-ink: #1a1a1a;          /* primary text / candle-adjacent ink */
  --rt-paper: #ffffff;         /* panel background */
  --rt-muted: #666666;         /* secondary text, axis labels */
  --rt-rule: #e0e0e0;          /* gridlines */
  --rt-rule-base: #b0b0b0;     /* the 0%-baseline gridline, dashed */
  --rt-up: #2e7d32;            /* green candle fill */
  --rt-up-edge: #1b5e20;       /* green candle stroke */
  --rt-down: #c62828;          /* red candle fill + stroke */
  --rt-down-edge: #c62828;
  --rt-flat: #bdbdbd;          /* flat candle fill */
  --rt-flat-edge: #757575;
  --rt-font-mono: "Courier New", monospace;
  --rt-font-display: Georgia, serif;
  --rt-radius: 4px;
  --rt-band-bg: #1a1a1a;       /* the LIVE/DAY-N status band */
  --rt-band-fg: #ffffff;
}
```

Custom properties inherit through the shadow boundary — you don't need
`::part()` for a plain palette swap. Two ready-made presets:

```css
/* paper (default) is already the fallback — nothing to set */

/* dark */
verified-tape.dark {
  --rt-ink: #E9DFC9; --rt-paper: #181410; --rt-muted: #a49c88;
  --rt-rule: #3a332a; --rt-rule-base: #544a3c; --rt-band-bg: #0e0b09;
}
```

## Fonts

If `--rt-font-mono` / `--rt-font-display` reference a `@font-face` you've
declared on the host page, it works — `font-family` inherits through Shadow
DOM like any other inherited CSS property. Declare the `@font-face` rule in
your own stylesheet; the component doesn't load fonts itself (no CDN, ever).

## Slots — for copy, not for color

Four slots carry your own words in your own voice; nothing here is themed
via CSS:

```html
<verified-tape src="/data/public.json">
  <span slot="empty">Loading the latest honest day…</span>
  <span slot="error">Couldn't load the record — refresh to retry.</span>
  <div slot="footer"><a href="https://x.com/example">share this →</a></div>
  <span slot="limits"><a href="/claims">what this proves, and what it doesn't →</a></span>
</verified-tape>
```

The `limits` slot is worth filling in deliberately — the shipped default is
plain, unlinked text, on purpose (see the comment in `verified-tape.js`
above `_integrityLine`): a relative link to `CLAIMS.md` would resolve
against *your* page's URL, not wherever record-kit's docs actually live.
Point it at wherever you've actually put that explanation.

## Advanced: `::part()`

`rt-live`, `rt-band`, `rt-chart`, `rt-hero`, `rt-integrity` are exposed as
parts for structural overrides (layout, spacing) beyond what custom
properties cover:

```css
verified-tape::part(rt-band) { text-transform: none; }
```
