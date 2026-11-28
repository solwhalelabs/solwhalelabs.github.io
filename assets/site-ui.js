import { CHECKOUT_PAUSED } from "./site.js";

function setPaused(paused) {
  for (const el of document.querySelectorAll('[data-checkout="paused"]')) {
    el.hidden = !paused;
  }
  for (const el of document.querySelectorAll('[data-checkout="open"]')) {
    el.hidden = paused;
  }
}

setPaused(CHECKOUT_PAUSED === true);
