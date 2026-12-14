"""Leak checks for personal identifiers, by sha256 hash only.

The identifiers themselves are not stored in this repository, whole or in parts. Each rule holds the
length of an identifier and the sha256 of its lower-case form. A text is checked by hashing every
window of that length (case-insensitive). Rules marked as whole words only match at word boundaries,
as the earlier regex did.
"""
import hashlib
import re

# (length, sha256 of the lower-case identifier, whole_word_only)
RULES = {
    "name_first": (6, "7ee8118150e0ce023742beba6f10bf23aabbf0bc2c182f36fd1a6753cd21b4c6", False),
    "name_last": (4, "96b8f576c788b75e59186bb3948b3755ec8a75670b7a168820ffb4ab8e95347a", True),
    "mail_prefix": (7, "e58e1e98091039e98e0f7b98ef0c54e5fc24a728072883052837f72c4a01c476", False),
    "old_handle": (7, "24900842a277d48776e47e3767e89bedc8e96fc40d27c6300cca099e6784245c", False),
    "old_address": (8, "498c5a1a266eebcb15be24e344cb07d81a07037db4d61d0efbf309ac49cbdad4", False),
    "bot_name": (7, "6cb784e0f985cba22d0642283892ad0f90dcd48385524de0dec0f51624456a43", False),
    "box_workspace": (10, "c52ddf65534b7b46035084358ab7902be4bfef220bdb503ac7039cc861905b05", False),
    "box_home": (9, "35b7682ae0a8d274586942d807c1d36220944ad791903f0728d4723557e91db9", False),
}

ALL = tuple(RULES)
NAMES = ("name_first", "name_last", "mail_prefix", "old_handle", "old_address", "bot_name")


def _h(s):
    return hashlib.sha256(s.encode("utf-8")).hexdigest()


def _is_word(ch):
    return ch.isalnum() or ch == "_"


def found(text, rules=ALL):
    """Return the names of the rules whose identifier occurs in text (never the identifier)."""
    low = text.lower()
    hits = []
    for name in rules:
        n, digest, whole = RULES[name]
        for i in range(0, len(low) - n + 1):
            if _h(low[i:i + n]) != digest:
                continue
            if whole:
                before = low[i - 1] if i > 0 else ""
                after = low[i + n] if i + n < len(low) else ""
                if (before and _is_word(before)) or (after and _is_word(after)):
                    continue
            hits.append(name)
            break
    return hits


class NameCheck:
    """Drop-in for the earlier NAMES regex: search() is truthy when a personal identifier occurs."""

    def search(self, text):
        hits = found(text, NAMES)
        return hits or None


def check_hashes():
    for name, (n, digest, _) in RULES.items():
        if not re.fullmatch(r"[0-9a-f]{64}", digest) or n <= 0:
            raise ValueError("bad rule " + name)
