![MultiCraft-Info](./multicraft-info.svg)

<p align="center">
  A website with informations about the MultiCraft game.
</p>

<p align="center">
<a href="https://multicraft-info.netlify.app/">Website</a>
</p>
 
Developed with HTML/CSS/JS

## Features
<p>
* Displays the list of physical servers <br>
* Displays the list of game servers <br>
* Displays the list of updates <br>
* Allows users to put reviews for servers <br>
* Chat with others user <br>
And other great features coming soon! <br>
</p>

## Themes

The gear button in the header opens the appearance settings:

```text
material.css   Material Design 3 layer, loaded after style.css
js/theme.js    the settings: menus, accent colour, Material palette generation
```

Three settings, all stored per device in `localStorage`:

| key           | values                                | meaning                       |
| ------------- | ------------------------------------- | ----------------------------- |
| `mc_theme`    | `normal`, `material`                  | overall look of the site      |
| `mc_scheme`   | `auto`, `light`, `dark`, `amoled`    | Material background           |
| `mc_accent`   | `green`, `teal`, `blue`, `violet`, …  | seed colour of the palette    |

`normal` is the default look and is left completely untouched: every rule in `material.css`
is prefixed with `html.theme-material`. The choice is applied by putting that class and a
`data-scheme` attribute on `<html>`; a small inline script in `<head>` does it before the
first render, so there is no flash of the wrong theme.

**The colours are computed, not hard-coded.** The accent colour is turned into a real
Material 3 tonal palette by [`@material/material-color-utilities`][mcu] — the official
library Material Web itself uses — and the result is written to `<html>` as
`--md-sys-color-*` custom properties, which is the contract documented for theming Material
Web components. `material.css` maps those tokens onto the site's own CSS variables, so a new
accent recolours the whole site at once. The generated palette is cached in
`mc_theme_tokens` and reapplied inline at page load; if the CDN cannot be reached
(offline, blocked), `material.css` falls back to static Material palettes, one per
background, and everything still works.

`amoled` is the same dark palette with true-black surfaces (`#000`), for OLED screens.

Four extra accents are unlocked by the advent calendar: `noel` (deep Christmas red, `#b3122b`,
deliberately darker than the built-in `red`), `gold`, `ice` and `ginger`. Besides seeding the
Material palette they are marked on `<html>` with `data-accent`, and `style.css` then turns
every clickable control into forest green with thick, opaque diagonal brown stripes: buttons,
the home cards, the filter dropdowns, nav items. Nothing else changes — the page background
and the content cards keep their normal look. Two exceptions stay meaningful: the accent
swatches of the settings menu keep the colour they represent, and the destructive
`btn-danger` stays red (striped like the others). A seasonal accent therefore never looks
like one of the eight defaults.

Material Web components are loaded from `https://esm.run` through an import map, and used
where they replace hand-written markup one-for-one: `md-switch` for the profile setting and
`md-circular-progress` for every loading indicator. They are optional: if the CDN fails,
`md-circular-progress:not(:defined)` falls back to a plain CSS spinner and the rest of the
site behaves identically.

From the console: `Theme.set('material')`, `Theme.setScheme('amoled')`,
`Theme.setAccent('violet')`, `Theme.get()`.

[mcu]: https://github.com/material-foundation/material-color-utilities

## Background music

The site plays one track in a loop: *Pixel Christmas March*. It is cut into five
short files so the first notes arrive quickly and the rest download while the
first part plays. A second hidden player preloads the next file, so the
changes are seamless.

```text
music/pixel-christmas-march-1.m4a … -5.m4a   the five parts
music/manifest.json                          written by the script below
scripts/download-music.sh                    yt-dlp download + 5-way split
js/music.js                                  the player
```

The **Musique du site** switch in the settings menu pauses it. The choice is
stored in `localStorage` (`mc_music = on | off`) and follows the account through
`js/user-prefs.js`. Browsers block sound before the first interaction, so the
player also starts on the first click or key press.

YouTube refuses datacenter IPs, so run the download on your own computer
(yt-dlp and ffmpeg are needed):

```bash
./scripts/download-music.sh "https://youtu.be/XH3ueF02l2A"
```

The script keeps the best audio stream, cuts it into five equal parts without
re-encoding, and writes `music/manifest.json`. Without that manifest the player
stays silent and downloads nothing.

## Internationalisation (i18n)

The site is translated with plain JSON files — no framework, no dependency. Two places only:

```text
locales/*.json   one file per language (en.json is the reference file)
i18n.js          the engine: loads a file, applies it to the DOM, renders the switcher
```

```text
locales/fr.json   Français          locales/zh.json   中文
locales/en.json   English (ref.)    locales/ja.json   日本語
locales/es.json   Español           locales/ko.json   한국어
locales/de.json   Deutsch           locales/hi.json   हिन्दी
locales/pt.json   Português         locales/bn.json   বাংলা
locales/nl.json   Nederlands        locales/ar.json   العربية
locales/ru.json   Русский           locales/id.json   Bahasa Indonesia
locales/uk.json   Українська        locales/tr.json   Türkçe
locales/br.json   Brezhoneg         locales/nrm.json  Cauchois
```

Every language shows a flag image in the switcher, loaded from `/flags/<code>.svg` (see
`FLAGS_PATH` in i18n.js): the emoji kept in `LANGUAGES` is now only a fallback when an image
is missing, which also covers Breton and Norman since those flags have no Unicode emoji. All
flags come from Wikimedia Commons and are in the public domain — sources, licences and local
changes are listed in `flags/README.md`. A file named differently can be pointed at with
`flagImg: '/flags/other.svg'`. Language codes may be two or three letters (`br`, `nrm`).

The update posts are written in French (`post.md`) and English (`post-en.md`), and the other
languages use the `post.<lang>.md` files generated by `scripts/translate-updates.mjs`. Breton
and Norman have no translation: those two languages show the notice "Les mises à jour ne sont
pas disponibles dans cette langue." and the posts stay in French, as for missing translations.
The notice is displayed by CSS from the `<html lang>` attribute — see `.updates-lang-notice`
in `style.css` — and both languages are listed last in the switcher.

### How a language is chosen

1. **URL prefix** (`/ja/serveurs`, `/pt-BR/…`) — wins over everything, so a shared link keeps
   its language. French is the site default and has no prefix.
2. **Remembered choice** — stored in `localStorage` (`mc_lang`).
3. **Browser language** — detected on the first visit (`pt-BR` → Brazilian Portuguese,
   `es-MX` → Mexican Spanish, `es-AR` → Spanish, `zh-TW` → Chinese…).
4. **French** if nothing matches.

The switcher in the header is a single button showing the current flag; clicking it opens a
dropdown that lists every language with its flag and native name. Both are generated from
the `LANGUAGES` list in i18n.js, so the HTML never needs to change.

### Add a new language (e.g. Italian)

```text
1. Copy locales/en.json to locales/it.json
2. Translate the values (never the keys)
3. Add one line to LANGUAGES in i18n.js:
     { code: 'it', flag: '🇮🇹', name: 'Italiano' }
4. Run `node scripts/check-i18n.js` and test the language switcher in the browser
```

That single line drives the switcher button, the menu entry, the URL prefix, the browser
detection and the `<html lang>` attribute. A regional variant that reuses an existing
translation file just adds `file: '<code>'` (see `es-MX` and `pt-BR` in i18n.js).

script.js re-renders dynamic content on its own when the language changes (it listens to the
`langchange` event).

### Add a new translation in the HTML

Use an attribute, then add the key to **both** `locales/fr.json` and `locales/en.json`:

```html
<span data-i18n="home.example"></span>           <!-- text -->
<h1 data-i18n-html="home.title"></h1>             <!-- text containing HTML -->
<input data-i18n-placeholder="servers.searchPlaceholder">
<button data-i18n-title="ui.example">
<button data-i18n-aria-label="modal.close">
<meta data-i18n-content="meta.description">
```

```json
"home.example": "…"
```

### Translations from JavaScript

`t()` is available everywhere (dynamic content, modals, counters, notifications…):

```js
t('servers.count1');                        // → "serveur"
t('modal.playerOnlineN', { count: 12 });    // → { count } is replaced when given
window.i18n.lang;                           // → 'fr' | 'en' | 'ja' | 'pt-BR' …
window.i18n.loc('Singapour');               // → translates a location name
window.i18n.isLang('ja');                   // → true if 'ja' is a supported language prefix
window.setLang('ja');                       // → switch language (persists the choice)
await window.i18n.ready;                    // → translations of the current language loaded
window.i18n.apply();                        // → re-applies translations to the DOM
```

If a key is missing, the engine logs `[i18n] clé inconnue : « … »` in the console and
keeps the key as-is; the HTML element keeps its existing content.

### Validate translations

```bash
node scripts/check-i18n.js
```

It reports keys present in one language but missing in the other, and keys used in the
HTML/JS but absent from the locale files. Development tool only — the site never needs it.

> Note: `netlify/edge-functions/meta.js` (link previews read by Discord/X before any
> JavaScript runs) keeps its own `LANG_CODES` list and French/English strings. When adding
> a language, add its code there too — otherwise its URL prefix is not recognized and its
> preview falls back to English.

## Credits

The site runs on plain HTML/CSS/JS; here is everything it borrows from elsewhere.

| Resource | Author | Licence | Used for |
| -------- | ------ | ------- | -------- |
| [Material Web](https://github.com/material-components/material-web) (`@material/web`, from esm.run) | Google LLC | Apache-2.0 | `md-switch` and `md-circular-progress`, see *Themes* |
| [Material Color Utilities](https://github.com/material-foundation/material-color-utilities) | Google LLC | Apache-2.0 | Material 3 tonal palettes built from the accent colour (`js/theme.js`) |
| [supabase-js](https://github.com/supabase/supabase-js) (from unpkg) | Supabase Inc. | MIT | Deblock accounts, chat, reviews |
| [Flags from Wikimedia Commons](flags/README.md) | Wikimedia Commons contributors | Public domain / CC0 1.0 | language switcher (`/flags/*.svg`), source and licence of each file in `flags/README.md` |
| MultiCraft Font | MultiCraft Studio OÜ | CC BY-SA 3.0 | site typeface (`MultiCraftFont.woff2`) |

### Christmas cosmetics

The avatar cosmetics of the advent calendar (`COSMETIC_SVG` in `js/advent.js`) are free icon
set artwork, recoloured and repositioned on a 0–100 grid to sit on the profile picture:

| Cosmetic | Icon | Author | Licence |
| -------- | ---- | ------ | ------- |
| Santa hat, elf hat, crown, party hat | `santa-hat`, `jester-hat`, `crown`, `party-hat` from [game-icons.net](https://game-icons.net) | Delapouite (hats), Lorc (crown) | CC BY 3.0 |
| Reindeer antlers | `antlers-pair` from [UIX Icons](https://github.com/mdrakibshekh/uix-icons) | MD Rakib Shekh | MIT |
| Halo | `circle` from [Iconoir](https://iconoir.com) | Luca Burgio | MIT |
| Top hat, scarf | `top-hat`, `scarf` from [Twemoji](https://github.com/jdecked/twemoji) | Twitter/X and contributors | Graphics CC BY 4.0 |
| Golden frame | `laurel-wreath-fill` from [MingCute](https://github.com/mingcute-design/mingcute-icons) | MingCute Design | Apache-2.0 |

Changes made locally: flat colours adapted to the Christmas palette, icons scaled and
positioned to overlay the avatar (the source files keep their own viewBox and strokes).
Their licence notices are repeated at the top of `COSMETIC_SVG`.

The glyphs shown on the calendar tiles (🎅 ❄️ 🎁 …) are Unicode emoji drawn by the reader's
own emoji font — the site never ships them as images. The interface icons are inline SVG;
some reuse the standard geometry of
[Material Icons](https://github.com/google/material-design-icons) (Google, Apache-2.0 —
chat, send, settings, language) and [Feather Icons](https://feathericons.com) (Cole Bemis,
MIT — refresh, upload, download, arrows).

## Licenses
<p>
License for the code : GNU General Public License V3 <br>
License for text and pictures in "updates" directory : CC-BY-NC 4.0 <br>
License of MultiCraft Font : CC-BY-SA 3.0 (Copyright MultiCraft Studio OÜ)
</p>

### (C) Deblock Studios 2026
