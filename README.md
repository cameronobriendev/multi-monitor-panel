# Multi Monitor Panel

A GNOME Shell extension that mirrors the top panel to external monitors with proper app indicator support.

## Features

- **Panel Mirroring**: Mirrors the GNOME top panel to all connected monitors
- **App Indicator Support**: Fixed app indicator icons that don't get squished (Pumble, Discord, etc.)
- **Smart Filtering**: Whitelist/blacklist system for indicators
- **Ubuntu Service Filtering**: Automatically hides problematic Ubuntu background services (livepatch, software-update, ayatana indicators)
- **Proper Struts**: Windows open in the correct position, not behind the panel

## Installation

### Manual Installation

1. Clone or download this repository
2. Copy to your GNOME extensions folder:
   ```bash
   cp -r multi-monitor-panel ~/.local/share/gnome-shell/extensions/multi-monitor-panel@cameronobriendev
   ```
3. Restart GNOME Shell (log out and back in on Wayland, or `Alt+F2` then `r` on X11)
4. Enable the extension:
   ```bash
   gnome-extensions enable multi-monitor-panel@cameronobriendev
   ```

## Compatibility

- GNOME Shell 45, 46, 47, 48, 49
- Ubuntu 24.04+
- Works with Wayland and X11

## Attribution

This extension is a fork based on:
- [Multi Monitors Add-On](https://github.com/spin83/multi-monitors-add-on) by spin83
- [Multi Monitor Bar](https://github.com/FrederykAbryan/multi-monitors-bar_fapv2) by Frederyk Abryan

Both original works are licensed under GPL-2.0.

## License

GPL-2.0 - See [LICENSE](LICENSE) for details.

## Author

Cameron O'Brien - [cameronobriendev](https://github.com/cameronobriendev)
