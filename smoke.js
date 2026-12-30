// Run in the Hammerspoon 2 console:
//   require("~/Code/hugoh/TextCapture.spoon2/smoke.js")
// Then ctrl+alt+cmd+shift+k should copy the text in the area you select.
hs.spoons.load("TextCapture", { path: __dirname }).bindHotkeys({
  capture: [["ctrl", "alt", "cmd", "shift"], "k"],
});
console.log("TextCapture loaded; hs.reload() removes the test hotkey");
