"""Localisation of user-facing messages (English and French).

The locale is carried by a context variable for the duration of one analysis, so the
builder and the business phrases do not need to pass it around. Each message is written
inline in both languages with ``t(french, english)``.
"""

from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from typing import Literal

Locale = Literal["en", "fr"]
DEFAULT_LOCALE: Locale = "en"

_current: ContextVar[str] = ContextVar("stm_locale", default=DEFAULT_LOCALE)


def current_locale() -> str:
    return _current.get()


@contextmanager
def use_locale(locale: str) -> Iterator[None]:
    token = _current.set(locale if locale in ("en", "fr") else DEFAULT_LOCALE)
    try:
        yield
    finally:
        _current.reset(token)


def t(fr: str, en: str) -> str:
    """Returns the message in the current locale."""
    return fr if _current.get() == "fr" else en


def q(text: str) -> str:
    """Quotes a fragment with the typography of the current locale."""
    return f"« {text} »" if _current.get() == "fr" else f"“{text}”"
