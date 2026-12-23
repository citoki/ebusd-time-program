# eBUSd Time Program Card

[![Validate](https://github.com/citoki/ebusd-time-program/actions/workflows/validate.yaml/badge.svg)](https://github.com/citoki/ebusd-time-program/actions/workflows/validate.yaml)
[![Documentation](https://github.com/citoki/ebusd-time-program/actions/workflows/docs.yaml/badge.svg)](https://citoki.github.io/ebusd-time-program/)
[![HACS Default](https://img.shields.io/badge/HACS-Default-41BDF5.svg)](https://hacs.xyz)
[![Release](https://img.shields.io/github/v/release/citoki/ebusd-time-program)](https://github.com/citoki/ebusd-time-program/releases)
[![Downloads](https://img.shields.io/github/downloads/citoki/ebusd-time-program/total)](https://github.com/citoki/ebusd-time-program/releases)
[![License](https://img.shields.io/github/license/citoki/ebusd-time-program)](https://github.com/citoki/ebusd-time-program/blob/main/LICENSE)

A Home Assistant dashboard card to view and edit the weekly time programs of a Vaillant controller
(sensoCOMFORT VRC 720, ebusd circuit `ctlv2`) locally over [ebusd](https://github.com/john30/ebusd), without any
cloud.

[Read the full documentation](https://citoki.github.io/ebusd-time-program/).

![The card in the wide layout](https://raw.githubusercontent.com/citoki/ebusd-time-program/main/docs/assets/edit-wide.webp)

## Features

- **Heating zones 1–3, hot water and circulation**, each on its own tab; **cooling and silent mode** with the
  aroTHERM & GeniaAir source
- **Edit several days at once**: quick selection for Mo–Fr, Sa–Su or all days
- **Up to 12 slots per day** for heating zones, cooling and silent mode, 3 for hot water and circulation, in
  10-minute steps, with a temperature per slot
- **Checks before writing**: overlaps, end before start, temperatures out of range
- **Verified writes**: every day is read back from the controller; retry, continue or restore if one doesn't match
- **Read-only preview mode** for a compact week overview, with a marker for the current time
- **Visual editor**: every option can be set in the card editor, no YAML needed
- **Four looks**: the card's own dark design, a light or dark Saunier Duval design, or your Home Assistant theme
- **14 languages**, following the Home Assistant user's language (machine-translated, corrections welcome)

## Screenshots

### Visual editor

Add the card, and set it up in the editor: programs, mode, layout, look and data source. The preview next to it
updates right away.

<img src="https://raw.githubusercontent.com/citoki/ebusd-time-program/main/docs/assets/visual-editor.webp" width="720" alt="The visual editor of the card">

### On a phone and in preview mode

| Editing on a phone | Preview mode | Preview, stacked |
|:---:|:---:|:---:|
| <img src="https://raw.githubusercontent.com/citoki/ebusd-time-program/main/docs/assets/edit-narrow.webp" width="260" alt="Editing in the narrow layout"> | <img src="https://raw.githubusercontent.com/citoki/ebusd-time-program/main/docs/assets/preview-narrow.webp" width="260" alt="Preview mode"><br><br><img src="https://raw.githubusercontent.com/citoki/ebusd-time-program/main/docs/assets/preview-today.webp" width="260" alt="Preview of today and tomorrow"> | <img src="https://raw.githubusercontent.com/citoki/ebusd-time-program/main/docs/assets/preview-stacked.webp" width="260" alt="Preview mode with all programs stacked"> |

### Themes

Dark modes are available too: Saunier Duval also comes as a dark design, and with the Home Assistant theme the card
follows your theme, light or dark. The Vaillant design is dark.

| Vaillant (default) | Saunier Duval | Home Assistant theme |
|:---:|:---:|:---:|
| <img src="https://raw.githubusercontent.com/citoki/ebusd-time-program/main/docs/assets/edit-wide.webp" width="300" alt="Vaillant theme"> | <img src="https://raw.githubusercontent.com/citoki/ebusd-time-program/main/docs/assets/theme-saunier-duval.webp" width="300" alt="Saunier Duval theme"> | <img src="https://raw.githubusercontent.com/citoki/ebusd-time-program/main/docs/assets/theme-default.webp" width="300" alt="Home Assistant theme"> |

## Requirements

The card talks to the controller through [ebusd](https://github.com/john30/ebusd), so you need an
**eBUS adapter**, e.g. the [eBUS adapter C6](https://adapter.ebusd.eu/v5-c6/), connected to the eBUS of your heating
system, and **ebusd** running (also available as Home Assistant add-on). On top of that, choose one of three
**data sources**, in the visual editor under **Data source**:

<img src="https://raw.githubusercontent.com/citoki/ebusd-time-program/main/docs/assets/visual-editor-source.webp" width="420" alt="Data source in the visual editor">

| Source | What you need | Programs | Details |
|---|---|---|---|
| **ebusd via MQTT** (default) | ebusd with MQTT and Home Assistant discovery, the [MQTT integration](https://www.home-assistant.io/integrations/mqtt/), and a local copy of the ebusd message definitions with all time slots per day | zones, hot water, circulation | [ebusd configuration](https://citoki.github.io/ebusd-time-program/ebusd-config/), [ebusd & entities](https://citoki.github.io/ebusd-time-program/ebusd/) |
| **Vaillant eBUS** (`vaillant_ebus`) | the [Vaillant eBUS](https://github.com/MarkBovee/vaillant-ebus) integration, which talks to ebusd over TCP without MQTT | zones, hot water, circulation | [options: source](https://citoki.github.io/ebusd-time-program/options/#source) |
| **aroTHERM & GeniaAir** (`arotherm_genia_ebusd`) | the [aroTHERM & GeniaAir (eBUS)](https://github.com/R91g/arotherm-genia-ebusd) integration, which brings its own ebusd definitions | zones, hot water, circulation, **cooling, silent mode** | [aroTHERM & GeniaAir source](https://citoki.github.io/ebusd-time-program/arotherm-genia/) |

### Tested with

- Vaillant **aroTHERM plus 55/6** heat pump
- Vaillant **VR 71** wiring centre
- Vaillant **sensoCOMFORT VRC 720** controller (ebusd circuit `ctlv2`)

Programs used on this system: zone 1, hot water and circulation. Zones 2 and 3 use the same messages but haven't
been tried on a real system yet.

Verified by the community:

- Saunier Duval controller **`BASS3`** with the aroTHERM & GeniaAir source: reading and writing zone 1, hot water
  and circulation, including the read-back check; the written schedule also shows up in the Saunier Duval MiGo Link
  app ([#6](https://github.com/citoki/ebusd-time-program/pull/6)). The slot limits, 12 per day for heating and 3 for
  hot water and circulation, were confirmed on the same controller
  ([#21](https://github.com/citoki/ebusd-time-program/pull/21)).

Running it on other hardware? Please
[open an issue](https://github.com/citoki/ebusd-time-program/issues) and tell us whether it works.

## Installation

[![Open eBUSd Time Program Card in HACS](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=citoki&repository=ebusd-time-program&category=plugin)

The card is in the default catalog, no repository needs to be added.

1. Open the **Marketplace** (Home Assistant 2026.11+, **Settings → Marketplace**) or **HACS** (before 2026.11) and
   search for **eBUSd Time Program Card**, or use the button above to open it directly
2. **Download** the card and reload the browser

Manual installation without the Marketplace is described in the
[documentation](https://citoki.github.io/ebusd-time-program/#installation).

## Add the card

Edit a dashboard, **Add card** and search for **ebusd**. Everything else is set in the visual editor. For YAML, all
options are on the [options page](https://citoki.github.io/ebusd-time-program/options/), with
[examples](https://citoki.github.io/ebusd-time-program/examples/).

## Translations

The card follows the Home Assistant user's language: English, English (UK), German, French, Spanish, Italian,
Dutch, Polish, Hungarian, Romanian, Ukrainian, Swedish, Danish and Greek.

The translations were made with machine translation and haven't been reviewed by native speakers yet. If a text
sounds wrong in your language, please open an issue or a pull request, see
[translations](https://citoki.github.io/ebusd-time-program/translations/).

## Contributing

See [CONTRIBUTING.md](https://github.com/citoki/ebusd-time-program/blob/main/CONTRIBUTING.md) and the
[development guide](https://citoki.github.io/ebusd-time-program/development/).

## Support

If the card is useful to you, you can support its development through
[GitHub Sponsors](https://github.com/sponsors/citoki).

## License

[MIT](https://github.com/citoki/ebusd-time-program/blob/main/LICENSE)
