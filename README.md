# TextCapture

A [Hammerspoon 2](https://github.com/Hammerspoon/Hammerspoon2) Spoon that copies the text in an area of the screen:
press a hotkey, select the area, and paste its text. It works on anything you can see, such as images, videos and
apps that don't let you select text.

- Recognizes text on your Mac with Apple's Vision framework, and sends nothing anywhere
- Needs no other tool
- Leaves the clipboard alone if you cancel, or if there is no text
- Keeps no screenshots

## Requirements

Hammerspoon 2 2.0.0 or later, with Screen Recording permission. The first capture asks for it.

## Install

Add this to your Hammerspoon 2 config:

```js
hs.spoons.use("TextCapture", {
  source:
    "https://github.com/hugoh/TextCapture.spoon2/releases/latest/download/TextCapture.spoon2.zip",
  hotkeys: "default", // capture on ctrl+alt+cmd+;
});
```

The first time it runs, it downloads and installs the Spoon in the background, with a notification when it is ready.
After that it loads the installed copy.

- **Update**: run `hs.spoons.update("TextCapture")` in the console, then reload your config.
- **Pin a version**: use a [release](https://github.com/hugoh/TextCapture.spoon2/releases)'s own zip URL as `source`, and
  its SHA-256, shown on the release page, as `sha256`.
- **Install by hand**: download `TextCapture.spoon2.zip` from the
  [latest release](https://github.com/hugoh/TextCapture.spoon2/releases/latest), unzip it, and double-click
  `TextCapture.spoon2`. `source` is then not needed, but `hs.spoons.update()` can't update it.

Use the release zip, not `source: "hugoh/TextCapture.spoon2"`: the repository is not a ready-to-run Spoon.

## Configure

The example leaves out `source`: add its options to the `hs.spoons.use()` call above rather than calling it twice.

```js
hs.spoons.use("TextCapture", {
  config: { lineBreaks: false },
  hotkeys: { capture: [["cmd", "shift"], "3"] },
});
```

`capture` is the only hotkey. It selects an area, or a window after pressing Space, and Esc cancels. It is also a
function, `hs.spoons.TextCapture.capture()`.

| Setting      | Default  | Does                                                                                     |
| ------------ | -------- | ---------------------------------------------------------------------------------------- |
| `fixups` | `{}` | Corrections to turn off or add: see [below](#fixups) |
| `languages`  | detected | The languages to look for, such as `["en-US", "fr-FR"]`                                  |
| `lineBreaks` | `true`   | Whether to keep line breaks. If not, the text is copied as one line                      |

`hs.ocr.supportedLanguages()` lists the languages your Mac can recognize.

## Fixups

Some characters look the same in many fonts, and are often misread. Fixups correct the text before it is copied. These
are built in, and on by default:

| Fixup           | Does                                                              | Example               |
| --------------- | ----------------------------------------------------------------- | --------------------- |
| `zeros`         | Turns the letter O into a zero in dotted numbers                  | `vO.1.0` to `v0.1.0`  |
| `versionPrefix` | Makes the V before a version number lowercase, even if it was not | `V1.0.1` to `v1.0.1`  |

Turn one off by setting it to `false`, and add your own as functions that take the text and return it corrected:

```js
hs.spoons.use("TextCapture", {
  config: {
    fixups: {
      versionPrefix: false,
      straightQuotes: (text) => text.replace(/[“”]/g, '"'),
    },
  },
});
```

Yours run after the built-in ones, in the order listed. One with a built-in's name replaces it. A fixup that fails is
skipped, and logged to the Hammerspoon console.

## Good to know

- The first capture can take many seconds, while macOS loads what it needs. Later ones are quick.
- Check what you paste when every character matters, as in code: `foo` can be read as `too`.
