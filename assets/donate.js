/* SolWhale Labs donate addresses: the single source of truth.
 * The donate block, the Solana Pay link and the QR build all read from this file.
 *
 * Public receive addresses only (Sales). This module never connects a wallet or sends a transaction.
 */
export const SOL_ADDRESS = "EswD7FenHrwKLHpfNkEXZctd1Luz5yLKEsUjFv1TCA4H";
export const EVM_ADDRESS = "0x672791c02ff009e8ba37A4C59ed9E2e0F67D201d";
export const SOLANA_PAY_URL = SOL_ADDRESS
  ? "solana:" + SOL_ADDRESS + "?label=SolWhale%20Labs"
  : null;
