/* Hub site flags. Public, no secrets.
 *
 * CHECKOUT_PAUSED is the single switch for SolWhale Watch buy/checkout CTAs.
 * When true, those links stay hidden and the pause note is shown. The static
 * HTML is written to match this value, so the page stays honest if JavaScript
 * is off. To unpause later: set CHECKOUT_PAUSED to false, then flip the
 * `hidden` attributes on [data-checkout="open"] and [data-checkout="paused"]
 * so the no-JS HTML stays consistent.
 */
export const CHECKOUT_PAUSED = true;
export const CHECKOUT_URL = "https://solwhalelabs.github.io/solwhale-watch-pay/";
