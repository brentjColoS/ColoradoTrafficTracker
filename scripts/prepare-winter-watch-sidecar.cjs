"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");
const { checkAssets, createSidecarPage } = require("./tests/winter-watch-preview.cjs");
const { addLiveEntry } = require("./tests/winter-watch-entry-preview.cjs");
const { storms, stormRadarFrames } = require("./tests/winter-watch-storm-replay.cjs");

async function main() {
  const destination = process.argv[2];
  if (!destination || path.basename(destination) !== "index.html" || path.basename(path.dirname(destination)) !== "winter-watch") {
    throw new Error("Supply the output path for winter-watch/index.html");
  }
  await checkAssets();
  const directory = path.dirname(destination);
  const dashboard = path.join(directory, "..", "index.html");
  const entry = addLiveEntry(await fs.readFile(dashboard, "utf8"));
  const radar = path.join(directory, "storm-radar");
  await fs.mkdir(radar, {recursive: true});
  for (const file of stormRadarFrames) {
    if (!/^n0q_\d{12}\.png$/.test(file)) throw new Error("Unexpected radar filename");
    await fs.copyFile(path.join(__dirname, "tests/fixtures/winter-watch-radar", file),
      path.join(radar, file), fs.constants.COPYFILE_EXCL);
  }
  for (const archive of [null, ...storms.keys()]) {
    const html = await createSidecarPage({overviewPreview: true, liveOverview: true, archive});
    await fs.writeFile(path.join(directory, archive ? archive + ".html" : "index.html"), html, {flag: "wx"});
  }
  // This runs in the disposable Git archive only. The production dashboard is untouched.
  await fs.writeFile(dashboard, entry);
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
