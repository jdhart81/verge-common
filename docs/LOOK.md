# The look

The website and both phone apps share one drawing and one set of colors, so a member knows where they are on any of them. The valley shows what the project is about: two woods, with young trees growing in the gap between them.

| Rule | What it means | Kept by |
| --- | --- | --- |
| LK1 | One drawing. All three read `content/landscape.json` | `lib/landscape.mjs`, `ios/VergeCommon/Look.swift`, `ui/Look.kt` on Android |
| LK2 | Warm paper behind, moss for the one card that matters most, and letters that can be read on both (4.5 to 1 or better) | `tests/look.test.mjs` |
| LK3 | The trees grow once each time an app or page opens. They stand still for anyone who asked their device for less motion | `Look.swift`, `Look.kt`, `components/look.css` |
| LK4 | A neighbor's letters have the same color on every device. The color comes from the name alone and says nothing about the person | The same sum in all three, tested in each |
| LK5 | It is an illustration. It is never a member's own land, and it does not count, map or promise anything | The drawing takes no data |

The season follows the calendar where the person is, as in `content/season-activities.json`. The phone apps show the valley at night when the phone is dark.

Pictures, letters and date tiles are hidden from screen readers, because the name or the date is always written beside them. A button with a picture keeps its words. With large text, the map's buttons go one above the other.

To change the drawing, edit `content/landscape.json`: `trees` are x, foot, height, kind (0 conifer, 1 broadleaf) and the order in which each one grows (0 already stands).
