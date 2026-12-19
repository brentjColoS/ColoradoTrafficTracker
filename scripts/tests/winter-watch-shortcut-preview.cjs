"use strict";

const { readFileSync } = require("node:fs");
const path = require("node:path");

const shortcutStyle = readFileSync(path.join(__dirname, "winter-watch-shortcut-preview.css"), "utf8");

function renderShortcut({ id, href, title, description, icon = "", scene, expanded = true, isReturn = false }) {
  return `<aside class="winter-shortcut-drawer${isReturn ? " winter-shortcut-drawer--return" : ""}" id="${id}-shortcut" aria-label="${title}"${expanded ? " data-expanded" : ' inert aria-hidden="true"'}>
  <div class="winter-shortcut-clip">
    <a class="winter-shortcut-link" id="${id}-link" href="${href}"${isReturn ? " data-winter-back" : ""} aria-labelledby="${id}-title" aria-describedby="${id}-reason">
      <span class="winter-shortcut-icon" id="${id}-icon" aria-hidden="true">${icon}</span>
      <span class="winter-shortcut-summary"><strong id="${id}-title">${title}</strong><span id="${id}-reason">${description}</span></span>
      ${scene}
      <span class="winter-shortcut-arrow" aria-hidden="true">${isReturn ? "←" : "→"}</span>
    </a>
  </div>
</aside>`;
}

module.exports = { renderShortcut, shortcutStyle };
