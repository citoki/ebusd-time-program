# eBUSd Time Program Card

[![Validate](https://github.com/citoki/ebusd-time-program/actions/workflows/validate.yaml/badge.svg)](https://github.com/citoki/ebusd-time-program/actions/workflows/validate.yaml)
[![Documentation](https://github.com/citoki/ebusd-time-program/actions/workflows/docs.yaml/badge.svg)](https://citoki.github.io/ebusd-time-program/)
[![HACS Default](https://img.shields.io/badge/HACS-Default-41BDF5.svg)](https://hacs.xyz)
[![Release](https://img.shields.io/github/v/release/citoki/ebusd-time-program)](https://github.com/citoki/ebusd-time-program/releases)
[![Downloads](https://img.shields.io/github/downloads/citoki/ebusd-time-program/total)](https://github.com/citoki/ebusd-time-program/releases)
[![License](https://img.shields.io/github/license/citoki/ebusd-time-program)](LICENSE)

A Home Assistant dashboard card to view and edit the weekly time programs of a Vaillant controller
(sensoCOMFORT VRC 720, ebusd circuit `ctlv2`) locally over [ebusd](https://github.com/john30/ebusd) and MQTT.

[Read the full documentation](https://citoki.github.io/ebusd-time-program/).

![The card in the wide layout](docs/assets/edit-wide.webp)

## Features

- **Heating zones 1–3, hot water and circulation**, each on its own tab
- **Edit several days at once**: quick selection for Mo–Fr, Sa–Su or all days
- **Up to 12 slots per day** for heating zones, 3 for hot water and circulation, in 10-minute steps, with a
  temperature per slot
- **Checks before writing**: overlaps, end before start, temperatures out of range
- **Verified writes**: every day is read back from the controller; retry, continue or restore if one doesn't match
- **Read-only preview mode** for a compact week overview, with a marker for the current time
- **14 languages**, following the Home Assistant user's language (machine-translated, corrections welcome)
- **Two looks**: the card's own dark design, or your Home Assistant theme

| Editing on a phone | Preview mode |
|:---:|:---:|
| <img src="docs/assets/edit-narrow.webp" width="300" alt="Narrow layout"> | <img src="docs/assets/preview-narrow.webp" width="300" alt="Preview mode"> <img src="docs/assets/preview-narrow-saunier.webp" width="300" alt="Preview mode small"> |

## Requirements

The card needs a working ebusd setup first. Hardware and configuration all come from john30's projects:

- an **eBUS adapter**, e.g. the [eBUS adapter C6](https://adapter.ebusd.eu/v5-c6/) (firmware:
  [john30/ebusd-esp32](https://github.com/john30/ebusd-esp32)), connected to the eBUS of your heating system
- **[ebusd](https://github.com/john30/ebusd)** running and connected to the adapter, see the
  [ebusd wiki](https://github.com/john30/ebusd/wiki) for installation (also available as Home Assistant add-on)
- the **message definitions** from [john30/ebusd-configuration](https://github.com/john30/ebusd-configuration)
  as a **local copy with additions**: upstream reads only the first time slot of each day and hot water without
  temperature. The card needs all slots of each day, see
  [ebusd configuration](https://citoki.github.io/ebusd-time-program/ebusd-config/)
- **MQTT** in ebusd with Home Assistant discovery (`mqtt-hassio.cfg`), see the
  [MQTT integration wiki](https://github.com/john30/ebusd/wiki/MQTT-integration)
- Home Assistant with the [MQTT integration](https://www.home-assistant.io/integrations/mqtt/) configured

Once the time program sensors (e.g. `sensor.ebusd_ctlv2_z1timer_monday0_htm`) show up in Home Assistant, the card
works without further setup. Details: [ebusd & entities](https://citoki.github.io/ebusd-time-program/ebusd/).

### Tested with

- Vaillant **aroTHERM plus 55/6** heat pump
- Vaillant **VR 71** wiring centre
- Vaillant **sensoCOMFORT VRC 720** controller (ebusd circuit `ctlv2`)

Programs used on this system: zone 1, hot water and circulation. Zones 2 and 3 use the same messages but haven't been tried on a real
system yet. Running it on other hardware? Please
[open an issue](https://github.com/citoki/ebusd-time-program/issues) and tell us whether it works.

## Installation (Marketplace / HACS)

[![Open eBUSd Time Program Card in HACS](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=citoki&repository=ebusd-time-program&category=plugin)

The card is in the default catalog, no repository needs to be added.

1. Open the **Marketplace** (Home Assistant 2026.11+, **Settings → Marketplace**) or **HACS** (before 2026.11) and
   search for **eBUSd Time Program Card**, or use the button above to open it directly
2. **Download** the card and reload the browser

## Installation (manual)

1. Download `ebusd-time-program-card.js` from the [releases page](https://github.com/citoki/ebusd-time-program/releases)
   and copy it to `/config/www/`
2. **Settings → Dashboards → ⋮ → Resources → Add resource**: `/local/ebusd-time-program-card.js`,
   type **JavaScript module**
3. Reload the browser

## Usage

Edit a dashboard, **Add card** and search for **ebusd**, or in YAML:

```yaml
type: custom:ebusd-time-program-card
```

That is enough for a standard ebusd setup with zone 1, hot water and circulation. All options can be set in the
visual editor of the card (**Edit card**); it only shows the options that apply to the chosen mode and data source.

### Options

| Option | Default | Description |
|---|---|---|
| `title` | "Weekly schedule" | Card title, translated when not set |
| `programs` | `[z1, hwc, cc]` | Programs to show, in this order, see below |
| `mode` | `edit` | `edit`, or `preview` for a read-only week chart |
| `stacked` | `false` | Preview mode: all programs below each other instead of tabs |
| `temp_labels` | `auto` | Temperatures inside the bars of the week chart (edit and preview mode), `auto` / `always` / `never` |
| `preview_days` | `week` | Preview mode: `week`, `today` or `today_tomorrow` |
| `preview_label` | `true` | Preview mode: the day's slots written out below the chart |
| `default_days` | `weekdays` | Days selected on open: `weekdays`, `weekend`, `all`, `today` |
| `show_preview` | `true` | Week preview below the editor |
| `layout` | `auto` | Two columns from 720 px card width; `wide` / `narrow` force one |
| `theme` | `vaillant` | `vaillant`: the card's dark design; `saunier-duval`: light design in Saunier Duval red; `saunier-duval-dark`: dark design in Saunier Duval red; `default`: your Home Assistant theme |
| `accent` | | CSS colour for the accent, e.g. `"#e07a1f"` |
| `language` | HA user's | e.g. `de`, `en-GB` |
| `mqtt_prefix` | `ebusd` | ebusd's MQTT topic prefix |
| `circuit` | `ctlv2` | ebusd circuit of the controller |

More options (entity and topic templates, verify timeout, set-back temperature) are on the
[options page](https://citoki.github.io/ebusd-time-program/options/).

### Programs

| Id | Program | Temperature per slot |
|---|---|---|
| `z1`, `z2`, `z3` | Heating zones 1–3 | 5–30 °C |
| `hwc` | Hot water | 35–70 °C |
| `cc` | Circulation | – |
| `cool1`, `cool2`, `cool3` | Cooling zones 1–3 (only with `source: arotherm_genia_ebusd`) | 15–30 °C |
| `silent` | Silent mode (only with `source: arotherm_genia_ebusd`) | – |

The controller only stores a cooling program while cooling of its circuit is switched on
(switch "Circuit 1 Cooling Enabled", or 2 / 3 for the other zones, in the aroTHERM & GeniaAir integration). From integration
version 1.5.1 on the card knows whether it is: while it is off, the cooling tab shows a warning
and saving is blocked ("Check again" reads it after switching it on). With older versions the card
shows a hint when a cooling write fails.

An entry can also be an object with its own name:

```yaml
programs:
  - id: z1
    name: Ground floor
  - id: z2
    name: First floor
  - hwc
```

### Examples

A compact read-only overview of all programs:

```yaml
type: custom:ebusd-time-program-card
mode: preview
stacked: true
```

Home Assistant theme, German, today selected:

```yaml
type: custom:ebusd-time-program-card
theme: default
language: de
default_days: today
```

More in the [examples](https://citoki.github.io/ebusd-time-program/examples/).

## Translations

The card follows the Home Assistant user's language: English, English (UK), German, French, Spanish, Italian,
Dutch, Polish, Hungarian, Romanian, Ukrainian, Swedish, Danish and Greek. Set `language` to fix one per card.

The translations were made with machine translation and haven't been reviewed by native speakers yet. If a text
sounds wrong in your language, please open an issue or a pull request, see
[translations](https://citoki.github.io/ebusd-time-program/translations/).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) and the
[development guide](https://citoki.github.io/ebusd-time-program/development/). Corrections to the
[translations](https://citoki.github.io/ebusd-time-program/translations/) are very welcome.

## Support

If the card is useful to you, you can support its development through
[GitHub Sponsors](https://github.com/sponsors/citoki).

## License

[MIT](LICENSE)
