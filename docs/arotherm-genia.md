# aroTHERM & GeniaAir source

Instead of ebusd's MQTT sensors, the card can read and write the time programs through the
[aroTHERM & GeniaAir (eBUS)](https://github.com/R91g/arotherm-genia-ebusd) integration (`arotherm_genia_ebusd`).
The integration ships its own ebusd message definitions, so the
[local ebusd configuration](ebusd-config.md) of the MQTT source is not needed.

This source is also the only one with the **cooling** and **silent mode** programs.

## Requirements

- the [aroTHERM & GeniaAir (eBUS)](https://github.com/R91g/arotherm-genia-ebusd) integration, installed and set up
  as described in its [installation guide](https://github.com/R91g/arotherm-genia-ebusd/blob/main/docs/installation.md):
  its ebusd CSV files deployed and ebusd started with `--mqttjson`
- for cooling: integration version **1.5.1** or later, so the card knows whether cooling is switched on (see below)

The card uses the integration's `read_time_program` and `write_time_program` actions.

## Set up the card

In the visual editor, open **Data source** and choose **aroTHERM & GeniaAir**. In YAML:

```yaml
type: custom:ebusd-time-program-card
source: arotherm_genia_ebusd
programs: [z1, hwc, cc, cool1, silent]
```

| Option | Description | Default |
|---|---|---|
| `refresh_interval` | Seconds between reads of the programs (from the integration's ebusd cache). `0`: only when the dashboard opens and after a write | `300` |
| `entry_id` | Config entry of the integration, only needed when several are set up | |
| `setback_entity` | Entity with the set-back temperature of zone 1, e.g. the integration's `number` entity. Other zones: per program | |

The hot-water temperature needs `temp_entity` on the `hwc` program, see [programs](options.md#programs).

The MQTT options (`mqtt_prefix`, `circuit`, entity and topic templates) are not used with this source. All options:
[options](options.md#source).

## Programs

| Id | Program | ebusd message | Temperature per slot |
|---|---|---|---|
| `z1`, `z2`, `z3` | Heating zones 1–3 | `Z1Timer`, `Z2Timer`, `Z3Timer` | 5–30 °C |
| `hwc` | Hot water | `HwcTimer` | 35–70 °C |
| `cc` | Circulation | `CirculationTimer` | – |
| `cool1`, `cool2`, `cool3` | Cooling zones 1–3 | `CoolingTimer`, `Z2CoolingTimer`, `Z3CoolingTimer` | 15–30 °C |
| `silent` | Silent mode | `SilentTimer` | – |

Cooling and silent mode allow up to 12 slots per day. Outside the slots of the silent mode program, silent mode is
not active.

## Cooling must be switched on

The controller only stores a cooling program while cooling of its circuit is switched on: switch
**Circuit 1 Cooling Enabled** (or 2 / 3 for the other zones) in the aroTHERM & GeniaAir integration.

- From integration version 1.5.1 on, the card knows whether cooling is on. While it is off, the cooling tab shows
  a warning and saving is blocked; **Check again** reads it after you switched it on.
- With older versions the card shows a hint when a cooling write fails.
