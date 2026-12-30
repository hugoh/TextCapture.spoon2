// @ts-check
const { name } = require("./spoon.json");
const { createLog } = require("./lib/vendor/hs2-kit.js");

const SCREENCAPTURE = "/usr/sbin/screencapture";
// The first recognition can take many seconds, while macOS loads its model.
const SLOW = 1;
const WORKING_DURATION = 60;
const ERROR_DURATION = 6;

/** @typedef {(text: string) => string} Fixup */

/**
 * What Vision often misreads, fixed in this order.
 * @type {Record<string, Fixup>}
 */
const BUILT_IN_FIXUPS = {
  zeros: (text) =>
    text.replace(/(?<![\w.])[vV]?[\dO]+(?:\.[\dO]+)+(?!\w)/g, (number) =>
      /\d/.test(number) ? number.replaceAll("O", "0") : number,
    ),
  versionPrefix: (text) =>
    text.replace(/(?<![\w.])V(?=\d+(?:\.\d+)+(?!\w))/g, "v"),
};

const log = createLog(name);

let busy = false;

/** @param {string} text */
function fail(text) {
  log.error(text);
  hs.ui.alert(text).duration(ERROR_DURATION).show();
}

/** @param {unknown} error */
const reason = (error) => {
  const { stderr, message } =
    /** @type {{ stderr?: string, message: string }} */ (error);
  return stderr?.trim() || message;
};

/**
 * Lets the user select an area. There is no file if they cancel.
 * @param {string} file
 */
async function selectArea(file) {
  if (!hs.permissions.checkScreenRecording()) {
    hs.permissions.requestScreenRecording();
    throw new Error("Hammerspoon 2 needs the Screen Recording permission");
  }
  try {
    await hs.task.runAsync(SCREENCAPTURE, ["-i", file]);
  } catch (error) {
    const { stderr, exitCode } =
      /** @type {{ stderr?: string, exitCode?: number }} */ (error);
    // Cancelling can also be an error, but a silent one.
    if (stderr || exitCode === undefined || exitCode < 0) throw error;
  }
}

/**
 * Runs the fixups that are on. One that fails is skipped, not to lose the text.
 * @param {string} text
 */
function fixUp(text) {
  let fixed = text;
  const fixups = { ...BUILT_IN_FIXUPS, ...TextCapture.fixups };
  for (const [key, setting] of Object.entries(fixups)) {
    if (setting === false) continue;
    const fixup = setting === true ? BUILT_IN_FIXUPS[key] : setting;
    try {
      const result = fixup(fixed);
      if (typeof result !== "string") throw new Error("it returned no text");
      fixed = result;
    } catch (error) {
      log.error(`Fixup ${key} skipped: ${reason(error)}`);
    }
  }
  return fixed;
}

/** @param {string} file */
async function recognize(file) {
  const { languages, lineBreaks } = TextCapture;
  /** @type {HSUIAlert | undefined} */
  let working;
  const timer = hs.timer.doAfter(SLOW, () => {
    working = hs.ui
      .alert("Recognizing text…")
      .duration(WORKING_DURATION)
      .show();
  });
  try {
    const result = await hs.ocr.recognizeText(
      file,
      languages ? { languages } : { automaticallyDetectsLanguage: true },
    );
    const text = fixUp(result.text);
    return lineBreaks ? text : text.replaceAll("\n", " ");
  } finally {
    timer.stop();
    working?.close();
  }
}

/** @param {string} file */
async function copyText(file) {
  await selectArea(file);
  if (!hs.fs.exists(file)) return;
  const text = await recognize(file);
  if (!text) {
    hs.ui.alert("No text found").show();
    return;
  }
  if (!hs.pasteboard.writeString(text))
    throw new Error("Cannot write to the clipboard");
  hs.ui.alert("Text copied").show();
}

/**
 * Copies the text in an area of the screen that you select. The text is
 * recognized on your Mac.
 * @namespace TextCapture
 */
const TextCapture = {
  /**
   * The languages to look for, such as `["en-US", "fr-FR"]`, out of
   * `hs.ocr.supportedLanguages()`. By default, the language is detected.
   * @type {string[] | null}
   */
  languages: null,

  /**
   * Corrections to the recognized text, by name. The built-in ones, `zeros` and
   * `versionPrefix`, are on unless set to `false`. Add your own as functions
   * that take the text and return it corrected; they run after the built-in ones.
   * @type {Record<string, boolean | ((text: string) => string)>}
   */
  fixups: {},

  /** Whether to keep line breaks. If not, the text is copied as one line. */
  lineBreaks: true,

  /**
   * Selects an area, or a window after pressing Space, and copies its text.
   * @returns {Promise<void>}
   */
  async capture() {
    if (busy) return;
    busy = true;
    const file = `${hs.fs.tempDirectory()}${name}.png`;
    try {
      hs.fs.deletePath(file);
      await copyText(file);
    } catch (error) {
      fail(`Text not copied: ${reason(error)}`);
    } finally {
      hs.fs.deletePath(file);
      busy = false;
    }
  },

  /** Actions for `bindHotkeys()`. */
  bindings: {
    capture: () => TextCapture.capture(),
  },

  /** The hotkey that `hotkeys: "default"` binds. */
  defaultHotkeys: {
    capture: [["ctrl", "alt", "cmd"], ";"],
  },
};

module.exports = TextCapture;
