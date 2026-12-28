// Registers this website's read-only operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
//
// Every action only reads openly accessible on-chain data (read-only Solana JSON-RPC) or explains a flag id.
// There is no write and no irreversible action: no wallet, no signing, no transaction.
import { TokenAgent } from "./js/token-agent.js";

const agent = new TokenAgent();

// When the page script exposes a display hook, show what the assistant checked on the page too.
agent.onReport((full) => {
  const hook = globalThis.SolWhaleTokenPage;
  if (hook && typeof hook.showReport === "function") hook.showReport(full);
});

class SiteActions {
  static registerActions(actions) {
    for (const a of SiteActions.definitions(agent)) actions.register(a);
  }

  static mintField(description) {
    return { type: "string", minLength: 32, maxLength: 44, description: description };
  }

  static definitions(a) {
    return [
      {
        name: "get_site_info",
        description: "Read what this site can and cannot do: its read-only tools, the RPC methods it uses, what it never does, what it does not check, and the list of flag ids it can explain. Changes nothing.",
        effect: "read",
        inputSchema: { type: "object", properties: {}, additionalProperties: false },
        execute: async () => a.info(),
      },
      {
        name: "check_token",
        description: "Read openly accessible on-chain facts and risk flags for one Solana token mint: program, supply, mint and freeze authority, Token-2022 extensions, metadata mutability, holder concentration, LP burn (only with a pool or LP mint) and age. Returns ok false with a reason for an invalid address or a mint that cannot be read. Read-only.",
        effect: "read",
        inputSchema: {
          type: "object",
          additionalProperties: false,
          required: ["mint"],
          properties: {
            mint: SiteActions.mintField("The token mint address the visitor gave, base58."),
            raydium_pool: SiteActions.mintField("Optional Raydium AMM v4 pool address, only if the visitor gave one, for LP burn."),
            lp_mint: SiteActions.mintField("Optional LP token mint address, only if the visitor gave one, for LP burn."),
          },
        },
        execute: async (args) => a.report(args.mint, { raydiumPool: args.raydium_pool, lpMint: args.lp_mint }),
      },
      {
        name: "compare_tokens",
        description: "Check two or three Solana token mints and return their authorities, high and warn flags and unchecked items side by side. It does not rank them. Read-only.",
        effect: "read",
        inputSchema: {
          type: "object",
          additionalProperties: false,
          required: ["mints"],
          properties: {
            mints: { type: "array", minItems: 2, maxItems: 3, items: SiteActions.mintField("A token mint address, base58.") },
          },
        },
        execute: async (args) => a.compare(args.mints),
      },
      {
        name: "explain_flag",
        description: "Explain what a flag id from a report means and its severity, for example FREEZE_AUTHORITY_LIVE or TOP10_CONCENTRATION. Reads this site's glossary; no network call.",
        effect: "read",
        inputSchema: {
          type: "object",
          additionalProperties: false,
          required: ["flag_id"],
          properties: { flag_id: { type: "string", minLength: 2, maxLength: 60, description: "A flag id, as written in a report." } },
        },
        execute: async (args) => a.explain(args.flag_id),
      },
    ];
  }
}

export { SiteActions, agent as tokenAgent };
export const registerActions = SiteActions.registerActions;
