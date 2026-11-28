/* Donate block. Reads assets/donate.js and renders nothing while an address is null or invalid.
 * Never calls any wallet API, never sends a transaction, never connects a wallet.
 */
import { SOL_ADDRESS, EVM_ADDRESS, SOLANA_PAY_URL } from "./donate.js";

var SOL_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
var EVM_RE = /^0x[a-fA-F0-9]{40}$/;

function legacyCopy(value) {
  var ta = document.createElement("textarea");
  ta.value = value;
  ta.setAttribute("readonly", "");
  ta.className = "offscreen";
  document.body.appendChild(ta);
  ta.select();
  ta.setSelectionRange(0, value.length);
  var ok = false;
  try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
  document.body.removeChild(ta);
  return ok;
}

async function copyText(value, button) {
  var label = button.getAttribute("data-label") || "Copy address";
  var done = false;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    try { await navigator.clipboard.writeText(value); done = true; } catch (err) { done = false; }
  }
  if (!done) done = legacyCopy(value);
  button.textContent = done ? "Copied" : "Select the address and copy it";
  window.setTimeout(function () { button.textContent = label; }, 2200);
}

function show(item, address, regex) {
  if (typeof address !== "string" || !regex.test(address)) return false;
  var addr = item.querySelector("[data-address]");
  var btn = item.querySelector("[data-copy]");
  var img = item.querySelector("img[data-src]");
  if (!addr || !btn || !img) return false;
  addr.textContent = address;
  img.setAttribute("src", img.getAttribute("data-src"));
  btn.addEventListener("click", function (event) {
    event.preventDefault();
    copyText(address, btn);
  });
  item.hidden = false;
  return true;
}

var any = false;
var solItem = document.getElementById("donate-sol");
var evmItem = document.getElementById("donate-evm");
if (solItem && show(solItem, SOL_ADDRESS, SOL_RE)) {
  any = true;
  var pay = document.getElementById("donate-solana-pay");
  if (pay && typeof SOLANA_PAY_URL === "string") {
    pay.setAttribute("href", SOLANA_PAY_URL);
    pay.hidden = false;
  }
}
if (evmItem && show(evmItem, EVM_ADDRESS, EVM_RE)) any = true;

if (any) {
  var section = document.getElementById("donate");
  var link = document.getElementById("nav-donate");
  if (section) section.hidden = false;
  if (link) link.hidden = false;
}
