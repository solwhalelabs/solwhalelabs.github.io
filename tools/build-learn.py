#!/usr/bin/env python3
"""Build the /learn/ index and topic pages (batch 1). Pages are static HTML.

Usage:
    python3 tools/build-learn.py
Writes learn/index.html, learn/<slug>/index.html, updates sitemap.xml.
Run tools/site.py --write after changing _partials, then this, or this then --write
(the pages include swl header/footer markers).
"""
from __future__ import annotations

import html
import json
import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE = "https://solwhalelabs.com"
CSP = (
    "default-src 'none'; script-src 'self' https://static.cloudflareinsights.com; style-src 'self'; img-src 'self' data:; "
    "font-src 'none'; connect-src 'self' https://cloudflareinsights.com; frame-src 'none'; manifest-src 'self'; "
    "base-uri 'none'; form-action 'none'"
)


def esc(s: str) -> str:
    return html.escape(s, quote=True)


def a(href: str, text: str, internal: bool = False) -> str:
    # 'internal' is a Python param name only (this .py file is not word-checked as copy).
    t = esc(text)
    if href.startswith("/") or href.startswith(SITE):
        return '<a href="%s">%s</a>' % (esc(href), t)
    return '<a href="%s" rel="noopener noreferrer">%s</a>' % (esc(href), t)



def breadcrumb_ld(name: str, canon: str) -> dict:
    # Home > Learn > topic (audit-10 P2-10).
    items = [("Home", SITE + "/"), ("Learn", SITE + "/learn/")]
    if canon.rstrip("/") != SITE + "/learn":
        items.append((name, canon))
    return {"@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": i, "name": n, "item": u} for i, (n, u) in enumerate(items, 1)]}


def json_ld(name: str, description: str, canon: str) -> str:
    # Same Organization block as other v5 pages, plus a WebPage entry. No ratings.
    data = {
        "@context": "https://schema.org",
        "@graph": [
            {
                "@type": "Organization",
                "@id": "https://solwhalelabs.com/#org",
                "name": "SolWhale Labs",
                "url": "https://solwhalelabs.com/",
                "logo": "https://solwhalelabs.com/favicon.png",
                "email": "support@solwhalelabs.com",
                # description, contactPoint and the full sameAs list are written by tools/seo_org.py (run after this script).
                "sameAs": ["https://github.com/solwhalelabs", "https://x.com/solwhalelabs", "https://t.me/solwhalelabs_news", "https://www.instagram.com/solwhalelabs/"],
            },
            {
                "@type": "WebPage",
                "name": name,
                "url": canon,
                "description": description,
                "isPartOf": {"@type": "WebSite", "name": "SolWhale Labs", "url": "https://solwhalelabs.com/"},
                "publisher": {"@type": "Organization", "name": "SolWhale Labs", "url": "https://solwhalelabs.com/"},
            },
            breadcrumb_ld(name, canon),
        ],
    }
    return '<script type="application/ld+json">%s</script>' % json.dumps(data, separators=(",", ":"), ensure_ascii=True)


# Search-result <title> text for topics whose heading alone is too short or too generic to rank.
# The page heading (H1), the breadcrumb and the JSON-LD name keep the topic title; only <title>,
# og:title and twitter:title use these. Each is at most 60 characters with " | SolWhale Labs".
META_TITLES = {
    "fees": "Solana Transaction Fees Explained",
    "compute-units": "Solana Compute Units Explained",
    "rent-and-account-deposits": "Solana Rent and Account Deposits Explained",
    "token-accounts": "Solana Token Accounts Explained",
    "mint-and-freeze-authority": "Solana Mint and Freeze Authority Explained",
    "holder-concentration": "Token Holder Concentration on Solana",
    "solana-pay": "What Is Solana Pay? How It Works",
    "whales-and-on-chain-flows": "Solana Whales and On-Chain Flows Explained",
    "solana-programs": "Solana Programs: Smart Contracts Explained",
    "upgrade-authority": "Solana Upgrade Authority Explained",
    "oracles": "What Is an Oracle on Solana?",
    "staking": "How Staking SOL Works",
    "rug-pull-warning-signs": "Rug Pull Warning Signs on Solana",
    "scams-and-drainers": "Solana Drainers and Scams: How They Work",
    "phishing": "Crypto Phishing on Solana: What to Look For",
    "approvals": "Solana Token Approvals and Delegates",
    "usdc-on-solana": "USDC on Solana: Check the Mint Address",
}


def page(title: str, description: str, path: str, main: str, scripts: list[str], og="article", name: str | None = None) -> str:
    canon = SITE + path
    extra = "".join('<script src="%s" defer></script>\n' % esc(s) for s in scripts)
    short = name or title.removesuffix(" | SolWhale Labs")
    ld = json_ld(short, description, canon)
    return """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="%s">
<meta name="referrer" content="no-referrer">
<title>%s</title>
<meta name="description" content="%s">
<link rel="canonical" href="%s">
<meta name="theme-color" content="#000000">
<meta property="og:type" content="%s">
<meta property="og:site_name" content="SolWhale Labs">
<meta property="og:title" content="%s">
<meta property="og:description" content="%s">
<meta property="og:url" content="%s">
<meta property="og:image" content="https://solwhalelabs.com/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="SolWhale Labs: get back the SOL locked in your empty token accounts. A 5% service fee is taken from recovered SOL, shown before you sign.">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:site" content="@solwhalelabs">
<meta name="twitter:creator" content="@solwhalelabs">
<meta name="twitter:title" content="%s">
<meta name="twitter:description" content="%s">
<meta name="twitter:image" content="https://solwhalelabs.com/og.png">
<meta name="twitter:image:alt" content="SolWhale Labs: get back the SOL locked in your empty token accounts. A 5% service fee is taken from recovered SOL, shown before you sign.">
<link rel="icon" href="/favicon.png" type="image/png" sizes="32x32">
<link rel="icon" href="/assets/mark.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png" sizes="180x180">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="stylesheet" href="/assets/site.css?v=hc6">
%s
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<!-- swl:header:start -->
<!-- swl:header:end -->
<main id="main">
%s
</main>
<!-- swl:footer:start -->
<!-- swl:footer:end -->
%s<!-- swl:analytics:start -->
<!-- Cloudflare Web Analytics --><script type='module' src='https://static.cloudflareinsights.com/beacon.min.js' data-cf-beacon='{"token": "abfbe31427bf488f8acc1ed5c4eddf85"}'></script><!-- End Cloudflare Web Analytics -->
<!-- swl:analytics:end -->
</body>
</html>
""" % (CSP, esc(title), esc(description), esc(canon), esc(og),
       esc(title), esc(description), esc(canon), esc(title), esc(description),
       ld, main, extra)


def crumbs(*parts):
    # parts: (href_or_None, label)
    bits = []
    for href, label in parts:
        if href:
            bits.append('%s <span aria-hidden="true">/</span>' % a(href, label))
        else:
            bits.append("<span>%s</span>" % esc(label))
    return '<nav class="guide-crumbs" aria-label="Breadcrumb">%s</nav>' % " ".join(bits)


def quiz_html(questions: list[dict]) -> str:
    items = []
    for i, q in enumerate(questions, 1):
        if not (3 <= len(q["choices"]) <= 5):
            raise SystemExit("quiz must have 3-5 choices: %s" % q["q"])
        if not (0 <= q["answer"] < len(q["choices"])):
            raise SystemExit("bad answer index: %s" % q["q"])
        choices = []
        for c in q["choices"]:
            choices.append('<button type="button" class="learn-quiz-choice">%s</button>' % esc(c))
        items.append(
            '<li class="learn-quiz-item" data-answer="%d">\n'
            '        <p class="learn-quiz-prompt">%s</p>\n'
            '        <div class="learn-quiz-choices" role="group" aria-label="Question %d">\n'
            '          %s\n'
            '        </div>\n'
            '        <p class="learn-quiz-explain"><span class="learn-quiz-verdict"></span>%s</p>\n'
            "      </li>"
            % (q["answer"], esc(q["q"]), i, "\n          ".join(choices), esc(q["explain"]))
        )
    # Verdict text is filled by CSS + a small JS addition? Better put both verdicts in HTML
    # and let CSS show the right one. Update: I'll have JS set the verdict text.
    # For no-JS, the explain is hidden. noscript below.
    return (
        '<section class="learn-quiz" aria-labelledby="quiz-title">\n'
        '      <h2 id="quiz-title">Quick check</h2>\n'
        '      <p class="learn-quiz-lead">%s</p>\n'
        '      <noscript><p>These questions work when JavaScript is on. You can still use the explainer above.</p></noscript>\n'
        '      <ol class="learn-quiz-list">\n'
        "      %s\n"
        "      </ol>\n"
        '      <p class="learn-quiz-result" role="status" aria-live="polite" hidden></p>\n'
        '      <button type="button" class="btn btn-outline learn-quiz-retry" hidden>Try again</button>\n'
        "    </section>"
        % (
            esc("A few short questions on this topic. Choose one answer for each. Your choices stay on this page; nothing is sent or stored."),
            "\n      ".join(items),
        )
    )


# Fill verdict in JS: I'll update learn-quiz.js to set .learn-quiz-verdict text.

CATEGORIES = [
    ("wallets-keys", "Wallets and keys", "How keys, recovery phrases and signatures actually work."),
    ("solana-basics", "Solana basics", "Transactions, fees, explorers and how the network is queried."),
    ("tokens", "Tokens", "Mints, token accounts, authorities, USDC and liquidity."),
    ("reading-the-chain", "Reading the chain", "Programs, upgrades, exchanges, oracles, staking and large holders."),
    ("common-traps", "Common traps", "Warning signs, drainers, phishing and token delegates."),
]


def topics():
    A = a
    out = []

    out.append(dict(
        slug="wallets",
        title="What a Solana wallet is",
        cat="wallets-keys",
        summary="A wallet is the keys that can sign for an address, plus the app or device you use to sign. The app is not the account.",
        related=["seed-phrases", "transactions", "approvals"],
        html="".join([
            "<p>A Solana wallet is a set of keys that can sign transactions for an address, together with the app or hardware device you use to make those signatures. Your SOL and tokens are not stored inside the app. They sit in accounts on the Solana network, and a valid signature is what authorizes a change.</p>",
            "<p>The app is not the account. If you import the same recovery phrase or private key into a second app, that second app can sign for the same address. If someone else has the key, they can sign too, and the network has no way to tell the two of you apart.</p>",
            "<p>A hardware device keeps the private key on the device and only signs what you approve on its screen. A software wallet keeps the key on a computer or phone. A watch-only view can show balances and history without being able to sign. Explorers also only read %s; they cannot move funds.</p>" % A("/learn/explorers/", "on-chain records"),
            "<p>SolWhale Labs tools read an address from on-chain data. A genuine SolWhale Labs page will never ask for a recovery phrase or a private key. See also %s and %s.</p>" % (A("/learn/seed-phrases/", "seed phrases"), A("/guides/how-to-check-a-solana-wallet/", "how to check a Solana wallet")),
        ]),
        sources=[
            ("Solana docs", "https://solana.com/docs"),
            ("Solana docs, accounts", "https://solana.com/docs/core/accounts"),
        ],
        quiz=[
            dict(q="What does a Solana wallet actually control?",
                 choices=["A file that contains your tokens", "The keys that can sign for an address", "A username issued by an exchange"],
                 answer=1,
                 explain="Tokens live in accounts on the network. The wallet holds keys that can sign changes to those accounts."),
            dict(q="You import the same recovery phrase into two different apps. What happens?",
                 choices=["Each app gets a new, separate address", "Both apps can sign for the same address", "The first app stops working"],
                 answer=1,
                 explain="The phrase derives the same keys, so any app that has it can sign for the same address."),
            dict(q="Can a block explorer or a Token Check lookup move funds from your address?",
                 choices=["Yes, if you paste the address", "Only if you click approve in the result", "No. They read on-chain data and cannot sign"],
                 answer=2,
                 explain="Reading an address does not require a key. Only a signature can authorize a transfer."),
            dict(q="What should a genuine site never ask you to type in?",
                 choices=["Your wallet address", "A recovery phrase or private key", "A transaction signature you already sent"],
                 answer=1,
                 explain="Anyone with the phrase or private key can sign for the address. A site that needs to pay you only needs the address."),
        ],
    ))

    out.append(dict(
        slug="seed-phrases",
        title="Seed phrases and recovery words",
        cat="wallets-keys",
        summary="A seed phrase is a list of words that can recreate your keys. Anyone who sees it can sign for your addresses.",
        related=["wallets", "phishing", "scams-and-drainers"],
        html="".join([
            "<p>A seed phrase (also called a recovery phrase or mnemonic) is a list of words, usually 12 or 24, that encodes the seed from which a wallet derives its keys. Most Solana wallets use the BIP-39 word list. Anyone who has the phrase can recreate the keys and sign for every address derived from it.</p>",
            "<p>Never type a seed phrase into a website, a chat, a search box or a form that claims to give support, restore an account or let you claim a token. A genuine airdrop or payment to you does not need the phrase: tokens sent to your address arrive without you signing, and a claim page, if it is genuine, may ask you to sign a transaction — not to type the phrase.</p>",
            "<p>Write the words down and keep that record offline, in a place only you control. A photo, a screenshot, a cloud-synced note or a message to yourself can leak. Do not reuse one phrase in apps or sites you do not trust: a leak in any one of them exposes every wallet built from that phrase.</p>",
            "<p>If you think a phrase has been seen by someone else, create a new wallet with a new phrase that has not been shared, move what you still control to the new address, and stop using the old one. SolWhale Labs will never ask for a seed phrase. See also %s.</p>" % A("/learn/phishing/", "phishing"),
        ]),
        sources=[
            ("Bitcoin Wiki, BIP-39 (the usual word-list scheme many wallets use)", "https://github.com/bitcoin/bips/blob/master/bip-0039.mediawiki"),
            ("Solana docs", "https://solana.com/docs"),
        ],
        quiz=[
            dict(q="What can someone do if they have your seed phrase?",
                 choices=["Only view your balances", "Recreate the keys and sign for addresses derived from it", "Reset the phrase so you keep control"],
                 answer=1,
                 explain="The phrase is enough to derive the keys. There is no on-chain switch that cancels a leaked phrase."),
            dict(q="A site says you must type your recovery phrase to claim a token. What should you do?",
                 choices=["Type it only if the site looks official", "Type it, then change the phrase afterwards", "Stop. A genuine claim does not need the phrase"],
                 answer=2,
                 explain="Tokens sent to you do not need your phrase. A claim may ask for a signature, never the words themselves."),
            dict(q="Why is a screenshot of a seed phrase a problem?",
                 choices=["Screenshots cannot store 24 words", "Photo libraries and backups can leak the words", "Solana rejects phrases that have been photographed"],
                 answer=1,
                 explain="The risk is leakage, not a protocol rule. Once the words are on a synced device, they can leave that device."),
            dict(q="You think someone may have seen your phrase. What is the sound next step?",
                 choices=["Keep using it but watch the explorer", "Move funds to a newly created wallet whose phrase has not been shared", "Ask the network to issue a new phrase for the same address"],
                 answer=1,
                 explain="The old phrase still derives the old keys. Only a new wallet, with a new phrase, gives you keys that other person does not have."),
        ],
    ))

    out.append(dict(
        slug="transactions",
        title="How a Solana transaction works",
        cat="solana-basics",
        summary="A transaction is a signed list of instructions. The network runs them together, and a fee can still be charged if the attempt fails.",
        related=["fees", "confirmed-vs-finalized", "explorers"],
        html="".join([
            "<p>A Solana transaction is a signed message. It names a fee payer, one or more signatures, and one or more instructions. Each instruction names a program to run and the accounts that program may read or write.</p>",
            "<p>The instructions in a transaction run together. If one of them fails, the whole transaction fails and account changes from that transaction are not kept. A failed attempt can still charge a %s, because the network accepted the message and tried to run it.</p>" % A("/learn/fees/", "fee"),
            "<p>Programs can call other programs. Those calls show up on explorers as inner instructions. They are part of the same transaction, not a second payment you signed separately.</p>",
            "<p>When you read a finished transaction on an %s, start from the balance changes, then look at the instructions that caused them, then at the signature, slot and commitment. That order makes a swap or a transfer easier to follow than reading the raw instruction list first. See also %s.</p>" % (A("/learn/explorers/", "explorer"), A("/learn/confirmed-vs-finalized/", "confirmed versus finalized")),
        ]),
        sources=[
            ("Solana docs, transactions", "https://solana.com/docs/core/transactions"),
            ("Solana docs, fees", "https://solana.com/docs/core/fees"),
        ],
        quiz=[
            dict(q="What is a Solana transaction, in one line?",
                 choices=["A message from the validator to your email", "A signed list of instructions for programs to run", "A standing order that repeats each slot"],
                 answer=1,
                 explain="You sign a message that lists instructions. Validators run that message against the named accounts."),
            dict(q="One instruction in a transaction fails. What happens to the other instructions in that same transaction?",
                 choices=["They still apply", "The whole transaction fails and its account changes are not kept", "Only token transfers are kept"],
                 answer=1,
                 explain="A standard Solana transaction is atomic: one failed instruction means no account changes from that transaction are kept."),
            dict(q="Can a failed transaction still charge a fee?",
                 choices=["No, failed transactions are always refunded", "Yes. The network can charge a fee for the attempt", "Only if it was a swap"],
                 answer=1,
                 explain="The fee is charged for processing the message. Look at the fee line on the explorer, including on failed attempts."),
            dict(q="What are inner instructions?",
                 choices=["A second transaction you must sign", "Calls that a program makes to other programs during the same transaction", "Fees paid to an explorer"],
                 answer=1,
                 explain="A program may call another program. Those calls are recorded as inner instructions on the same transaction."),
        ],
    ))

    out.append(dict(
        slug="fees",
        title="Fees on Solana",
        cat="solana-basics",
        summary="Each transaction pays a base fee per signature, and may add a priority fee. A failed attempt can still be charged.",
        related=["transactions", "compute-units", "rent-and-account-deposits"],
        html="".join([
            "<p>Every Solana transaction has a fee payer. The usual base fee is 5,000 lamports (0.000005 SOL) per signature. That default has been stable for a long time, but the amount you actually pay is the amount shown on the transaction, not a figure from memory.</p>",
            "<p>Senders may also attach a priority fee, set as a price per compute unit, so their transaction is more likely to be included when demand for block space is high. There is no single posted network price for this. Priority fees move around, and a wallet may suggest one.</p>",
            "<p>A failed transaction can still pay a fee. A failed swap is a common example: the swap did not happen, but the fee line is still debited. Always read that line on the %s.</p>" % A("/learn/explorers/", "explorer"),
            "<p>Fees are not the same as %s. Rent is a SOL deposit that keeps an account alive; it is returned if you close the account. Fees are spent to have a transaction processed.</p>" % A("/learn/rent-and-account-deposits/", "rent"),
        ]),
        sources=[
            ("Solana docs, fees", "https://solana.com/docs/core/fees"),
        ],
        quiz=[
            dict(q="What is the usual base fee per signature, in lamports?",
                 choices=["5 lamports", "5,000 lamports", "5,000,000 lamports"],
                 answer=1,
                 explain="The long-standing default base fee is 5,000 lamports (0.000005 SOL) per signature. Check the explorer for the amount you actually paid."),
            dict(q="What is a priority fee for?",
                 choices=["To cancel a transaction", "To make a transaction more likely to be included when demand is high", "To pay the recipient a tip in USDC"],
                 answer=1,
                 explain="A priority fee is an extra amount, priced per compute unit, that helps a transaction compete for block space."),
            dict(q="A swap transaction fails. Can you still be charged a fee?",
                 choices=["No", "Yes. The attempt can still carry a fee", "Only if the pool kept the tokens"],
                 answer=1,
                 explain="The fee is for processing. The swap itself is not kept, but the fee line can still be debited."),
            dict(q="How is a fee different from rent?",
                 choices=["They are two names for the same charge", "A fee is spent to process a transaction; rent is a deposit returned when an account is closed", "Rent is only charged on failed transactions"],
                 answer=1,
                 explain="Fees are consumed. Rent-exempt deposits are held with the account and can be returned on close."),
        ],
    ))

    out.append(dict(
        slug="confirmed-vs-finalized",
        title="Confirmed versus finalized",
        cat="solana-basics",
        summary="On mainnet today, confirmed and finalized describe the same state. Processed can still be skipped. SolWhale Labs settles at finalized.",
        related=["transactions", "rpc", "solana-pay"],
        html="".join([
            "<p>When you look up a transaction, Solana RPC lets you ask at a commitment level. The three you will see most often are processed, confirmed and finalized.</p>",
            "<p><strong>Processed</strong> is the node’s most recent processed block: the newest view, but that block can still be skipped.</p>",
            "<p>On mainnet today, <strong>confirmed</strong> and <strong>finalized</strong> describe the same state. The official Solana RPC docs say confirmed is “The same block as finalized. Kept for compatibility and planned for removal in a later release.” Finalized is “A block with a finalization certificate: votes from 80%% of stake in one round, or from 60%% of stake in each of two rounds.” The same page says confirmed and finalized return the same data, roughly 150 milliseconds after a block is produced on mainnet, and to prefer finalized in new code. See %s.</p>" % A("https://solana.com/docs/rpc", "solana.com/docs/rpc"),
            "<p>That has been the case since Alpenglow activated on mainnet in epoch 1064 (21 Oct 2026). The official Alpenglow page states that “confirmed and finalized now describe the same state.” Under the previous consensus the two names described different depths. Do not treat a confirmed-versus-finalized gap as current mainnet behaviour.</p>",
            "<p>For a payment you will act on — goods you hand over, a report you will write, a transfer you treat as settled — wait until the transaction is finalized. SolWhale Labs treats a payment as settled once the payment transaction is finalized on-chain.</p>",
        ]),
        sources=[
            ("Solana docs, RPC (Configuring State Commitment)", "https://solana.com/docs/rpc"),
            ("Solana, Alpenglow upgrade", "https://solana.com/upgrades/alpenglow"),
        ],
        quiz=[
            dict(q="What does finalized mean on mainnet today?",
                 choices=["A wallet has shown a pop-up", "The block has a finalization certificate and will not be rolled back", "The sender has clicked send"],
                 answer=1,
                 explain="Official RPC docs: finalized is a block with a finalization certificate. That is the status SolWhale Labs uses for settlement."),
            dict(q="What does confirmed mean on mainnet today?",
                 choices=["The same block as finalized; the name is kept for compatibility", "A vote that is not yet final, so the block can still be dropped", "The fee has been refunded"],
                 answer=0,
                 explain="Official RPC docs: confirmed is the same block as finalized, kept for compatibility and planned for removal. Prefer finalized in new wording."),
            dict(q="You are deciding whether a payment has settled. Which status should you wait for?",
                 choices=["Processed", "Confirmed", "Finalized"],
                 answer=2,
                 explain="Official docs say to prefer finalized in new code. SolWhale Labs treats a payment as settled once the payment transaction is finalized. Confirmed now names the same state, but finalized is the word to look for."),
            dict(q="When does SolWhale Labs treat a payment as settled?",
                 choices=["When the payer opens their wallet", "When the payment transaction is finalized on-chain", "When a support email arrives"],
                 answer=1,
                 explain="Settlement follows on-chain finality of the payment transaction."),
        ],
    ))

    out.append(dict(
        slug="rent-and-account-deposits",
        title="Rent and account deposits",
        cat="solana-basics",
        summary="Accounts that hold data keep a SOL deposit so they stay rent-exempt. Closing the account returns that deposit.",
        related=["token-accounts", "fees", "spl-tokens"],
        html="".join([
            "<p>On Solana, an account that holds data must stay rent-exempt. That means it holds a SOL deposit large enough for its size. The deposit is not a processing fee. It sits with the account and is returned to a nominated address when the account is closed.</p>",
            "<p>A standard SPL %s is a common example. The deposit depends on the account’s size and the current rent rate, and that rate can change, so do not rely on a figure from memory. Ask an RPC node for getMinimumBalanceForRentExemption for the account size you care about. For a new standard token account (165 bytes), the amount was about 0.00148844 SOL as of 29 Nov 2026. Older token accounts may still hold a larger deposit from before the rate was cut. Closing an account returns whatever deposit it actually holds.</p>" % A("/learn/token-accounts/", "token account"),
            "<p>If you close an account you later need — for example the usual associated token account for a mint you still use — you will have to create it again, and pay the deposit again, before you can receive that token.</p>",
            "<p>Our guide %s walks through this in more detail, including the risks to check before you close accounts. A close is a signed transaction, like any other.</p>" % A("/guides/clean-up-dust-and-reclaim-rent-solana-wallet/", "Clean up dust and reclaim rent"),
        ]),
        sources=[
            ("Solana docs, accounts", "https://solana.com/docs/core/accounts"),
            ("Solana docs, token accounts", "https://solana.com/docs/tokens/basics/create-token-account"),
        ],
        quiz=[
            dict(q="What is a rent-exempt deposit?",
                 choices=["A fee that is always spent when you send SOL", "A SOL balance held with an account so it can keep its data, returned when the account is closed", "A fine for failed transactions"],
                 answer=1,
                 explain="Rent-exempt deposits stay with the account and can be returned on close. They are not the same as transaction fees."),
            dict(q="How should you find the rent-exempt deposit for a new token account?",
                 choices=["Reuse a number you remember from an old guide", "Call getMinimumBalanceForRentExemption for that account size and use the current result", "Read the mint’s supply field"],
                 answer=1,
                 explain="The amount depends on size and the current rate. As of 29 Nov 2026, a new 165-byte token account needed about 0.00148844 SOL, but you should check the current value. Older accounts may still hold a larger deposit."),
            dict(q="What happens to the deposit when you close an empty token account?",
                 choices=["It is burned", "It is returned to the address named in the close", "It is paid to the mint"],
                 answer=1,
                 explain="Closing the account returns the lamports to a destination you name, usually your main wallet."),
            dict(q="You close the associated token account for a mint, then someone sends you that token. What is needed first?",
                 choices=["Nothing; the transfer recreates the account on its own at no cost", "A new token account must be created, which again requires the deposit", "The mint authority must approve you"],
                 answer=1,
                 explain="The associated token account has to exist (and be rent-exempt) before it can hold a balance again."),
        ],
    ))

    out.append(dict(
        slug="rpc",
        title="What Solana RPC is",
        cat="solana-basics",
        summary="RPC is how wallets, explorers and tools read and submit data to Solana. Different endpoints can prune history or refuse some methods.",
        related=["explorers", "confirmed-vs-finalized", "holder-concentration"],
        html="".join([
            "<p>Solana clients talk to the network through a JSON-RPC interface. A wallet, an explorer or a report builder sends a method name and parameters to an RPC endpoint and gets a JSON result. Common methods include getAccountInfo, getTransaction, getSignaturesForAddress and getTokenLargestAccounts.</p>",
            "<p>Not every endpoint behaves the same way. Some prune old transaction history, so a token or wallet can look younger than it is. Some rate-limit or refuse particular methods. The Solana docs note that official keyless endpoints turn getTokenLargestAccounts off and answer with an error, which is why a holder check sometimes comes back as “not checked” instead of a number.</p>",
            "<p>When a method cannot be run, the honest result is to say so, not to invent a figure. SolWhale Labs tools use %s. If you run the same query on two endpoints and the history differs, prefer the reading that states its limits.</p>" % A("/learn/explorers/", "Solana on-chain data, read via Solana RPC"),
        ]),
        sources=[
            ("Solana docs, RPC", "https://solana.com/docs/rpc"),
            ("Solana docs, getTokenLargestAccounts", "https://solana.com/docs/rpc/http/gettokenlargestaccounts"),
        ],
        quiz=[
            dict(q="What is Solana RPC used for?",
                 choices=["It is a second blockchain beside Solana", "It is the JSON interface clients use to read data and submit transactions", "It is a kind of token account"],
                 answer=1,
                 explain="RPC is how software talks to a Solana node: queries, commitment, and transaction submission."),
            dict(q="Why might two RPC endpoints disagree about an old transaction?",
                 choices=["Because transactions expire after one minute on every node", "Because some endpoints prune history", "Because mint addresses change each day"],
                 answer=1,
                 explain="Some nodes drop old history. A missing transaction can mean “this endpoint no longer has it,” not “it never happened.”"),
            dict(q="The official keyless endpoints refuse getTokenLargestAccounts. What should a tool show?",
                 choices=["A holder figure of zero", "A made-up average", "That the holder check was not run"],
                 answer=2,
                 explain="If the method is refused, the honest line is “not checked,” not a placeholder number."),
            dict(q="How do SolWhale Labs tools describe their data source?",
                 choices=["As a live exchange feed", "As Solana on-chain data, read via Solana RPC", "As a partner’s off-chain rating"],
                 answer=1,
                 explain="The method line is: Solana on-chain data, read via Solana RPC."),
        ],
    ))

    out.append(dict(
        slug="explorers",
        title="How to use a Solana explorer",
        cat="solana-basics",
        summary="An explorer shows one of three page types: a transaction, a wallet, or a token mint. Paste the right kind of address into the search bar.",
        related=["transactions", "mints", "rpc"],
        html="".join([
            "<p>A block explorer is a website that reads Solana through %s and lays out accounts and transactions so a person can inspect them. Solana Explorer, Solscan and SolanaFM are widely used examples. They read the same chain, but they do not always label fields in the same place, so it is worth learning one well and checking a second if something is unclear.</p>" % A("/learn/rpc/", "RPC"),
            "<p>The search bar accepts more than one kind of input, and you get a different page for each:</p>",
            "<ul><li><strong>A transaction signature</strong> opens that transaction: instructions, balance changes, fee, slot and status.</li>",
            "<li><strong>A wallet address</strong> opens that account: SOL balance, token accounts and recent signatures.</li>",
            "<li><strong>A mint address</strong> opens the token: supply, decimals, authorities, and often holders or metadata.</li></ul>",
            "<p>If you paste a mint into a tool that expects a wallet, or the other way around, the page will look wrong. Check the page type before you trust what you are reading. For a walk-through of a token page, see %s. For a wallet page, see %s.</p>" % (
                A("/guides/how-to-check-a-solana-token-before-buying/", "how to check a Solana token"),
                A("/guides/how-to-check-a-solana-wallet/", "how to check a Solana wallet"),
            ),
        ]),
        sources=[
            ("Solana Explorer", "https://explorer.solana.com"),
            ("Solana docs", "https://solana.com/docs"),
        ],
        quiz=[
            dict(q="You paste a transaction signature into an explorer. What should you land on?",
                 choices=["A mint’s authority page", "That transaction’s details", "A validator list"],
                 answer=1,
                 explain="A signature identifies one transaction. A mint or wallet address would open a different page type."),
            dict(q="You want to read a token’s mint and freeze authority. What do you paste?",
                 choices=["The token’s mint address", "Any holder’s casual display name", "A random transaction fee"],
                 answer=0,
                 explain="Authorities live on the mint. The mint address is what identifies the token, not its name or ticker."),
            dict(q="Do all explorers lay out the same fields in the same place?",
                 choices=["Yes, the layout is identical everywhere", "No. They read the same chain but can group fields differently", "Only Solana Explorer can show freeze authority"],
                 answer=1,
                 explain="The data comes from the chain. Labels and menus differ, which is why a second explorer can help."),
            dict(q="Why does pasting the wrong kind of address matter?",
                 choices=["The network will charge a higher fee", "You may be reading a wallet page when you meant a token page, or the other way around", "The explorer will change the mint"],
                 answer=1,
                 explain="Each input type opens a different page. Confirm you are on a token, wallet or transaction page before you draw a conclusion."),
        ],
    ))

    out.append(dict(
        slug="compute-units",
        title="Compute units",
        cat="solana-basics",
        summary="Each transaction has a compute budget. Heavy instructions use more of it, and a priority fee is priced per compute unit.",
        related=["fees", "transactions", "solana-programs"],
        html="".join([
            "<p>Solana measures the work a transaction does in compute units. Each transaction has a compute budget. If the programs it calls need more than the budget allows, the transaction fails. A simple SOL transfer uses very little. A swap, a lending action or a transaction that touches many accounts uses more.</p>",
            "<p>A %s is typically set as a price per compute unit, multiplied by the units requested or used, depending on how the wallet built the transaction. Raising the price can help the transaction land when the network is busy; raising it does not make a failing instruction succeed.</p>" % A("/learn/fees/", "priority fee"),
            "<p>Explorers often show compute units requested and consumed. If a transaction failed with a compute or budget error, it ran out of budget, not necessarily because the fee was too low. If it failed for a program reason, the logs and inner instructions are the place to look.</p>",
        ]),
        sources=[
            ("Solana docs, fees and compute", "https://solana.com/docs/core/fees"),
        ],
        quiz=[
            dict(q="What does a compute unit measure?",
                 choices=["The number of signatures on a transaction", "The work a transaction is allowed to do on the network", "The number of tokens in a mint"],
                 answer=1,
                 explain="Compute units are the budget for program work in a transaction."),
            dict(q="A transaction runs out of compute budget. What happens?",
                 choices=["The extra work is billed later", "The transaction fails", "The network switches to a slower lane and retries for a week"],
                 answer=1,
                 explain="Over the budget means the transaction fails. Account changes from it are not kept."),
            dict(q="A priority fee is usually priced how?",
                 choices=["Per compute unit", "Per token held", "Per day"],
                 answer=0,
                 explain="Priority fees are typically a price per compute unit, set when the transaction is built."),
            dict(q="Does paying a higher priority fee fix a program error?",
                 choices=["Yes, always", "No. A higher price may help the transaction land, but it will not make a failing instruction succeed", "Only on weekends"],
                 answer=1,
                 explain="Priority fees affect inclusion. They do not change the program’s rules."),
        ],
    ))

    out.append(dict(
        slug="spl-tokens",
        title="What an SPL token is",
        cat="tokens",
        summary="Most tokens on Solana, other than native SOL, are mint accounts managed by the Token program or Token-2022.",
        related=["mints", "token-accounts", "token-metadata"],
        html="".join([
            "<p>SOL is the native asset of the Solana network. It is used to pay %s and %s and to %s. It is not itself an SPL token.</p>" % (
                A("/learn/fees/", "fees"), A("/learn/rent-and-account-deposits/", "rent"), A("/learn/staking/", "stake"),
            ),
            "<p>Other tokens — including USDC, meme tickers and most project tokens — are SPL tokens (or Token-2022 tokens). Each one is identified by a %s, an account that holds the supply, the decimals, and optional mint and freeze authorities. Your balance lives in a separate %s, not on the mint itself.</p>" % (
                A("/learn/mints/", "mint address"), A("/learn/token-accounts/", "token account"),
            ),
            "<p>The original Token program and the Token-2022 program (Token Extensions) are the two usual programs that manage these mints. Token-2022 can switch on optional extensions, such as a transfer fee, a transfer hook, a permanent delegate, a non-transferable flag, or a default frozen state for new accounts. Most extensions have to be chosen when the mint is created.</p>",
            "<p>A token’s name and ticker can be copied. The mint address cannot. When you look at a token, start from the mint, then read the authorities, the extensions and the holders. %s can run those checks from the mint address.</p>" % A("/sol-token-check/", "Token Check"),
        ]),
        sources=[
            ("Solana docs, tokens", "https://solana.com/docs/tokens"),
            ("Solana docs, Token Extensions", "https://solana.com/docs/tokens/extensions"),
        ],
        quiz=[
            dict(q="Is native SOL an SPL token?",
                 choices=["Yes", "No. SOL is the native asset; most other tokens are SPL or Token-2022 tokens", "Only after it is staked"],
                 answer=1,
                 explain="SOL is native. SPL and Token-2022 mints are separate accounts managed by token programs."),
            dict(q="What uniquely identifies an SPL token?",
                 choices=["Its ticker", "Its mint address", "Its logo"],
                 answer=1,
                 explain="Names and logos can be copied. The mint address is the identifier."),
            dict(q="Where does your balance of an SPL token live?",
                 choices=["On the mint account itself", "In a token account for that mint", "In the fee payer’s signature"],
                 answer=1,
                 explain="The mint holds supply and authorities. Your balance is in a token account."),
            dict(q="When must most Token-2022 extensions be chosen?",
                 choices=["When the mint is created", "The first time someone swaps the token", "Only after the mint authority is removed"],
                 answer=0,
                 explain="The Solana docs note that most extensions are set at mint creation and then stay."),
        ],
    ))

    out.append(dict(
        slug="mints",
        title="Token mints and mint addresses",
        cat="tokens",
        summary="The mint address is the identity of a token. Two tokens can share a name or ticker; they cannot share a mint.",
        related=["spl-tokens", "usdc-on-solana", "mint-and-freeze-authority"],
        html="".join([
            "<p>Every SPL or Token-2022 token has a mint account. The address of that account is the mint address. It is the only identifier that cannot be copied by creating a second token with the same name, ticker or logo.</p>",
            "<p>The mint holds the current supply, the decimal places, and optional authorities: a mint authority that can create more tokens, and a freeze authority that can freeze token accounts. Those two fields are covered in %s.</p>" % A("/learn/mint-and-freeze-authority/", "mint and freeze authority"),
            "<p>Copy a mint address from a site or account the project itself controls, not from a reply, a direct message or an unpaid listing. Paste it into an %s and confirm you have landed on a token page, not a wallet page. For official USDC on Solana, the mint is a specific, well-known address — see %s rather than trusting the letters U-S-D-C alone.</p>" % (
                A("/learn/explorers/", "explorer"), A("/learn/usdc-on-solana/", "USDC on Solana"),
            ),
            "<p>%s starts from a mint address and reads these facts from on-chain data. It does not rate the token or tell you to buy it.</p>" % A("/sol-token-check/", "Token Check"),
        ]),
        sources=[
            ("Solana docs, create a token mint", "https://solana.com/docs/tokens/basics/create-mint"),
        ],
        quiz=[
            dict(q="Two tokens share a ticker. How do you tell them apart?",
                 choices=["By which one has the nicer logo", "By the mint address", "By which one appeared first in a chat"],
                 answer=1,
                 explain="Tickers and names can be reused. The mint address is unique."),
            dict(q="Where should you copy a mint address from?",
                 choices=["A reply in a group chat, if it has a logo", "A site or account the project itself controls", "Any search result that shows the ticker"],
                 answer=1,
                 explain="Lookalike tokens are often spread in replies and messages. Prefer a source the project controls."),
            dict(q="What does the mint account hold?",
                 choices=["Your personal token balance", "Supply, decimals and optional authorities", "The seed phrase of the creator"],
                 answer=1,
                 explain="Balances live in token accounts. The mint holds supply, decimals and authorities."),
            dict(q="You paste a mint into an explorer and land on a wallet page. What should you do?",
                 choices=["Assume it is still the right token", "Stop and check that you pasted a mint, not a wallet address", "Send a test transfer immediately"],
                 answer=1,
                 explain="A wallet page and a token page are different. Confirm the page type before you continue."),
        ],
    ))

    out.append(dict(
        slug="token-accounts",
        title="Token accounts",
        cat="tokens",
        summary="To hold an SPL token you need a token account for that mint, usually the associated token account derived from your wallet.",
        related=["spl-tokens", "rent-and-account-deposits", "approvals"],
        html="".join([
            "<p>Your wallet address holds native SOL directly. It does not hold SPL tokens directly. For each mint, your balance sits in a token account: an account owned by the Token program (or Token-2022) that records “this owner has this amount of this mint.”</p>",
            "<p>The usual token account is the associated token account (ATA). Its address is derived from your wallet address and the mint, so there is a normal, expected account for each pair. Creating it requires a %s. Wallets often create the ATA in the same transaction as a first transfer or swap, sometimes with a create-if-missing instruction so the transfer does not fail if the account is already there.</p>" % A("/learn/rent-and-account-deposits/", "rent-exempt deposit"),
            "<p>One wallet can own more than one token account for the same mint, although the ATA is the one most tools expect. When you close an account, the deposit is returned and the balance must be zero (or transferred out first).</p>",
            "<p>This is why a wallet view shows SOL in one place and tokens in another. See %s for how to read that list yourself.</p>" % A("/guides/how-to-check-a-solana-wallet/", "how to check a Solana wallet"),
        ]),
        sources=[
            ("Solana docs, token accounts", "https://solana.com/docs/tokens/basics/create-token-account"),
            ("Solana docs, associated token account", "https://solana.com/docs/tokens/basics/associated-token-account"),
        ],
        quiz=[
            dict(q="Where is your USDC balance stored?",
                 choices=["In the SOL balance of your wallet address", "In a token account for the USDC mint, usually the associated token account", "In the mint authority’s account"],
                 answer=1,
                 explain="SPL balances live in token accounts. Native SOL lives on the wallet address itself."),
            dict(q="What is an associated token account?",
                 choices=["A random token account someone sent you", "The usual token account whose address is derived from your wallet and the mint", "A second mint with the same ticker"],
                 answer=1,
                 explain="The ATA is the standard address for a given owner and mint, so tools know where to look."),
            dict(q="Can one wallet own two token accounts for the same mint?",
                 choices=["No, the network forbids it", "Yes, although the associated token account is the one most tools expect", "Only if both are frozen"],
                 answer=1,
                 explain="Extra token accounts are allowed. Holder lists that count accounts, not owners, can look more spread out than they are."),
            dict(q="What must be true before you can close a token account and get the deposit back?",
                 choices=["The balance must be zero (or moved out first)", "The mint authority must sign", "You must wait one year"],
                 answer=0,
                 explain="A close returns the lamports. The token balance has to be emptied first."),
        ],
    ))

    out.append(dict(
        slug="usdc-on-solana",
        title="USDC on Solana",
        cat="tokens",
        summary="Official USDC on Solana has one mint address. Other tokens can copy the name and logo, so always check the mint.",
        related=["mints", "solana-pay", "spl-tokens"],
        html="".join([
            "<p>USDC is a US dollar stablecoin issued by Circle. On Solana it is an SPL token, like other SPL tokens: it has a mint, token accounts and optional authorities. What is different is the issuer and the mint you should treat as official USDC.</p>",
            "<p>The official USDC mint on Solana is <code>EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v</code>. Other mints can use the same name, ticker and logo. If the mint does not match that address, you are not looking at official USDC, whatever the label says.</p>",
            "<p>Regulated stablecoins often have a freeze authority, and official USDC is no exception to that pattern. That is a fact about how the token is built, not a reason by itself to use it or avoid it. Circle publishes its own disclosures about reserves and redemption; read those at Circle, not as a summary here.</p>",
            "<p>SolWhale Labs prices and payments are in USDC. When you pay for a Contract Check, confirm you are sending official USDC to the address we give you, and wait until the payment transaction is %s.</p>" % A("/learn/confirmed-vs-finalized/", "finalized"),
        ]),
        sources=[
            ("Circle, USDC", "https://www.circle.com/usdc"),
            ("Solana docs, tokens", "https://solana.com/docs/tokens"),
        ],
        quiz=[
            dict(q="How do you recognize official USDC on Solana?",
                 choices=["By the letters USDC in the name", "By the mint address EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "By a green logo in any wallet"],
                 answer=1,
                 explain="Copies can reuse the name and logo. The official mint address is the check that matters."),
            dict(q="A token is named USDC but has a different mint. What is it?",
                 choices=["Still official USDC", "Not official USDC", "Official USDC on a second, hidden mint"],
                 answer=1,
                 explain="Official USDC on Solana is that one mint. A different mint is a different token."),
            dict(q="Why might a stablecoin have a freeze authority?",
                 choices=["Because every SPL token must have one", "Because some regulated issuers keep the ability to freeze token accounts", "Because freeze authority is required to pay fees"],
                 answer=1,
                 explain="A freeze authority is optional on the mint. Some issuers keep it on purpose. It is a fact to read, not a hidden default."),
            dict(q="What currency are SolWhale Labs prices and payments in?",
                 choices=["SOL only", "USDC", "A SolWhale Labs token"],
                 answer=1,
                 explain="Prices and payments are in USDC. SolWhale Labs has no token of its own."),
        ],
    ))
    out.append(dict(
        slug="mint-and-freeze-authority",
        title="Mint and freeze authority",
        cat="tokens",
        summary="A mint authority can create more tokens. A freeze authority can freeze token accounts. Either field can also be empty.",
        related=["mints", "rug-pull-warning-signs", "spl-tokens"],
        html="".join([
            "<p>A token mint can name two optional authorities. The <strong>mint authority</strong> may create more tokens and increase the supply. The <strong>freeze authority</strong> may freeze a token account so that account cannot move its tokens until it is thawed.</p>",
            "<p>If no mint authority is set, no further tokens can be minted and the supply is fixed. If no freeze authority is set, nobody can freeze accounts through that mint field. Both empty removes those two specific powers. It does not speak to liquidity, holders, code or anything off-chain.</p>",
            "<p>A mint authority is not automatically a problem — some projects need to mint — but you should know who holds it and why. A freeze authority is common on regulated stablecoins, including official %s, and unusual on a meme ticker that gives no reason for it.</p>" % A("/learn/usdc-on-solana/", "USDC"),
            "<p>Explorers show these fields in different places; some put them under an Authority menu. %s lists them as facts, with a flag when an authority is still set. A flag is not a verdict, and a token with no flags is not a recommendation to buy. For a step-by-step walk-through, see %s.</p>" % (
                A("/sol-token-check/", "Token Check"),
                A("/guides/how-to-check-a-solana-token-before-buying/", "how to check a Solana token"),
            ),
        ]),
        sources=[
            ("Solana docs, create a token mint", "https://solana.com/docs/tokens/basics/create-mint"),
        ],
        quiz=[
            dict(q="What can a mint authority do?",
                 choices=["Freeze any wallet’s SOL", "Create more tokens and increase the supply", "Change the cluster fee"],
                 answer=1,
                 explain="Mint authority, if set, can mint more of that token. It does not by itself freeze accounts or move your SOL."),
            dict(q="What can a freeze authority do?",
                 choices=["Freeze a token account so it cannot move those tokens", "Delete the mint", "Raise the SOL price"],
                 answer=0,
                 explain="Freeze authority acts on token accounts for that mint, not on native SOL."),
            dict(q="Both authorities are empty. What does that tell you?",
                 choices=["The token cannot lose value", "Supply is fixed and nobody can freeze accounts through those fields — nothing more", "Liquidity cannot be withdrawn"],
                 answer=1,
                 explain="Those two powers are gone. Other risks, including liquidity and holders, are separate facts."),
            dict(q="A Token Check flag for an authority means:",
                 choices=["A verdict that you should sell", "A fact that the authority is set, for you to read in context", "That the token has passed a formal review"],
                 answer=1,
                 explain="Flags are attention levels on facts, not a rating and not a recommendation."),
        ],
    ))

    out.append(dict(
        slug="holder-concentration",
        title="Holder concentration",
        cat="tokens",
        summary="A few token accounts can hold a large share of supply. Pools and exchanges can look like large holders, and one wallet can own several accounts.",
        related=["mints", "liquidity", "whales-and-on-chain-flows"],
        html="".join([
            "<p>Holder concentration is about how much of a token’s supply sits in the largest token accounts. If a small number of accounts hold most of the supply, those holders can move a large share in a short time. That is a fact about the current split, not a prediction of price.</p>",
            "<p>The RPC method getTokenLargestAccounts returns up to 20 of the largest token accounts for a mint. Official keyless endpoints may refuse this method, so a tool should say “not checked” when it cannot run the call, rather than invent a figure. See %s.</p>" % A("/learn/rpc/", "what Solana RPC is"),
            "<p>Two caveats matter when you read a holders list. First, explorers list token accounts, and one wallet can own more than one. Second, large balances often belong to liquidity pools, vaults or exchanges, not to a single person. A large share is not always “one trader.”</p>",
            "<p>%s reports how concentrated the largest token accounts are, when the check can run. It does not rate the token. For the manual steps, see %s.</p>" % (
                A("/sol-token-check/", "Token Check"),
                A("/guides/how-to-check-a-solana-token-before-buying/", "how to check a Solana token"),
            ),
        ]),
        sources=[
            ("Solana docs, getTokenLargestAccounts", "https://solana.com/docs/rpc/http/gettokenlargestaccounts"),
        ],
        quiz=[
            dict(q="What does holder concentration describe?",
                 choices=["How a token will trade tomorrow", "How much of the supply sits in the largest token accounts right now", "How many tweets mention the ticker"],
                 answer=1,
                 explain="It is a snapshot of account balances, not a forecast."),
            dict(q="Why might a huge token-account balance not be “one trader”?",
                 choices=["Because large balances are always errors", "Because pools, vaults and exchanges often hold a lot of a token", "Because explorers hide all exchange accounts"],
                 answer=1,
                 explain="Program-owned pool and exchange accounts can dominate a holders list."),
            dict(q="Why is a holders list of token accounts not the same as a list of people?",
                 choices=["One wallet can own several token accounts", "Each person is limited to one token account", "Token accounts cannot be owned by wallets"],
                 answer=0,
                 explain="A single owner may appear more than once if they have more than one token account."),
            dict(q="If getTokenLargestAccounts is refused, what should a tool show?",
                 choices=["Zero holders", "That the check was not run", "A copied figure from a random chart"],
                 answer=1,
                 explain="A refused method is “not checked,” not a placeholder number."),
        ],
    ))

    out.append(dict(
        slug="token-metadata",
        title="Token names, symbols and metadata",
        cat="tokens",
        summary="A token’s name, ticker and image often sit in a separate metadata account and can sometimes still be changed.",
        related=["mints", "spl-tokens", "rug-pull-warning-signs"],
        html="".join([
            "<p>The mint address is the identity of a token. The name, symbol and image you see in a wallet are usually metadata stored in a separate account, often following a Metaplex standard, or as a Token-2022 metadata extension. Those fields can be copied onto a new mint at any time.</p>",
            "<p>Metadata can also have an update authority. If that authority is still set, the name, symbol or image can change after you already hold the token. A ticker that looked familiar on Monday can show a different label later, while the mint stays the same.</p>",
            "<p>When you check a token, note whether metadata can still be updated, and always identify the token by its %s rather than by the label in a wallet list. %s reports whether metadata can change, as a fact, when that check can run.</p>" % (
                A("/learn/mints/", "mint address"), A("/sol-token-check/", "Token Check"),
            ),
        ]),
        sources=[
            ("Solana docs, tokens", "https://solana.com/docs/tokens"),
            ("Metaplex token metadata", "https://developers.metaplex.com/token-metadata"),
        ],
        quiz=[
            dict(q="Is a token’s ticker its identity?",
                 choices=["Yes, tickers are unique on Solana", "No. The mint address is the identity; names and logos can be copied", "Only if the ticker is four letters"],
                 answer=1,
                 explain="Many mints can share a ticker. The mint address cannot be shared."),
            dict(q="Where do name, symbol and image often live?",
                 choices=["Inside the SOL mint", "In a separate metadata account, or in a Token-2022 metadata extension", "In the transaction fee"],
                 answer=1,
                 explain="Metadata is usually a separate account or an extension, not the mint’s supply field."),
            dict(q="What can an update authority on metadata do?",
                 choices=["Mint native SOL", "Change fields such as name, symbol or image after people already hold the token", "Finalize other people’s transactions"],
                 answer=1,
                 explain="If update authority is still set, those display fields can change later."),
            dict(q="How should you refer to a token you care about?",
                 choices=["By the current logo only", "By its mint address", "By the first ticker you saw in a chat"],
                 answer=1,
                 explain="The mint is stable. Labels may not be."),
        ],
    ))

    out.append(dict(
        slug="liquidity",
        title="Liquidity on Solana",
        cat="tokens",
        summary="Liquidity is the inventory in a pool that a swap can use. The mint page alone often does not show who can withdraw that inventory.",
        related=["dexs", "holder-concentration", "rug-pull-warning-signs"],
        html="".join([
            "<p>When people talk about a token’s liquidity on Solana, they usually mean the inventory of tokens sitting in an automated market maker (AMM) pool, or a similar on-chain program, that a swap can trade against. A thin pool means a modest swap can move the price a long way. A deeper pool can absorb a larger swap with less movement. That is a description of the pool right now, not a forecast.</p>",
            "<p>The mint page on an explorer does not always show this. Liquidity lives in pool accounts, not in the mint’s supply field. To read it, open the pool or the %s the token actually trades on, and look at the balances in the vaults.</p>" % A("/learn/dexs/", "exchange program"),
            "<p>Who can withdraw that inventory matters as much as the size. If a small set of addresses can pull the pool’s assets — for example because they still hold the pool’s LP tokens, or because a program authority allows a withdrawal — those addresses can drain the pool. Claims that liquidity is “locked” are themselves claims to check: read the locker or the LP token accounts, and remember that a locker is another program with its own rules.</p>",
            "<p>On-chain data can show you the pool’s balances and, often, who can withdraw. It cannot tell you how the pool will look tomorrow. This is one of the facts a token checker cannot finish from the mint alone; see %s.</p>" % A("/guides/how-to-check-a-solana-token-before-buying/", "what on-chain data cannot tell you"),
        ]),
        sources=[
            ("Solana docs, tokens", "https://solana.com/docs/tokens"),
        ],
        quiz=[
            dict(q="What is liquidity, in the sense used here?",
                 choices=["The token’s name", "The inventory in a pool that a swap can trade against", "The number of holders on a social network"],
                 answer=1,
                 explain="Liquidity here means the balances a swap can use, usually in a pool or similar program."),
            dict(q="Does a mint page always show pool liquidity?",
                 choices=["Yes, it is a field on every mint", "No. Liquidity lives in pool accounts, which you have to open separately", "Only if the ticker is USDC"],
                 answer=1,
                 explain="The mint holds supply and authorities. Pool vaults are separate accounts."),
            dict(q="Why does “who can withdraw the pool” matter?",
                 choices=["It does not matter if the pool looks large today", "If a small set of addresses can withdraw the assets, they can drain the pool", "Because only validators can withdraw"],
                 answer=1,
                 explain="Size today is not the same as whether someone can pull the inventory out."),
            dict(q="A post says the liquidity is locked. What should you do?",
                 choices=["Treat the post as sufficient", "Read the locker or LP token accounts; a locker is another program with its own rules", "Ignore pools altogether"],
                 answer=1,
                 explain="“Locked” is a claim. The accounts and the locker program are what you can actually read."),
        ],
    ))

    out.append(dict(
        slug="solana-pay",
        title="Solana Pay",
        cat="solana-basics",
        summary="Solana Pay is a payment protocol: a URL or QR that asks a wallet to transfer a specified token, or to sign a transaction built by a merchant.",
        related=["usdc-on-solana", "transactions", "confirmed-vs-finalized"],
        html="".join([
            "<p>Solana Pay is an open payment protocol. A merchant can show a URL or a QR code that a wallet already on your device can handle. In the simple form, a transfer request names a destination, an amount and a token mint (often SOL or %s). Your wallet builds a transfer, you sign it, and the payment is an ordinary on-chain transaction.</p>" % A("/learn/usdc-on-solana/", "USDC"),
            "<p>In the more detailed form, a transaction request, the wallet fetches a transaction from the merchant’s URL and asks you to sign that. The merchant can include a memo or a reference so they can match the payment to an order. You should still read the destination, the mint and the amount before you sign.</p>",
            "<p>Solana Pay does not require a SolWhale Labs account, and it is not a separate token. Treat the payment as settled when the transaction is %s, the same way you would treat any other transfer.</p>" % A("/learn/confirmed-vs-finalized/", "finalized"),
        ]),
        sources=[
            ("Solana Pay documentation", "https://docs.solanapay.com"),
        ],
        quiz=[
            dict(q="What is Solana Pay?",
                 choices=["A new token issued by Solana", "A payment protocol that asks a wallet to transfer a specified token, or to sign a merchant-built transaction", "A kind of RPC method"],
                 answer=1,
                 explain="Solana Pay is a protocol for requesting payments. The payment itself is a normal on-chain transaction."),
            dict(q="What does a simple transfer request usually name?",
                 choices=["Your seed phrase", "A destination, an amount and a token mint", "A validator vote key"],
                 answer=1,
                 explain="The wallet then builds a transfer for you to sign."),
            dict(q="What should you read before you sign a Solana Pay transaction?",
                 choices=["Only the logo on the QR code", "The destination, the mint and the amount", "Nothing; QR codes are always what they say they are"],
                 answer=1,
                 explain="A QR or URL is only a request. The unsigned transaction is what you need to check."),
            dict(q="When is a Solana Pay payment settled, in the sense used on this site?",
                 choices=["When the QR is shown", "When the payment transaction is finalized", "When the merchant’s page first loads"],
                 answer=1,
                 explain="Settlement follows on-chain finality, as with other payments."),
        ],
    ))

    out.append(dict(
        slug="whales-and-on-chain-flows",
        title="Whales and on-chain flows",
        cat="reading-the-chain",
        summary="A whale, here, is an address that holds or moves a large amount. A large transfer is a fact about the past, not a forecast.",
        related=["holder-concentration", "explorers", "transactions"],
        html="".join([
            "<p>In these pages, a whale is simply an address that holds or moves a large amount of SOL or of a token. There is no official threshold. You find these addresses by reading large holders and large transfers on an %s.</p>" % A("/learn/explorers/", "explorer"),
            "<p>A large transfer is a record of something that already happened. It does not tell you that the price must move, and it does not tell you why the tokens moved. The receiving account may be an exchange, a pool, a vault, a new wallet of the same person, or someone else entirely. Labeling a transfer as “buying” or “selling” is a story you add; the chain shows a movement between accounts.</p>",
            "<p>A scan of recent blocks covers a window, not a complete or real-time feed, and a net SOL figure over a window is not gains. For a manual walk-through, see %s.</p>" % A("/guides/how-to-read-solana-whale-moves/", "how to read whale moves yourself"),
        ]),
        sources=[
            ("Solana docs, RPC", "https://solana.com/docs/rpc"),
        ],
        quiz=[
            dict(q="What does “whale” mean in these pages?",
                 choices=["An official network role", "An address that holds or moves a large amount", "A SolWhale Labs employee"],
                 answer=1,
                 explain="It is a shorthand for size, not a title or a rating."),
            dict(q="A large transfer appears on an explorer. What does that prove about price?",
                 choices=["That the price must rise", "That the price must fall", "Nothing. It is a record of a movement, not a forecast"],
                 answer=2,
                 explain="The chain records the transfer. It does not predict the next trade."),
            dict(q="Why might a large receiving account not be “one trader buying”?",
                 choices=["Because large accounts are always broken", "Because it may be an exchange, a pool, a vault, or another wallet of the same person", "Because transfers never go to programs"],
                 answer=1,
                 explain="Account type matters. Many large destinations are programs or custodial addresses."),
            dict(q="What does a scan of a window of recent blocks cover?",
                 choices=["Every block of the day, in real time", "Only the window of blocks it read, not a complete or real-time feed", "A list of price targets"],
                 answer=1,
                 explain="A window scan sees only the blocks it covers, so it is not a complete or real-time feed."),
        ],
    ))

    out.append(dict(
        slug="solana-programs",
        title="Solana programs",
        cat="reading-the-chain",
        summary="On Solana, smart contracts are programs: executable accounts that run the instructions in a transaction.",
        related=["upgrade-authority", "transactions", "dexs"],
        html="".join([
            "<p>On Solana, the usual name for a smart contract is a program. A program is an executable account. A transaction names a program and the accounts that program may use; the program then runs and, if the rules allow it, those accounts change.</p>",
            "<p>Every instruction you see on an explorer has a program id. Familiar examples include the System program (for SOL transfers and account creation), the Token program, associated-token programs, and the programs behind swaps, staking pools or NFT tools. If you do not recognize a program id, look it up before you sign.</p>",
            "<p>Reading a program means reading its deployed code and the ways it is allowed to change accounts. It also means checking whether that code can still be changed, which is the topic of %s.</p>" % A("/learn/upgrade-authority/", "upgrade authority"),
            "<p>Contract Check is our paid written review of a Solana program’s code, at a fixed price. Each report lists its scope and what it did not look at. %s.</p>" % A("/contract-check/", "See Contract Check"),
        ]),
        sources=[
            ("Solana docs, programs", "https://solana.com/docs/core/programs"),
            ("SolWhale Labs, Contract Check", "https://solwhalelabs.com/contract-check/"),
        ],
        quiz=[
            dict(q="What is a Solana program?",
                 choices=["A PDF attached to a transaction", "An executable account that runs instructions", "A kind of seed phrase"],
                 answer=1,
                 explain="Programs are executable accounts. Transactions call them with a list of accounts."),
            dict(q="Where do you see which program ran?",
                 choices=["Only in a validator log that users cannot read", "On the transaction, as the program id of each instruction", "It is never shown"],
                 answer=1,
                 explain="Each instruction names a program id. Explorers show it."),
            dict(q="What should you do if you do not recognize a program id you are about to sign for?",
                 choices=["Sign anyway if the site looks familiar", "Look the program up before you sign", "Send your seed phrase to support"],
                 answer=1,
                 explain="The program id is what will run. A familiar website is not a substitute for that check."),
            dict(q="What is Contract Check?",
                 choices=["A rating of a token’s future price", "A paid written review of a Solana program’s code, with a stated scope.", "A certificate that a program will never change"],
                 answer=1,
                 explain="It is a written review of the code, with a stated scope."),
        ],
    ))
    out.append(dict(
        slug="upgrade-authority",
        title="Upgrade authority",
        cat="reading-the-chain",
        summary="If an upgradeable program still has an upgrade authority, that authority can deploy new code. If none is set, the deployed code cannot be replaced that way.",
        related=["solana-programs", "mint-and-freeze-authority", "rug-pull-warning-signs"],
        html="".join([
            "<p>Most Solana programs are deployed through the BPF upgradeable loader. That loader keeps a program data account and, optionally, an upgrade authority. If an upgrade authority is set, the holder of that authority can deploy new executable code to the same program id.</p>",
            "<p>If the upgrade authority is empty, the program cannot be upgraded through that loader field. The code you can read today is the code that will run for that program id, unless some other, unusual mechanism is in play. Teams sometimes keep an authority on purpose so they can fix bugs; that is a fact to know, not automatically a problem, and not automatically fine either.</p>",
            "<p>This is a different field from a token’s %s. One is about program code; the other is about token supply and frozen accounts. Explorers show a program’s upgrade authority on the program account page. Check it before you treat a review of today’s code as a review of tomorrow’s code.</p>" % A("/learn/mint-and-freeze-authority/", "mint and freeze authority"),
            "<p>%s looks at published or customer-provided program code, and a report lists its scope. A written review of today’s code does not speak to a later upgrade. See also %s.</p>" % (
                A("/contract-check/", "Contract Check"),
                A("/guides/what-a-smart-contract-review-covers/", "what a smart contract review covers"),
            ),
        ]),
        sources=[
            ("Solana docs, programs", "https://solana.com/docs/core/programs"),
            ("Solana docs, deploying programs", "https://solana.com/docs/programs/deploying"),
        ],
        quiz=[
            dict(q="What can an upgrade authority do?",
                 choices=["Mint native SOL for itself", "Deploy new executable code to the same program id", "Finalize other people’s payments"],
                 answer=1,
                 explain="On an upgradeable program, the upgrade authority can replace the code at that program id."),
            dict(q="The upgrade authority is empty. What does that usually mean?",
                 choices=["The program was never used", "The program cannot be upgraded through that loader field", "The token’s mint authority is also empty"],
                 answer=1,
                 explain="No upgrade authority means that path to replace the code is closed. It is not a statement about a token mint."),
            dict(q="Is keeping an upgrade authority automatically a problem?",
                 choices=["Yes, always", "No. Some teams keep it so they can change the code; you should know that today’s code may not be tomorrow’s", "It is required by the protocol"],
                 answer=1,
                 explain="It is a fact about whether the code can change. Context matters; it is not a verdict on its own."),
            dict(q="How is upgrade authority different from mint authority?",
                 choices=["They are the same field with two names", "Upgrade authority is about program code; mint authority is about token supply", "Mint authority upgrades programs"],
                 answer=1,
                 explain="One sits on a program, the other on a token mint. Do not read them as interchangeable."),
        ],
    ))

    out.append(dict(
        slug="dexs",
        title="Decentralized exchanges on Solana",
        cat="reading-the-chain",
        summary="A decentralized exchange is a program, and its pools or order books, that swaps tokens on-chain when you sign a transaction.",
        related=["liquidity", "transactions", "spl-tokens"],
        html="".join([
            "<p>A decentralized exchange (DEX) on Solana is a program — plus the pool, vault or order-book accounts it uses — that will swap one token for another when you sign a transaction. Common designs include automated market makers, where a pool holds two sides of a pair, and on-chain order books. Raydium, Orca, Phoenix and OpenBook are examples of programs people use for this. This page does not rank them.</p>",
            "<p>A swap is an ordinary %s. You sign; the program moves tokens between your %s and the pool or book. If the transaction fails, the swap does not happen, but a %s can still be charged. Always check the mint addresses of both sides, not just the tickers in a user interface.</p>" % (
                A("/learn/transactions/", "transaction"),
                A("/learn/token-accounts/", "token accounts"),
                A("/learn/fees/", "fee"),
            ),
            "<p>The %s you are trading against sits in those pool or book accounts. A user interface can point at a thin pool, at a lookalike mint, or at a program you did not mean to call. Read the program id and the mints in the transaction before you sign.</p>" % A("/learn/liquidity/", "liquidity"),
        ]),
        sources=[
            ("Solana docs, tokens", "https://solana.com/docs/tokens"),
        ],
        quiz=[
            dict(q="What is a DEX on Solana, in the sense used here?",
                 choices=["A website that never uses a transaction", "A program, and its pools or books, that swaps tokens when you sign", "A type of seed phrase"],
                 answer=1,
                 explain="The exchange is on-chain. The website is only one way to build the transaction."),
            dict(q="A swap transaction fails. Did the swap happen?",
                 choices=["Yes, always", "No. The swap is not kept, though a fee can still be charged", "Only the first half of the swap is kept"],
                 answer=1,
                 explain="A failed transaction does not keep its account changes. The fee line can still be debited."),
            dict(q="What should you check on both sides of a swap?",
                 choices=["Only the tickers in the user interface", "The mint addresses", "Only the logo colours"],
                 answer=1,
                 explain="Tickers can be copied. The mints are the tokens you will actually move."),
            dict(q="Why does the program id in a swap transaction matter?",
                 choices=["It does not matter if the site looks familiar", "It is the program that will run the swap; a familiar interface can still point at the wrong program", "Program ids change every slot"],
                 answer=1,
                 explain="You sign for a program id. Look at that id, not only at the page that offered the swap."),
        ],
    ))

    out.append(dict(
        slug="oracles",
        title="Oracles",
        cat="reading-the-chain",
        summary="A program cannot see off-chain prices by itself. An oracle is an on-chain account that publishes data other programs then read.",
        related=["solana-programs", "dexs", "liquidity"],
        html="".join([
            "<p>A Solana program can only read accounts on the network and the instructions it is given. It cannot look up a website or a traditional exchange on its own. When a lending, trading or settlement program needs a price, it usually reads an oracle: an on-chain account (and the program that updates it) that publishes that data.</p>",
            "<p>Pyth and Switchboard are widely used oracle programs on Solana. Other programs exist too. This page does not rank them. What they share is the idea: some party or set of parties pushes data on-chain, and other programs trust that data when they allow a borrow, a liquidation or a settlement.</p>",
            "<p>If the published price is stale, thin, or can be pushed a long way with relatively little trading, a program that trusts it can be misled. That can let someone borrow or settle at a price that does not match the wider market. The lesson is to ask which oracle a program reads, how often it is updated, and what happens if the feed is missing — not to treat “has an oracle” as a conclusion.</p>",
        ]),
        sources=[
            ("Pyth Network documentation", "https://docs.pyth.network"),
            ("Switchboard documentation", "https://docs.switchboard.xyz"),
        ],
        quiz=[
            dict(q="Why do some Solana programs need an oracle?",
                 choices=["Because programs can already browse the web", "Because a program cannot see off-chain prices by itself and must read an on-chain feed", "Because oracles pay the transaction fee"],
                 answer=1,
                 explain="Programs only see on-chain accounts. An oracle is how a price or similar fact gets onto the chain."),
            dict(q="What do Pyth and Switchboard have in common, at this level of detail?",
                 choices=["They are token mints", "They are widely used oracle programs that publish data on-chain", "They replace the need to sign transactions"],
                 answer=1,
                 explain="Both are oracle programs used on Solana. Other programs then read the accounts they update."),
            dict(q="What can go wrong if a program trusts a stale or thin price feed?",
                 choices=["Nothing; oracles cannot be wrong", "The program can allow a borrow or a settlement at a price that does not match the wider market", "The user’s seed phrase is published"],
                 answer=1,
                 explain="The program will act on the number it reads. A bad or stale number can lead to a bad action."),
            dict(q="A program “has an oracle.” What have you learned?",
                 choices=["That the program cannot be misled", "Only that it reads some on-chain feed — you still need to ask which one, and how it behaves if the feed is stale or missing", "That prices are finalized"],
                 answer=1,
                 explain="Having a feed is the start of the question, not the end of it."),
        ],
    ))

    out.append(dict(
        slug="staking",
        title="Staking SOL",
        cat="reading-the-chain",
        summary="Native staking delegates SOL to a validator through a stake account. Rewards and lockups follow current protocol rules; this is not a promised yield.",
        related=["wallets", "solana-programs", "spl-tokens"],
        html="".join([
            "<p>Native staking on Solana means you delegate SOL to a validator through a stake account. The SOL is not paid to the validator as a transfer you will not see again. It stays in the stake account, reserved, while that stake is active and can be used in the validator’s voting weight.</p>",
            "<p>Activating and deactivating stake takes time. There is a warmup when you delegate and a cooldown when you undelegate, measured in epochs, before the SOL is fully available again. Rewards, lockups and any penalties follow the protocol rules in force at the time. Those rules can change. This page does not quote a rate, and nothing here is a promised yield. Read the current Solana docs before you stake.</p>",
            "<p>Liquid staking is different. In that case you usually hold a token that represents staked SOL, issued by another program. That token has its own mint, authorities and program rules, in addition to the underlying stake. Treat it as you would any other token, and read the program that issues it.</p>",
        ]),
        sources=[
            ("Solana docs, staking", "https://solana.com/docs/economics/staking"),
        ],
        quiz=[
            dict(q="In native staking, where does the staked SOL sit?",
                 choices=["It is sent to the validator as a one-way payment", "In a stake account you control, delegated to a validator", "In a random token account"],
                 answer=1,
                 explain="Native stake lives in a stake account. It is delegated, not given away as an ordinary transfer."),
            dict(q="Can you always withdraw staked SOL in the same transaction you undelegate?",
                 choices=["Yes, always", "No. There is a cooldown, measured in epochs, before the SOL is fully available again", "Only on weekends"],
                 answer=1,
                 explain="Deactivation has a cooldown. Plan for that delay."),
            dict(q="Does this page quote a staking rate?",
                 choices=["Yes, a fixed rate for 2026", "No. Rewards follow current protocol rules and are not a promised yield", "Yes, 10 percent for every validator"],
                 answer=1,
                 explain="Rates change and depend on the protocol and the validator. Read the current docs; this page does not invent a figure."),
            dict(q="What is different about liquid staking?",
                 choices=["Nothing", "You usually hold a token that represents staked SOL, with its own mint and program rules", "It uses no program at all"],
                 answer=1,
                 explain="Liquid staking tokens are tokens. They add mint, authority and program questions on top of the stake itself."),
        ],
    ))

    out.append(dict(
        slug="rug-pull-warning-signs",
        title="Rug-pull warning signs",
        cat="common-traps",
        summary="Warning signs you can read on-chain: authorities, holders and withdrawable liquidity. None alone proves a scam, and their absence is not a reason to buy.",
        related=["mint-and-freeze-authority", "liquidity", "holder-concentration"],
        html="".join([
            "<p>A “rug pull” is a loose name for a project that draws people in and then removes liquidity, dumps a concentrated supply, or otherwise leaves holders with a token they can no longer trade as they expected. The chain will not label a token that way. What you can do is read a set of facts and decide what else to look at.</p>",
            "<p>Facts that deserve a closer look include:</p>",
            "<ul><li>A %s that is still set, with no clear reason the project has given.</li>" % A("/learn/mint-and-freeze-authority/", "mint authority"),
            "<li>A freeze authority on a meme ticker that has no regulatory reason to freeze accounts.</li>",
            "<li>Very concentrated holdings in a few accounts that are not pools or exchanges. See %s.</li>" % A("/learn/holder-concentration/", "holder concentration"),
            "<li>%s that a small set of addresses can withdraw.</li>" % A("/learn/liquidity/", "Liquidity"),
            "<li>A mint created very recently, with almost no history to read.</li>",
            "<li>%s that can still be changed, or a mint that does not match the project’s own site.</li></ul>" % A("/learn/token-metadata/", "Metadata"),
            "<p>None of these alone proves a scam. A genuine project may keep a mint authority, and a token with none of these flags can still lose you money. Use the facts to decide what to inspect next, and only risk what you can afford to lose. %s will show several of these as flags, not as a verdict. For the manual steps, see %s.</p>" % (
                A("/sol-token-check/", "Token Check"),
                A("/guides/how-to-check-a-solana-token-before-buying/", "how to check a Solana token"),
            ),
        ]),
        sources=[
            ("Solana docs, create a token mint", "https://solana.com/docs/tokens/basics/create-mint"),
            ("Solana docs, getTokenLargestAccounts", "https://solana.com/docs/rpc/http/gettokenlargestaccounts"),
        ],
        quiz=[
            dict(q="A mint authority is still set. What have you learned?",
                 choices=["That the token is a scam", "That someone can still create more tokens — a fact to follow up, not a verdict", "That freeze authority is also set"],
                 answer=1,
                 explain="A set mint authority is a power someone still has. Context matters; it is not a conclusion on its own."),
            dict(q="A token has none of the warning signs on this page. Does that mean you should buy it?",
                 choices=["Yes", "No. Their absence is not a reason to buy, and the token can still lose you money", "Yes, if the logo looks familiar"],
                 answer=1,
                 explain="A clean checklist is not a recommendation. The chain also cannot speak to the future."),
            dict(q="Why is withdrawable liquidity a warning sign worth checking?",
                 choices=["Because all pools are empty", "Because a small set of addresses may be able to drain the pool", "Because liquidity cannot be read on-chain"],
                 answer=1,
                 explain="If a few addresses can withdraw the pool, they can remove the inventory a swap needs."),
            dict(q="What does a Token Check flag mean here?",
                 choices=["A verdict that you must sell", "A fact called out for attention, not a rating", "A promise about future price"],
                 answer=1,
                 explain="Flags are attention levels on facts. They are not a rating and not advice to buy or sell."),
        ],
    ))

    out.append(dict(
        slug="scams-and-drainers",
        title="Drainers and other scams",
        cat="common-traps",
        summary="A drainer gets you to sign a transaction or approval that moves your tokens to someone else. Read what you sign; never type a seed phrase to “connect.”",
        related=["approvals", "phishing", "seed-phrases"],
        html="".join([
            "<p>A drainer is a site or program whose goal is to get you to authorize a movement of your tokens. The usual path is a transaction you sign — a transfer, a swap you did not mean to make, or an %s that lets someone else transfer from your token account. Once the transaction is finalized, that movement is done.</p>" % A("/learn/approvals/", "approval (a delegate)"),
            "<p>Common setups include fake claim pages, lookalike dapp sites, “support” links in messages, and wallet pop-ups that appear after you click a link you did not seek out. The page may use the right logo and the right ticker. The program id, the destination and the mint in the transaction are what actually matter.</p>",
            "<p>Read those fields before you sign. A hardware wallet can show the destination and amount on its own screen, but only if you actually read the screen. Never type a %s or a private key to connect a wallet, to claim a token, or to reach support. A genuine payment to you does not need those secrets.</p>" % A("/learn/seed-phrases/", "seed phrase"),
            "<p>If you have already signed something you did not mean to, assume the key or the approval may be used again. Move what you still control to a new wallet whose phrase has not been shared, revoke delegates you did not intend, and stop using the old address. See also %s.</p>" % A("/learn/phishing/", "phishing"),
        ]),
        sources=[
            ("Solana docs, tokens (approve and revoke)", "https://solana.com/docs/tokens"),
        ],
        quiz=[
            dict(q="What is a drainer, in the sense used here?",
                 choices=["A tool that closes empty token accounts", "A site or program that gets you to authorize a movement of your tokens to someone else", "A kind of validator"],
                 answer=1,
                 explain="The usual path is a signed transaction or an approval, not a break of the network itself."),
            dict(q="A claim page uses a familiar logo. Is that enough to sign?",
                 choices=["Yes", "No. Read the program id, the destination and the mint in the transaction", "Yes, if it also uses the right ticker"],
                 answer=1,
                 explain="Logos and tickers are easy to copy. The transaction fields are the action you are authorizing."),
            dict(q="Should you type your seed phrase to connect a wallet or claim a token?",
                 choices=["Yes, that is the usual way to connect", "No. A genuine connect or claim does not need the phrase", "Only on a phone"],
                 answer=1,
                 explain="Connecting a wallet means signing, not typing the phrase. A claim that asks for the phrase is a trap."),
            dict(q="You think you signed a drainer transaction. What is a sound next step?",
                 choices=["Keep using the same wallet and hope it stops", "Move what you still control to a new wallet, revoke delegates you did not intend, and stop using the old address", "Send the phrase to anyone offering help in a chat"],
                 answer=1,
                 explain="The signed authority, or the leaked phrase, can be used again. A new wallet and a revoked delegate cut off further use."),
        ],
    ))

    out.append(dict(
        slug="phishing",
        title="Phishing",
        cat="common-traps",
        summary="Phishing is a lookalike site, message or pop-up that tries to get a signature, a seed phrase or a payment. Check the address bar and the mint, and slow down.",
        related=["scams-and-drainers", "seed-phrases", "usdc-on-solana"],
        html="".join([
            "<p>Phishing is an attempt to impersonate a site, a person or a tool you already trust, in order to get a signature, a seed phrase, a private key or a payment. On Solana it often looks like a copied domain, a typo in a URL, a message that claims to be support, or a pop-up that appears after a link in a chat.</p>",
            "<p>Our contact address is %s. We will never ask for a seed phrase or a private key. We will never send you a page that requires those secrets to “unlock” a report or a payment. If a message uses a different address, treat it as unrelated to us.</p>" % A("mailto:support@solwhalelabs.com", "support@solwhalelabs.com"),
            "<p>Practical checks: type or bookmark the addresses of sites you actually use; read the URL before you sign; compare a token’s %s with a source the project controls, especially for %s; and treat rush (“do this in the next minute or you lose the claim”) as a warning, not as a reason to skip the checks.</p>" % (
                A("/learn/mints/", "mint address"), A("/learn/usdc-on-solana/", "USDC"),
            ),
            "<p>Phishing and %s often work together: the message gets you to the page, and the page gets you to sign. If you are unsure, do nothing in that window, open a fresh tab from a bookmark, and continue there.</p>" % A("/learn/scams-and-drainers/", "drainers"),
        ]),
        sources=[
            ("SolWhale Labs, contact", "https://solwhalelabs.com/contact/"),
        ],
        quiz=[
            dict(q="What is phishing, in the sense used here?",
                 choices=["A kind of liquidity pool", "An attempt to impersonate a trusted site or person to get a signature, a phrase, a key or a payment", "A Solana commitment level"],
                 answer=1,
                 explain="The bait is the lookalike. The harm is the secret or the signature you then give away."),
            dict(q="What is the SolWhale Labs contact address?",
                 choices=["Any address that contains the words SolWhale and support", "support@solwhalelabs.com", "A direct message on a random chat app"],
                 answer=1,
                 explain="support@solwhalelabs.com is the contact on this site. Other addresses are not us."),
            dict(q="Will SolWhale Labs ask for your seed phrase to unlock a tool?",
                 choices=["Yes, that is the usual step", "No. We will never ask for a seed phrase or a private key", "Only for large wallets"],
                 answer=1,
                 explain="Our tools and payments do not require those secrets. A page that asks for them is not us."),
            dict(q="A message says you must claim in the next minute. How should you treat that?",
                 choices=["As a reason to skip the URL and mint checks", "As a warning, not as a reason to rush past the checks", "As proof the site is genuine"],
                 answer=1,
                 explain="Rush is a common tactic. Use it as a cue to slow down, not to skip the checks."),
        ],
    ))

    out.append(dict(
        slug="approvals",
        title="Token approvals and delegates",
        cat="common-traps",
        summary="The Token program’s Approve instruction names a delegate and an amount. That delegate can transfer up to that amount from the token account until you revoke it.",
        related=["token-accounts", "scams-and-drainers", "wallets"],
        html="".join([
            "<p>On Solana, an approval is not a standing “connect” with a website. It is a Token program instruction, Approve, that sets a delegate on a %s and a maximum amount. After that, the delegate can transfer tokens from that account, up to the approved amount, without you signing each transfer. The delegate still submits a transaction; they do not need a new signature from you for that movement.</p>" % A("/learn/token-accounts/", "token account"),
            "<p>The amount is a number on the account. A very large amount can cover the whole balance. Revoke clears the delegate. Explorers show delegates on the token account. If you see a delegate you did not intend to set, revoke it, and treat any already-signed transfer as done once it is finalized.</p>",
            "<p>Some drainers ask you to Approve a delegate. Others skip Approve and simply put a Transfer in a transaction they ask you to sign. In both cases, read the instruction type, the destination, the mint and the amount. A familiar logo on the page does not change those fields. See %s.</p>" % A("/learn/scams-and-drainers/", "drainers"),
            "<p>An explorer can show you delegates that are already set. That is a read of on-chain data. Revoking still requires a signature from the account owner.</p>",
        ]),
        sources=[
            ("Solana docs, tokens", "https://solana.com/docs/tokens"),
        ],
        quiz=[
            dict(q="What does the Token program’s Approve instruction do?",
                 choices=["It connects your seed phrase to a website", "It names a delegate and an amount on a token account", "It closes the token account"],
                 answer=1,
                 explain="Approve sets a delegate and a maximum amount. It is an on-chain account change, not a login."),
            dict(q="Once a delegate is approved, what can they do?",
                 choices=["Only view the balance", "Transfer tokens from that account, up to the approved amount, without you signing each transfer", "Change your seed phrase"],
                 answer=1,
                 explain="The delegate submits their own transaction, authorized by the approval already on the account."),
            dict(q="How do you clear a delegate?",
                 choices=["Wait one hour", "Send the Revoke instruction", "Delete the app"],
                 answer=1,
                 explain="Revoke clears the delegate on the token account. Uninstalling an app does not change the chain."),
            dict(q="Do all drainers use Approve?",
                 choices=["Yes, always", "No. Some put a Transfer in a transaction they ask you to sign, without a standing delegate", "Yes, and that is the only way tokens can move"],
                 answer=1,
                 explain="A transfer you sign yourself and a transfer by a delegate are two different paths. Read the instruction type."),
        ],
    ))

    return out


def related_html(current, by_slug):
    slugs = current.get("related") or []
    links = []
    for s in slugs:
        t = by_slug.get(s)
        if not t:
            raise SystemExit("related slug missing: %s (from %s)" % (s, current["slug"]))
        links.append("<li>%s</li>" % a("/learn/%s/" % s, t["title"]))
    if not links:
        return ""
    return (
        '<nav class="learn-related" aria-label="Related topics">\n'
        "      <h2>Related topics</h2>\n"
        "      <ul>\n        %s\n      </ul>\n    </nav>" % "\n        ".join(links)
    )


def sources_html(sources):
    if not sources:
        return ""
    items = []
    for label, url in sources:
        items.append("<li>%s: %s</li>" % (esc(label), a(url, url)))
    return (
        '<section class="learn-sources" aria-labelledby="sources-title">\n'
        '      <h2 id="sources-title">Sources</h2>\n'
        "      <ul>\n        %s\n      </ul>\n    </section>" % "\n        ".join(items)
    )


def topic_main(t, by_slug):
    path_title = t["title"]
    return """    <article class="guide wrap-narrow">
      %s
      <h1 id="guide-title">%s</h1>
      <p class="lead">%s</p>
      %s
      %s
      %s
      %s
      <p>Written by SolWhale Labs.</p>
    </article>
""" % (
        crumbs(("/", "Home"), ("/learn/", "Learn"), (None, path_title)),
        esc(t["title"]),
        esc(t["summary"]),
        t["html"],
        quiz_html(t["quiz"]),
        related_html(t, by_slug),
        sources_html(t["sources"]),
    )


def index_main(all_topics):
    by_cat = {}
    for t in all_topics:
        by_cat.setdefault(t["cat"], []).append(t)
    sections = []
    for cid, name, blurb in CATEGORIES:
        items = by_cat.get(cid) or []
        if not items:
            raise SystemExit("category empty: %s" % cid)
        cards = []
        for t in items:
            cards.append(
                '<li><a href="/learn/%s/"><h3>%s</h3><p>%s</p></a></li>'
                % (t["slug"], esc(t["title"]), esc(t["summary"]))
            )
        sections.append(
            """    <section class="section" aria-labelledby="cat-%s">
      <div class="wrap">
        <div class="sec-head">
          <h2 id="cat-%s" class="hl">%s</h2>
          <p class="side">%s</p>
        </div>
        <ul class="learn-grid">
          %s
        </ul>
      </div>
    </section>"""
            % (cid, cid, esc(name), esc(blurb), "\n          ".join(cards))
        )
    lead = (
        "Short explainers for people who use SolWhale Labs tools: wallets, tokens, "
        "on-chain facts and common traps. Each topic ends with a quick check."
    )
    return """    <section class="page-hero">
      <div class="wrap">
        %s
        <h1>Learn Solana, one topic at a time</h1>
        <p class="lead">%s</p>
      </div>
    </section>
%s
    <section class="section">
      <div class="wrap prose">
        <h2>Longer guides</h2>
        <p>Step-by-step walk-throughs also live in our %s, including how to check a token, how to check a wallet, and how to read large transfers.</p>
      </div>
    </section>
""" % (
        crumbs(("/", "Home"), (None, "Learn")),
        esc(lead),
        "\n".join(sections),
        a("/guides/", "guides"),
    )


SITEMAP_BLOCK_START = "  <!-- learn-batch1 -->"
SITEMAP_BLOCK_END = "  <!-- /learn-batch1 -->"


def update_sitemap(urls):
    path = ROOT / "sitemap.xml"
    text = path.read_text()
    block = [SITEMAP_BLOCK_START]
    for u in urls:
        block.append("  <url><loc>%s</loc><lastmod>2026-11-29</lastmod></url>" % u)
    block.append(SITEMAP_BLOCK_END)
    block_txt = "\n".join(block)
    if SITEMAP_BLOCK_START in text:
        text = re.sub(
            re.escape(SITEMAP_BLOCK_START) + r".*?" + re.escape(SITEMAP_BLOCK_END),
            block_txt,
            text,
            count=1,
            flags=re.S,
        )
    else:
        if "</urlset>" not in text:
            raise SystemExit("sitemap missing urlset")
        text = text.replace("</urlset>", block_txt + "\n</urlset>")
    path.write_text(text)


def validate(all_topics):
    slugs = [t["slug"] for t in all_topics]
    if len(slugs) != len(set(slugs)):
        raise SystemExit("duplicate slug")
    cat_ids = {c[0] for c in CATEGORIES}
    for t in all_topics:
        if t["cat"] not in cat_ids:
            raise SystemExit("bad cat: %s" % t["slug"])
        nq = len(t["quiz"])
        if not (3 <= nq <= 5):
            raise SystemExit("quiz count %d for %s" % (nq, t["slug"]))
        # slugs must not equal a category id (FORMAT.md)
        if t["slug"] in cat_ids:
            raise SystemExit("slug clashes with category: %s" % t["slug"])


def main():
    all_topics = topics()
    validate(all_topics)
    by_slug = {t["slug"]: t for t in all_topics}
    for s in META_TITLES:
        if s not in by_slug:
            raise SystemExit("META_TITLES slug missing: %s" % s)
    for s, mt in META_TITLES.items():
        if len(mt + " | SolWhale Labs") > 60:
            raise SystemExit("META_TITLES too long: %s" % s)

    learn = ROOT / "learn"
    if learn.exists():
        for p in learn.rglob("index.html"):
            p.unlink()
    (learn).mkdir(exist_ok=True)

    index_html = page(
        "Learn Solana: short topics and quick checks | SolWhale Labs",
        "Short explainers on Solana wallets, tokens, fees, programs and common traps, each with a quick check. Written by SolWhale Labs.",
        "/learn/",
        index_main(all_topics),
        [],
        og="website",
    )
    (learn / "index.html").write_text(index_html)

    urls = [SITE + "/learn/"]
    for t in all_topics:
        d = learn / t["slug"]
        d.mkdir(exist_ok=True)
        path = "/learn/%s/" % t["slug"]
        title = "%s | SolWhale Labs" % META_TITLES.get(t["slug"], t["title"])
        html_out = page(title, t["summary"], path, topic_main(t, by_slug), ["/assets/learn-quiz.js"], name=t["title"])
        (d / "index.html").write_text(html_out)
        urls.append(SITE + path)

    update_sitemap(urls)
    print("wrote %d topic pages plus /learn/ index" % len(all_topics))
    for t in all_topics:
        print("  %s\t%s\t%s" % (t["cat"], t["slug"], t["title"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
