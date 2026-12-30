const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { createHs, loadSpoon } = require("hs2-mock");

/** A Mac where the selected area says "some text". Tests replace the answers. */
function setup(t) {
  const { hs, ctl } = createHs();
  const errors = [];
  t.mock.method(console, "error", (text) => errors.push(text));
  const mac = {
    capture: (task) => {
      ctl.files.set(task.args.at(-1), "pixels");
      return {};
    },
    recognize: () => "some text",
  };
  ctl.respondToTasks((task) => mac.capture(task));
  ctl.respondToRecognitions((recognition) => mac.recognize(recognition));
  hs.pasteboard.writeString("before");
  const spoon = loadSpoon(path.join(__dirname, ".."), hs);
  const clipboard = () => hs.pasteboard.readString();
  return { hs, ctl, spoon, mac, errors, clipboard };
}

test("capture() copies the text in the selected area", async (t) => {
  const { ctl, spoon, mac, clipboard } = setup(t);
  mac.recognize = () => "two\nlines";
  await spoon.capture();
  assert.equal(ctl.tasks[0].launchPath, "/usr/sbin/screencapture");
  assert.equal(ctl.tasks[0].args[0], "-i");
  assert.equal(clipboard(), "two\nlines");
  assert.deepEqual(ctl.alerts, ["Text copied"]);
});

test("capture() leaves no image behind", async (t) => {
  const { ctl, spoon, mac } = setup(t);
  await spoon.capture();
  assert.equal(ctl.files.size, 0);
  mac.recognize = () => {
    throw new Error("Vision failed");
  };
  await spoon.capture();
  assert.equal(ctl.files.size, 0);
});

test("without line breaks, the text is one line", async (t) => {
  const { spoon, mac, clipboard } = setup(t);
  mac.recognize = () => "a sentence\non two lines";
  spoon.lineBreaks = false;
  await spoon.capture();
  assert.equal(clipboard(), "a sentence on two lines");
});

/** What is copied when `text` is read. */
async function copied({ spoon, mac, clipboard }, text) {
  mac.recognize = () => text;
  await spoon.capture();
  return clipboard();
}

test("misread version and dotted numbers are fixed, and nothing else", async (t) => {
  const mac = setup(t);
  for (const [read, expected] of [
    ["vO.1.0", "v0.1.0"],
    ["V1.0.1", "v1.0.1"],
    ["(VO.1O.O-rc.1)", "(v0.10.0-rc.1)"],
    ["1O.O.0.1 and O.5", "10.0.0.1 and 0.5"],
    ["O.O", "O.O"],
    ["V8 IOU 1O NO.1 file.O.1", "V8 IOU 1O NO.1 file.O.1"],
    ["Version V. On", "Version V. On"],
  ])
    assert.equal(await copied(mac, read), expected);
});

test("each fixup can be turned off, and back on", async (t) => {
  const mac = setup(t);
  mac.spoon.fixups = { zeros: false };
  assert.equal(await copied(mac, "vO.1.0 V1.0.1"), "vO.1.0 v1.0.1");
  mac.spoon.fixups = { versionPrefix: false };
  assert.equal(await copied(mac, "vO.1.0 V1.0.1"), "v0.1.0 V1.0.1");
  mac.spoon.fixups = { zeros: true, versionPrefix: true };
  assert.equal(await copied(mac, "vO.1.0 V1.0.1"), "v0.1.0 v1.0.1");
});

test("fixups can be added, and run after the built-in ones", async (t) => {
  const mac = setup(t);
  mac.spoon.fixups = {
    release: (text) => text.replace("v0.1.0", "first release"),
    shout: (text) => text.toUpperCase(),
  };
  assert.equal(await copied(mac, "vO.1.0"), "FIRST RELEASE");
});

test("a function replaces the built-in fixup of that name", async (t) => {
  const mac = setup(t);
  mac.spoon.fixups = { zeros: (text) => text.replaceAll("O", "0") };
  assert.equal(await copied(mac, "NO.1"), "N0.1");
});

test("a broken fixup is logged and skipped", async (t) => {
  const mac = setup(t);
  mac.spoon.fixups = {
    throws: () => {
      throw new Error("oops");
    },
    forgetsToReturn: () => {},
    unknown: true,
    works: (text) => `${text}!`,
  };
  assert.equal(await copied(mac, "vO.1.0"), "v0.1.0!");
  assert.equal(mac.errors.length, 3);
  assert.match(mac.errors[0], /throws.*oops/);
  assert.match(mac.errors[1], /forgetsToReturn/);
  assert.match(mac.errors[2], /unknown/);
  assert.deepEqual(mac.ctl.alerts, ["Text copied"]);
});

test("the language is detected, unless languages are set", async (t) => {
  const { ctl, spoon } = setup(t);
  await spoon.capture();
  assert.deepEqual(ctl.recognitions[0].options, {
    automaticallyDetectsLanguage: true,
  });
  spoon.languages = ["fr-FR"];
  await spoon.capture();
  assert.deepEqual(ctl.recognitions[1].options, { languages: ["fr-FR"] });
});

test("cancelling changes nothing, silently", async (t) => {
  const { ctl, spoon, mac, errors, clipboard } = setup(t);
  for (const exitCode of [0, 1]) {
    mac.capture = () => ({ exitCode });
    await spoon.capture();
  }
  assert.equal(clipboard(), "before");
  assert.deepEqual([ctl.recognitions, ctl.alerts, errors], [[], [], []]);
});

test("an area without text leaves the clipboard alone, and says so", async (t) => {
  const { ctl, spoon, mac, clipboard } = setup(t);
  mac.recognize = () => "";
  await spoon.capture();
  assert.equal(clipboard(), "before");
  assert.deepEqual(ctl.alerts, ["No text found"]);
});

test("a failed recognition is alerted and logged", async (t) => {
  const { ctl, spoon, mac, errors, clipboard } = setup(t);
  mac.recognize = () => {
    throw new Error("Vision failed");
  };
  await spoon.capture();
  assert.equal(clipboard(), "before");
  assert.match(ctl.alerts[0], /Vision failed/);
  assert.match(errors[0], /TextCapture.*Vision failed/);
});

test("a failed screenshot is alerted and logged", async (t) => {
  const { ctl, spoon, mac, errors } = setup(t);
  mac.capture = () => ({ exitCode: 1, stderr: "no display\n" });
  await spoon.capture();
  assert.match(ctl.alerts[0], /no display$/);
  assert.match(errors[0], /no display/);
});

test("a clipboard that refuses the text is an error", async (t) => {
  const { hs, ctl, spoon, errors } = setup(t);
  t.mock.method(hs.pasteboard, "writeString", () => false);
  await spoon.capture();
  assert.equal(ctl.alerts.length, 1);
  assert.notEqual(ctl.alerts[0], "Text copied");
  assert.equal(errors.length, 1);
});

test("without Screen Recording, it asks for it and captures nothing", async (t) => {
  const { ctl, spoon } = setup(t);
  ctl.screenRecording = false;
  await spoon.capture();
  assert.equal(ctl.screenRecordingRequests, 1);
  assert.equal(ctl.tasks.length, 0);
  assert.match(ctl.alerts[0], /Screen Recording/);
});

test("slow recognition says it is working until it is done", async (t) => {
  const { ctl, spoon, mac, clipboard } = setup(t);
  let finish;
  mac.recognize = () => new Promise((resolve) => (finish = resolve));
  const done = spoon.capture();
  await ctl.advance(0.5);
  assert.deepEqual(ctl.alerts, []);
  await ctl.advance(1);
  assert.deepEqual(ctl.alerts, ["Recognizing text…"]);
  finish("late");
  await done;
  assert.equal(ctl.shownAlerts[0].closed, true);
  assert.equal(clipboard(), "late");
});

test("quick recognition never says it is working", async (t) => {
  const { ctl, spoon } = setup(t);
  await spoon.capture();
  await ctl.advance(10);
  assert.deepEqual(ctl.alerts, ["Text copied"]);
});

test("a second capture is ignored while one is running", async (t) => {
  const { ctl, spoon, mac } = setup(t);
  mac.capture = () => undefined;
  const first = spoon.capture();
  await spoon.capture();
  assert.equal(ctl.tasks.length, 1);
  ctl.tasks[0].finish();
  await first;
  spoon.capture();
  assert.equal(ctl.tasks.length, 2);
});

test("bindings and the default hotkey run capture()", async (t) => {
  const { spoon, clipboard } = setup(t);
  await spoon.bindings.capture();
  assert.equal(clipboard(), "some text");
  assert.deepEqual(Object.keys(spoon.defaultHotkeys), ["capture"]);
});
