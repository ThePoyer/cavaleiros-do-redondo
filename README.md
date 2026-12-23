# PoE2 Round Radar

An overlay for Path of Exile 2. It suggests a price for the item under your mouse, watches the trade site for the things you want, and helps with the Atziri's Temple, rituals and the currency in your stash.

It was called Cavaleiros do Redondo until version 0.2. If you used that one, your searches and settings come along the first time you open this one.

It is built on [Guia do Exilado](https://github.com/zahduk/guia-do-exilado) (MIT). The item reader, the price check, the regex tools and the windows over the game come from there. Full credits are in `NOTICE.md`.

## Download

Get the zip from the [Releases](https://github.com/ThePoyer/poe2-round-radar/releases) page, unzip it to a folder of your own and open `PoE2 Round Radar.exe`. There is nothing to install. To update, delete the old folder and unzip the new one. Your searches and settings live in `%APPDATA%\PoE2 Round Radar`, so they stay.

The app is not signed, so Windows shows a blue "Windows protected your PC" screen the first time. Click **More info**, then **Run anyway**.

## Hotkeys

They only work while the game is in front. Run the game in Windowed Fullscreen: in exclusive fullscreen the keys that read the screen see nothing. Every key can be changed in Settings.

- **F2** prices the item under your mouse. The big number is what to list it for, with a fast price and a patient price next to it. The mods that matter most are already checked. Works with the game in English or Portuguese.
- **F3** works on the ritual Favours window. It prices the Omens, currency and uniques, and suggests the next step: take, defer, reroll or offer to the King.
- **F4** reads the Temple Console and shows where each card goes. In Settings you choose between farming and reaching Atziri.
- **F5** prices the currency in your stash and inventory and adds up the tab. You choose from which price a label shows up and from which one it gets an outline.
- **F6** opens your saved regex searches for vendors, the stash and maps.
- **F9** opens and closes the app window.

For F3, F4 and F5, move the mouse off the items first, because the game tooltip covers them. Press the key again to read the screen again. Esc closes.

## The radar

In the Monitor tab, **Add item** builds a search from an item, the stats you want and the most you would pay. **Import code** takes a trade site link, or a code someone copied from their own list. While the game is open, the app goes through your searches on the trade site and plays a soft sound when a new listing shows up in range.

## Your account

The app does not read the game's memory, log in to your account, buy anything, travel to a hideout or press keys for you. The one exception is the clipboard: F2 copies the item and F6 pastes the search you picked. The screen is only read when you press F3, F4 or F5, and the picture is never saved or sent. Searches stay within the trade site limits. Still, GGG does not approve any third-party tool, so using it is your call.

The ritual and temple guides are estimates. Nobody has published how much each temple room drops, and the ritual costs come from the community wiki.

## Building it

You need Node 22.22, or 24.15 and later.

```
npm ci
npm run app:novo   # builds and opens
npm test
npm run dist       # puts the app in release/win-unpacked
```

## License

MIT, see `LICENSE`. Path of Exile is a trademark of Grinding Gear Games. This project is not affiliated with them.
