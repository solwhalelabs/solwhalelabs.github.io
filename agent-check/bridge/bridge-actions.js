// The read actions this site shares with other agent sites, through its action bridge.
// bridge/agent-manifest.json loads this module in the bridge frame, which has no page. The
// token checks need no page: they read public Solana on-chain data through read-only RPC calls,
// the same ones the public page makes. Each action has the name the page's own action has
// (site-actions.js), so the network's instructions fit both.
import { TokenAgent } from "../js/token-agent.js";
import { SiteActions } from "../site-actions.js";

class BridgeActions {
  // These reads return only public on-chain facts that anyone can read on this site's public
  // page, so every agent site may call them.
  static CALLERS = ["*"];

  static registerActions(actions) {
    const agent = new TokenAgent();
    for (const a of SiteActions.definitions(agent)) {
      actions.register(Object.assign({}, a, { availability: "bridge", callerOrigins: BridgeActions.CALLERS }));
    }
  }
}

export { BridgeActions };
export const registerActions = BridgeActions.registerActions;
