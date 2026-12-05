"""Analyse syntaxique SQLGlot avec garde-fous et localisation.

Le SQL n'est jamais exécuté : il est uniquement tokenisé et analysé.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Iterable

import sqlglot
from sqlglot import exp
from sqlglot.errors import ParseError, TokenError
from sqlglot.tokens import Token, TokenType

from app.config import Settings
from app.i18n import DEFAULT_LOCALE, current_locale, t, use_locale
from app.models.ir import Diagnostic, Severity, Span
from app.parser.dialects import DIALECT_IDS


def _types(*names: str) -> set[TokenType]:
    return {getattr(TokenType, n) for n in names if hasattr(TokenType, n)}


_GLUE_BACK = _types("NOT", "EXISTS", "CASE", "WHEN", "INTERVAL", "DATE", "TIMESTAMP")
_GLUE_BACK_QUERY = _types("SELECT", "DISTINCT", "L_PAREN")
_GLUE_FORWARD = _types("END", "TRUE", "FALSE", "NULL", "IS", "STAR", "ASC", "DESC")
_UNLOCATED_LITERALS = _types("TRUE", "FALSE", "NULL", "NOT")
_OPERATORS = _types("EQ", "NEQ", "IS", "NOT")


class AnalysisRejected(Exception):
    """Entrée refusée avant ou pendant l'analyse ; porte des diagnostics."""

    def __init__(self, diagnostics: list[Diagnostic]):
        super().__init__(diagnostics[0].message if diagnostics else "rejected")
        self.diagnostics = diagnostics


@dataclass
class ParsedSql:
    sql: str
    dialect: str
    statements: list[exp.Expression]
    tokens: list[Token]
    locator: "Locator"


class Locator:
    """Convertit les positions SQLGlot (indices Python, fin incluse) en Span UTF-16 (fin exclue)."""

    def __init__(self, sql: str, tokens: list[Token]):
        self.sql = sql
        self.tokens = tokens
        self._by_start = {t.start: i for i, t in enumerate(tokens)}
        self._by_end = {t.end: i for i, t in enumerate(tokens)}
        # Table de conversion vers UTF-16 seulement si nécessaire.
        self._utf16: list[int] | None = None
        if any(ord(ch) > 0xFFFF for ch in sql):
            acc = 0
            table = []
            for ch in sql:
                table.append(acc)
                acc += 2 if ord(ch) > 0xFFFF else 1
            table.append(acc)
            self._utf16 = table

    def _u16(self, index: int) -> int:
        if self._utf16 is None:
            return index
        return self._utf16[min(index, len(self._utf16) - 1)]

    def raw_bounds(self, *expressions: exp.Expression | None) -> tuple[int, int] | None:
        """Bornes (début, fin incluse) couvrant toutes les positions connues des expressions."""
        start: int | None = None
        end: int | None = None
        for e in expressions:
            if e is None:
                continue
            for node in e.walk():
                meta = node.meta if node.meta else None
                if not meta or "start" not in meta:
                    continue
                s, t = meta["start"], meta["end"]
                start = s if start is None else min(start, s)
                end = t if end is None else max(end, t)
        if start is None or end is None:
            return None
        return start, end

    def _balance(self, start_idx: int, end_idx: int) -> tuple[int, int]:
        """Étend l'intervalle de jetons jusqu'à équilibrer les parenthèses."""
        depth = 0
        for tok in self.tokens[start_idx : end_idx + 1]:
            if tok.token_type == TokenType.L_PAREN:
                depth += 1
            elif tok.token_type == TokenType.R_PAREN:
                depth -= 1
        while depth > 0 and end_idx + 1 < len(self.tokens):
            end_idx += 1
            tt = self.tokens[end_idx].token_type
            if tt == TokenType.L_PAREN:
                depth += 1
            elif tt == TokenType.R_PAREN:
                depth -= 1
        while depth < 0 and start_idx > 0:
            start_idx -= 1
            tt = self.tokens[start_idx].token_type
            if tt == TokenType.R_PAREN:
                depth -= 1
            elif tt == TokenType.L_PAREN:
                depth += 1
        return start_idx, end_idx

    def span(
        self,
        *expressions: exp.Expression | None,
        leading: Iterable[TokenType] = (),
        trailing: Iterable[TokenType] = (),
    ) -> Span | None:
        bounds = self.raw_bounds(*expressions)
        if bounds is None:
            return None
        start, end = bounds
        start_idx = self._by_start.get(start)
        end_idx = self._by_end.get(end)
        if start_idx is None or end_idx is None:
            return None
        has_query = any(isinstance(n, (exp.Query, exp.Subquery)) for e in expressions if e is not None
                        for n in e.walk())
        back = _GLUE_BACK | (_GLUE_BACK_QUERY if has_query else set())
        # SQLGlot ne localise pas les mots-clés (CASE, END, TRUE, NULL…) ni la parenthèse fermante :
        # on étend l'intervalle sur ces jetons, puis on rééquilibre les parenthèses.
        for _ in range(4):
            start_idx, end_idx = self._balance(start_idx, end_idx)
            moved = False
            while start_idx > 0 and self.tokens[start_idx - 1].token_type in back:
                start_idx -= 1
                moved = True
            while end_idx + 1 < len(self.tokens):
                nxt = self.tokens[end_idx + 1].token_type
                after = self.tokens[end_idx + 2].token_type if end_idx + 2 < len(self.tokens) else None
                if nxt in _GLUE_FORWARD or (nxt in _OPERATORS and after in _UNLOCATED_LITERALS):
                    end_idx += 1
                    moved = True
                else:
                    break
            if not moved:
                break
        start_idx, end_idx = self._balance(start_idx, end_idx)
        lead = set(leading)
        while start_idx > 0 and self.tokens[start_idx - 1].token_type in lead:
            start_idx -= 1
        trail = set(trailing)
        while end_idx + 1 < len(self.tokens) and self.tokens[end_idx + 1].token_type in trail:
            end_idx += 1
        return Span(start=self._u16(self.tokens[start_idx].start), end=self._u16(self.tokens[end_idx].end + 1))

    def span_from_line_col(self, line: int, col: int, length: int) -> Span | None:
        """Erreurs SQLGlot : ligne (1-based) et colonne de fin (1-based)."""
        if line < 1:
            return None
        lines = self.sql.split("\n")
        if line > len(lines):
            return None
        offset = sum(len(l) + 1 for l in lines[: line - 1])
        end = offset + max(col, 0)
        start = max(offset, end - max(length, 1))
        end = min(end, len(self.sql))
        if start >= end:
            end = min(start + 1, len(self.sql))
        return Span(start=self._u16(start), end=self._u16(end))


_TRANSLATIONS = [
    (re.compile(r"^Expecting (.+)$"), r"« \1 » attendu"),
    (re.compile(r"^Expected table name but got (?:<Token token_type: TokenType\.(\w+)).*$"), r"nom de table attendu, « \1 » trouvé"),
    (re.compile(r"^Invalid expression / Unexpected token.*$"), "expression invalide ou jeton inattendu"),
    (re.compile(r"^Required keyword: '(\w+)' missing for (.+)$"), r"mot-clé « \1 » manquant"),
]


def _translate(message: str) -> str:
    """Traduit en français les messages SQLGlot les plus courants ; les autres sont conservés tels quels."""
    if current_locale() != "fr":
        return message
    for pattern, replacement in _TRANSLATIONS:
        if pattern.match(message):
            return pattern.sub(replacement, message)
    return message


def _err(code: str, message: str, span: Span | None = None) -> Diagnostic:
    return Diagnostic(code=code, severity=Severity.ERROR, message=message, span=span)


def _ast_depth(root: exp.Expression) -> int:
    best = 0
    stack: list[tuple[exp.Expression, int]] = [(root, 1)]
    while stack:
        node, depth = stack.pop()
        best = max(best, depth)
        for child in node.iter_expressions():
            stack.append((child, depth + 1))
    return best


def parse_sql(sql: str, dialect: str, settings: Settings) -> ParsedSql:
    if dialect not in DIALECT_IDS:
        raise AnalysisRejected([_err("DIALECT_UNKNOWN", t(f"Dialecte inconnu : {dialect}", f"Unknown dialect: {dialect}"))])
    if len(sql.encode("utf-8")) > settings.max_sql_bytes:
        raise AnalysisRejected(
            [_err("SQL_TOO_LARGE", t(f"La requête dépasse la taille maximale ({settings.max_sql_bytes} octets).",
                                    f"The query exceeds the maximum size ({settings.max_sql_bytes} bytes)."))]
        )
    if not sql.strip():
        raise AnalysisRejected([Diagnostic(code="SQL_EMPTY", severity=Severity.INFO, message=t("Aucune requête à analyser.", "No query to analyze."))])

    dialect_obj = sqlglot.Dialect.get_or_raise(dialect)
    try:
        tokens = dialect_obj.tokenize(sql)
    except TokenError as e:
        raise AnalysisRejected([_err("SQL_TOKEN_ERROR", t(f"Erreur lexicale : {e}", f"Lexical error: {e}"))]) from None

    locator = Locator(sql, tokens)
    if len(tokens) > settings.max_tokens:
        raise AnalysisRejected([_err("SQL_TOO_COMPLEX", t(f"La requête dépasse le nombre maximal de jetons ({settings.max_tokens}).",
                                                         f"The query exceeds the maximum number of tokens ({settings.max_tokens})."))])

    depth = 0
    for tok in tokens:
        if tok.token_type == TokenType.L_PAREN:
            depth += 1
            if depth > settings.max_nesting_depth:
                raise AnalysisRejected(
                    [
                        _err(
                            "SQL_TOO_DEEP",
                            t(f"Imbrication de parenthèses trop profonde (maximum {settings.max_nesting_depth}).",
                              f"Parentheses nested too deeply (maximum {settings.max_nesting_depth})."),
                            locator.span_from_line_col(tok.line, tok.col, 1),
                        )
                    ]
                )
        elif tok.token_type == TokenType.R_PAREN:
            depth -= 1

    try:
        statements = [s for s in dialect_obj.parser().parse(tokens, sql) if s is not None]
    except ParseError as e:
        diags = []
        for detail in e.errors[:5]:
            highlight = detail.get("highlight") or ""
            span = locator.span_from_line_col(detail.get("line") or 0, detail.get("col") or 0, len(highlight))
            description = _translate(detail.get("description") or str(e))
            near = t(f" (près de « {highlight} », ligne {detail.get('line')})",
                     f" (near “{highlight}”, line {detail.get('line')})") if highlight else ""
            diags.append(_err("SQL_SYNTAX_ERROR", t(f"Erreur de syntaxe : {description}{near}", f"Syntax error: {description}{near}"), span))
        raise AnalysisRejected(diags or [_err("SQL_SYNTAX_ERROR", t(f"Erreur de syntaxe : {e}", f"Syntax error: {e}"))]) from None
    except RecursionError:
        raise AnalysisRejected([_err("SQL_TOO_DEEP", t("Requête trop profondément imbriquée.", "Query nested too deeply."))]) from None

    for statement in statements:
        if _ast_depth(statement) > settings.max_ast_depth:
            raise AnalysisRejected([_err("SQL_TOO_DEEP", t(f"Arbre syntaxique trop profond (maximum {settings.max_ast_depth}).",
                                                         f"Syntax tree too deep (maximum {settings.max_ast_depth})."))])

    if not statements:
        raise AnalysisRejected([Diagnostic(code="SQL_EMPTY", severity=Severity.INFO, message=t("Aucune instruction SQL trouvée.", "No SQL statement found."))])

    return ParsedSql(sql=sql, dialect=dialect, statements=statements, tokens=tokens, locator=locator)


def format_sql(sql: str, dialect: str, settings: Settings, locale: str = DEFAULT_LOCALE) -> str:
    with use_locale(locale):
        parsed = parse_sql(sql, dialect, settings)
    return ";\n\n".join(s.sql(dialect=dialect, pretty=True) for s in parsed.statements) + ";\n"
