/* Hub site flags. Public, no secrets.
 *
 * CHECKOUT_PAUSED is the single switch for SolWhale Watch buy/checkout CTAs.
 * When true, those links stay hidden and the pause note is shown. The static
 * HTML is written to match this value, so the page stays honest if JavaScript
 * is off. The checkout is open, so the flag is false and the static HTML shows
 * [data-checkout="open"] and hides [data-checkout="paused"]. To pause again: set
 * CHECKOUT_PAUSED to true and flip those `hidden` attributes to match.
 */
export const CHECKOUT_PAUSED = false;
export const CHECKOUT_URL = "https://solwhalelabs.github.io/solwhale-watch-pay/";
