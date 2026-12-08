"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");
const { checkAssets, createSidecarPage } = require("./tests/winter-watch-preview.cjs");

async function main() {
  const destination = process.argv[2];
  if (!destination || path.basename(destination) !== "index.html") {
    throw new Error("Supply the output path for winter-watch/index.html");
  }
  await checkAssets();
  const page = await createSidecarPage();
  await fs.mkdir(path.dirname(destination), { recursive: true });
  await fs.writeFile(destination, page, { flag: "wx" });
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
