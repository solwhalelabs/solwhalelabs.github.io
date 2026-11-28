/* SolWhale Labs donate addresses: the single source of truth.
 * The donate block, the Solana Pay link and the QR build all read from this file.
 *
 * PLACEHOLDERS: the previous addresses were retired. New addresses come from the team lead
 * and need a safety sign-off before they are set here. While a value is null the donate block
 * renders nothing (no text, no QR, no wallet link).
 *
 * Public receive addresses only. This module never connects a wallet or sends a transaction.
 */
export const SOL_ADDRESS = null;
export const EVM_ADDRESS = null;
export const SOLANA_PAY_URL = SOL_ADDRESS
  ? "solana:" + SOL_ADDRESS + "?label=SolWhale%20Labs"
  : null;
