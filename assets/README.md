# Brand assets

The app icon is based on the Pico Keys key mark from
[www.picokeys.com](https://www.picokeys.com/). The original transparent PNG is
kept as `pico-keys.png`; `app-icon.png` places the mark in cream on the project
green for use as a platform icon.

The Pico Keys name and mark belong to their author. They are not covered by this
repository's MIT license. The mark is used here to identify a manager for
pico-fido; replace it if that use is not appropriate for a fork.

Regenerate the platform icons from the composed source:

```bash
npx tauri icon assets/app-icon.png
```

Remove the generated `android/` and `ios/` directories; this is a desktop-only
application.
