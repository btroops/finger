#!/usr/bin/env python3
"""Build the user-facing Chinese DOCX guide from docs/input-authoring-guide.md.

The Markdown file is the single source of truth. This script supports only the
small Markdown subset used by that guide: headings, paragraphs, blockquotes,
bullet/ordered lists, pipe tables, fenced code blocks and page-break comments.

Usage:
    python build_input_guide_docx.py [input.md] [output.docx]
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK, WD_LINE_SPACING
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

# ---------------------------------------------------------------------------
# Palette / fonts
# ---------------------------------------------------------------------------

NAVY = RGBColor(0x1F, 0x38, 0x64)
BLUE = RGBColor(0x2E, 0x54, 0x96)
INK = RGBColor(0x26, 0x26, 0x26)
GRAY = RGBColor(0x6B, 0x72, 0x80)
LIGHT_GRAY = RGBColor(0x8A, 0x92, 0x9E)
CODE = RGBColor(0xA3, 0x3A, 0x2A)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)

BODY_EA = "微软雅黑"
BODY_LATIN = "Calibri"
MONO = "Consolas"

PAGE_BREAK = "<!-- pagebreak -->"

# ---------------------------------------------------------------------------
# Low-level XML helpers
# ---------------------------------------------------------------------------

PPR_ORDER = [
    "pStyle", "keepNext", "keepLines", "pageBreakBefore", "framePr",
    "widowControl", "numPr", "suppressLineNumbers", "pBdr", "shd", "tabs",
    "suppressAutoHyphens", "kinsoku", "wordWrap", "overflowPunct",
    "topLinePunct", "autoSpaceDE", "autoSpaceDN", "bidi", "adjustRightInd",
    "snapToGrid", "spacing", "ind", "contextualSpacing", "mirrorIndents",
    "suppressOverlap", "jc", "textDirection", "textAlignment",
    "textboxTightWrap", "outlineLvl", "divId", "cnfStyle", "rPr", "sectPr",
    "pPrChange",
]

RPR_ORDER = [
    "rStyle", "rFonts", "b", "bCs", "i", "iCs", "caps", "smallCaps", "strike",
    "dstrike", "outline", "shadow", "emboss", "imprint", "noProof",
    "snapToGrid", "vanish", "webHidden", "color", "spacing", "w", "kern",
    "position", "sz", "szCs", "highlight", "u", "effect", "bdr", "shd",
    "fitText", "vertAlign", "rtl", "cs", "em", "lang", "eastAsianLayout",
    "specVanish", "oMath",
]

TRPR_ORDER = [
    "cnfStyle", "divId", "gridBefore", "gridAfter", "wBefore", "wAfter",
    "cantSplit", "trHeight", "tblHeader", "tblCellSpacing", "jc", "hidden",
]


def insert_ordered(parent, element, order: list[str]):
    tag = element.tag.split("}")[-1]
    index = order.index(tag) if tag in order else len(order)
    for child in list(parent):
        child_tag = child.tag.split("}")[-1]
        child_index = order.index(child_tag) if child_tag in order else len(order)
        if child_index > index:
            child.addprevious(element)
            return element
    parent.append(element)
    return element


def set_run_font(run, latin=BODY_LATIN, east_asia=BODY_EA, size=None,
                 bold=None, italic=None, color=None):
    run.font.name = latin
    rpr = run._r.get_or_add_rPr()
    rfonts = rpr.find(qn("w:rFonts"))
    if rfonts is None:
        rfonts = OxmlElement("w:rFonts")
        insert_ordered(rpr, rfonts, RPR_ORDER)
    rfonts.set(qn("w:ascii"), latin)
    rfonts.set(qn("w:hAnsi"), latin)
    rfonts.set(qn("w:eastAsia"), east_asia)
    rfonts.set(qn("w:cs"), latin)
    if size is not None:
        run.font.size = Pt(size)
    if bold is not None:
        run.font.bold = bold
    if italic is not None:
        run.font.italic = italic
    if color is not None:
        run.font.color.rgb = color


def preserve_space(run, text: str):
    if text != text.strip() or "  " in text:
        for node in run._r.findall(qn("w:t")):
            node.set(qn("xml:space"), "preserve")


def shade_run(run, fill: str):
    rpr = run._r.get_or_add_rPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), fill)
    insert_ordered(rpr, shd, RPR_ORDER)


def shade_paragraph(paragraph, fill: str):
    ppr = paragraph._p.get_or_add_pPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), fill)
    insert_ordered(ppr, shd, PPR_ORDER)


def paragraph_borders(paragraph, **edges):
    """edges: bottom=(color, size, space), left=..., etc."""
    ppr = paragraph._p.get_or_add_pPr()
    pbdr = ppr.find(qn("w:pBdr"))
    if pbdr is None:
        pbdr = OxmlElement("w:pBdr")
        insert_ordered(ppr, pbdr, PPR_ORDER)
    for edge, value in edges.items():
        color, size, space = value
        el = OxmlElement(f"w:{edge}")
        el.set(qn("w:val"), "single")
        el.set(qn("w:sz"), str(size))
        el.set(qn("w:space"), str(space))
        el.set(qn("w:color"), color)
        pbdr.append(el)


def shade_cell(cell, fill: str):
    tcpr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), fill)
    tcpr.append(shd)


def cell_margins(table, top=60, bottom=60, left=100, right=100):
    tblpr = table._tbl.tblPr
    mar = OxmlElement("w:tblCellMar")
    for edge, value in (("top", top), ("left", left), ("bottom", bottom), ("right", right)):
        el = OxmlElement(f"w:{edge}")
        el.set(qn("w:w"), str(value))
        el.set(qn("w:type"), "dxa")
        mar.append(el)
    tblpr.append(mar)


def table_borders(table, color="D0D7E2", size=4):
    tblpr = table._tbl.tblPr
    borders = OxmlElement("w:tblBorders")
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        el = OxmlElement(f"w:{edge}")
        el.set(qn("w:val"), "single")
        el.set(qn("w:sz"), str(size))
        el.set(qn("w:space"), "0")
        el.set(qn("w:color"), color)
        borders.append(el)
    tblpr.append(borders)


def table_width_percent(table, pct=5000):
    tblpr = table._tbl.tblPr
    existing = tblpr.find(qn("w:tblW"))
    if existing is not None:
        tblpr.remove(existing)
    width = OxmlElement("w:tblW")
    width.set(qn("w:type"), "pct")
    width.set(qn("w:w"), str(pct))
    tblpr.append(width)


def repeat_header(row):
    trpr = row._tr.get_or_add_trPr()
    header = OxmlElement("w:tblHeader")
    trpr.append(header)


def cant_split(row):
    trpr = row._tr.get_or_add_trPr()
    el = OxmlElement("w:cantSplit")
    insert_ordered(trpr, el, TRPR_ORDER)


def add_field(paragraph, instruction: str, placeholder: str = "1"):
    begin = OxmlElement("w:fldChar")
    begin.set(qn("w:fldCharType"), "begin")
    instr = OxmlElement("w:instrText")
    instr.set(qn("xml:space"), "preserve")
    instr.text = instruction
    separate = OxmlElement("w:fldChar")
    separate.set(qn("w:fldCharType"), "separate")
    end = OxmlElement("w:fldChar")
    end.set(qn("w:fldCharType"), "end")

    opening = paragraph.add_run()
    for node in (begin, instr, separate):
        opening._r.append(node)
    paragraph.add_run(placeholder)
    closing = paragraph.add_run()
    closing._r.append(end)
    return opening


# ---------------------------------------------------------------------------
# Inline Markdown
# ---------------------------------------------------------------------------

TOKEN_RE = re.compile(r"(\*\*.+?\*\*|`[^`]*`|\[[^\]]*\]\([^)]*\))")


def unescape(text: str) -> str:
    return re.sub(r"\\([\\`*_{}\[\]()#+\-.!|>~])", r"\1", text)


def add_inline(paragraph, text: str, size=10.5, color=INK, bold=False,
               italic=False):
    for token in TOKEN_RE.split(text):
        if not token:
            continue
        if token.startswith("**") and token.endswith("**") and len(token) > 4:
            add_inline(paragraph, token[2:-2], size=size, color=color,
                       bold=True, italic=italic)
        elif token.startswith("`") and token.endswith("`") and len(token) >= 2:
            run = paragraph.add_run(token[1:-1])
            set_run_font(run, MONO, BODY_EA, size - 1.0, False, False, CODE)
            shade_run(run, "F4F1EC")
        elif token.startswith("[") and "](" in token and token.endswith(")"):
            label = token[1:token.index("](")]
            add_inline(paragraph, label, size=size, color=color, bold=bold,
                       italic=italic)
        else:
            run = paragraph.add_run(unescape(token))
            set_run_font(run, BODY_LATIN, BODY_EA, size, bold, italic, color)
            preserve_space(run, unescape(token))


def add_labeled_paragraph(paragraph, text: str, size=10.5, color=INK):
    """Bold the part before the first full-width colon, when present."""
    match = re.match(r"^([^：]{2,12}：)(.*)$", text)
    if match:
        run = paragraph.add_run(match.group(1))
        set_run_font(run, BODY_LATIN, BODY_EA, size, True, False, color)
        add_inline(paragraph, match.group(2), size=size, color=color)
    else:
        add_inline(paragraph, text, size=size, color=color)


# ---------------------------------------------------------------------------
# Markdown parsing
# ---------------------------------------------------------------------------

FENCE_RE = re.compile(r"^(`{3,})\s*([A-Za-z0-9_+#.\-]*)\s*$")
HEADING_RE = re.compile(r"^(#{1,6})\s+(.*)$")
BULLET_RE = re.compile(r"^(\s*)- (.*)$")
ORDERED_RE = re.compile(r"^(\s*)(\d+)\. (.*)$")
CHECK_RE = re.compile(r"^\[( |x|X)\] (.*)$")


class Block:
    def __init__(self, kind, **kwargs):
        self.kind = kind
        self.__dict__.update(kwargs)


def split_row(line: str) -> list[str]:
    protected = line.replace("\\|", "\x00")
    body = protected.strip()
    if body.startswith("|"):
        body = body[1:]
    if body.endswith("|"):
        body = body[:-1]
    return [cell.replace("\x00", "|").strip() for cell in body.split("|")]


def is_separator_row(line: str) -> bool:
    cells = split_row(line)
    return bool(cells) and all(re.fullmatch(r":?-{3,}:?", cell) for cell in cells)


def parse_markdown(text: str) -> list[Block]:
    lines = text.split("\n")
    blocks: list[Block] = []
    i = 0
    while i < len(lines):
        raw = lines[i]
        line = raw.rstrip()
        stripped = line.strip()

        if not stripped:
            i += 1
            continue

        if stripped == PAGE_BREAK:
            blocks.append(Block("pagebreak"))
            i += 1
            continue

        if stripped.startswith("<!--") and stripped.endswith("-->"):
            i += 1
            continue

        fence = FENCE_RE.match(line)
        if fence:
            ticks = fence.group(1)
            lang = fence.group(2)
            code_lines = []
            i += 1
            closing = re.compile(r"^`{" + str(len(ticks)) + r",}\s*$")
            while i < len(lines) and not closing.match(lines[i].rstrip()):
                code_lines.append(lines[i].rstrip("\n"))
                i += 1
            if i < len(lines):
                i += 1
            while code_lines and not code_lines[-1].strip():
                code_lines.pop()
            blocks.append(Block("code", lang=lang, lines=code_lines))
            continue

        heading = HEADING_RE.match(line)
        if heading:
            blocks.append(Block("heading", level=len(heading.group(1)),
                                text=heading.group(2).strip()))
            i += 1
            continue

        if re.fullmatch(r"(-{3,}|\*{3,}|_{3,})", stripped):
            blocks.append(Block("hr"))
            i += 1
            continue

        if stripped.startswith("|") and i + 1 < len(lines) and is_separator_row(lines[i + 1]):
            rows = [split_row(line)]
            i += 2
            while i < len(lines) and lines[i].strip().startswith("|"):
                rows.append(split_row(lines[i]))
                i += 1
            blocks.append(Block("table", rows=rows))
            continue

        if stripped.startswith(">"):
            quote_lines = []
            while i < len(lines) and lines[i].strip().startswith(">"):
                quote_lines.append(lines[i].strip()[1:].strip())
                i += 1
            blocks.append(Block("quote", text=" ".join(q for q in quote_lines if q)))
            continue

        bullet = BULLET_RE.match(line)
        if bullet:
            level = len(bullet.group(1)) // 2
            body = bullet.group(2).strip()
            check = CHECK_RE.match(body)
            if check:
                blocks.append(Block("check", text=check.group(2), level=level))
            else:
                blocks.append(Block("bullet", text=body, level=level))
            i += 1
            continue

        ordered = ORDERED_RE.match(line)
        if ordered:
            blocks.append(Block("ordered", number=ordered.group(2),
                                text=ordered.group(3).strip(),
                                level=len(ordered.group(1)) // 2))
            i += 1
            continue

        # Paragraph: collect until a block-level construct or blank line.
        paragraph_lines = [stripped]
        i += 1
        while i < len(lines):
            nxt = lines[i].rstrip()
            nxt_stripped = nxt.strip()
            if not nxt_stripped:
                break
            if (FENCE_RE.match(nxt) or HEADING_RE.match(nxt)
                    or nxt_stripped.startswith(">")
                    or BULLET_RE.match(nxt) or ORDERED_RE.match(nxt)
                    or BULLET_RE.match(nxt) or nxt_stripped.startswith("|")
                    or nxt_stripped == PAGE_BREAK
                    or re.fullmatch(r"(-{3,}|\*{3,}|_{3,})", nxt_stripped)):
                break
            paragraph_lines.append(nxt_stripped)
            i += 1
        blocks.append(Block("para", text=" ".join(paragraph_lines)))

    return blocks


# ---------------------------------------------------------------------------
# DOCX rendering
# ---------------------------------------------------------------------------

def configure_styles(document: Document):
    normal = document.styles["Normal"]
    normal.font.name = BODY_LATIN
    normal.font.size = Pt(10.5)
    normal.font.color.rgb = INK
    rpr = normal.element.get_or_add_rPr()
    rfonts = rpr.find(qn("w:rFonts"))
    if rfonts is None:
        rfonts = OxmlElement("w:rFonts")
        rpr.append(rfonts)
    for key in ("w:ascii", "w:hAnsi", "w:cs"):
        rfonts.set(qn(key), BODY_LATIN)
    rfonts.set(qn("w:eastAsia"), BODY_EA)
    normal.paragraph_format.line_spacing = 1.35
    normal.paragraph_format.space_after = Pt(6)

    heading_specs = {
        "Heading 1": (24, NAVY, 20, 10),
        "Heading 2": (16, NAVY, 18, 7),
        "Heading 3": (12.5, BLUE, 12, 4),
        "Heading 4": (11, INK, 8, 3),
    }
    for name, (size, color, before, after) in heading_specs.items():
        style = document.styles[name]
        style.font.name = BODY_LATIN
        style.font.size = Pt(size)
        style.font.bold = True
        style.font.color.rgb = color
        style.font.italic = False
        rpr = style.element.get_or_add_rPr()
        rfonts = rpr.find(qn("w:rFonts"))
        if rfonts is None:
            rfonts = OxmlElement("w:rFonts")
            rpr.append(rfonts)
        for key in ("w:ascii", "w:hAnsi", "w:cs"):
            rfonts.set(qn(key), BODY_LATIN)
        rfonts.set(qn("w:eastAsia"), BODY_EA)
        fmt = style.paragraph_format
        fmt.space_before = Pt(before)
        fmt.space_after = Pt(after)
        fmt.keep_with_next = True
        fmt.line_spacing = 1.15


def setup_page(document: Document):
    section = document.sections[0]
    section.page_width = Cm(21.0)
    section.page_height = Cm(29.7)
    section.top_margin = Cm(2.0)
    section.bottom_margin = Cm(2.0)
    section.left_margin = Cm(2.1)
    section.right_margin = Cm(2.1)
    section.header_distance = Cm(1.0)
    section.footer_distance = Cm(1.0)
    section.different_first_page_header_footer = True

    header = section.header.paragraphs[0]
    header.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    run = header.add_run("Finger 输入材料编写规范 · 用户版 v1.0")
    set_run_font(run, BODY_LATIN, BODY_EA, 8, False, False, LIGHT_GRAY)
    paragraph_borders(header, bottom=("D0D7E2", 4, 4))

    footer = section.footer.paragraphs[0]
    footer.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = footer.add_run("第 ")
    set_run_font(run, BODY_LATIN, BODY_EA, 8, False, False, LIGHT_GRAY)
    add_field(footer, "PAGE")
    run = footer.add_run(" 页 / 共 ")
    set_run_font(run, BODY_LATIN, BODY_EA, 8, False, False, LIGHT_GRAY)
    add_field(footer, "NUMPAGES")
    run = footer.add_run(" 页")
    set_run_font(run, BODY_LATIN, BODY_EA, 8, False, False, LIGHT_GRAY)
    for run in footer.runs:
        if run.text:
            set_run_font(run, BODY_LATIN, BODY_EA, 8, False, False, LIGHT_GRAY)


def add_cover(document: Document, title: str, subtitle: str,
              audience: str, companion: str, principle: str):
    for _ in range(10):
        spacer = document.add_paragraph()
        spacer.paragraph_format.space_after = Pt(0)
        spacer.paragraph_format.line_spacing = 1.0

    kicker = document.add_paragraph()
    kicker.paragraph_format.space_after = Pt(18)
    run = kicker.add_run("F I N G E R   ·   英 文 打 字 练 习")
    set_run_font(run, BODY_LATIN, BODY_EA, 9, True, False, BLUE)

    title_paragraph = document.add_paragraph()
    title_paragraph.paragraph_format.space_after = Pt(10)
    title_paragraph.paragraph_format.line_spacing = 1.1
    run = title_paragraph.add_run(title)
    set_run_font(run, BODY_LATIN, BODY_EA, 30, True, False, NAVY)

    subtitle_paragraph = document.add_paragraph()
    subtitle_paragraph.paragraph_format.space_after = Pt(6)
    run = subtitle_paragraph.add_run(subtitle)
    set_run_font(run, BODY_LATIN, BODY_EA, 12, False, False, GRAY)

    rule = document.add_paragraph()
    rule.paragraph_format.space_before = Pt(4)
    rule.paragraph_format.space_after = Pt(26)
    paragraph_borders(rule, bottom=("2E5496", 16, 1))

    for text in (audience, companion):
        paragraph = document.add_paragraph()
        paragraph.paragraph_format.space_after = Pt(7)
        paragraph.paragraph_format.line_spacing = 1.5
        add_labeled_paragraph(paragraph, text, size=10.5, color=INK)

    gap = document.add_paragraph()
    gap.paragraph_format.space_after = Pt(18)

    box = document.add_table(rows=1, cols=1)
    box.alignment = WD_TABLE_ALIGNMENT.CENTER
    box.autofit = True
    table_width_percent(box, 5000)
    table_borders(box, color="C9D8F0", size=4)
    cell = box.cell(0, 0)
    shade_cell(cell, "EAF1FB")
    cell_margins(box, top=140, bottom=140, left=180, right=180)
    cell.text = ""
    paragraph = cell.paragraphs[0]
    paragraph.paragraph_format.space_after = Pt(0)
    paragraph.paragraph_format.line_spacing = 1.5
    add_labeled_paragraph(paragraph, principle, size=10.5, color=NAVY)

    document.add_page_break()


def add_heading(document: Document, level: int, text: str):
    style = f"Heading {min(level, 4)}"
    paragraph = document.add_paragraph(style=style)
    run = paragraph.add_run(text)
    size = {1: 24, 2: 16, 3: 12.5, 4: 11}[min(level, 4)]
    color = NAVY if level <= 2 else (BLUE if level == 3 else INK)
    set_run_font(run, BODY_LATIN, BODY_EA, size, True, False, color)
    if level == 2:
        paragraph_borders(paragraph, bottom=("C9D8F0", 8, 4))
    return paragraph


def add_paragraph(document: Document, text: str, size=10.5, space_after=6,
                  indent=None, color=INK):
    paragraph = document.add_paragraph()
    paragraph.paragraph_format.space_after = Pt(space_after)
    if indent is not None:
        paragraph.paragraph_format.left_indent = Cm(indent)
    add_inline(paragraph, text, size=size, color=color)
    return paragraph


def add_quote(document: Document, text: str):
    paragraph = document.add_paragraph()
    fmt = paragraph.paragraph_format
    fmt.left_indent = Cm(0.35)
    fmt.right_indent = Cm(0.2)
    fmt.space_before = Pt(6)
    fmt.space_after = Pt(10)
    fmt.line_spacing = 1.45
    shade_paragraph(paragraph, "EAF1FB")
    paragraph_borders(paragraph, left=("2E5496", 18, 8),
                      top=("EAF1FB", 2, 4), bottom=("EAF1FB", 2, 4))
    add_labeled_paragraph(paragraph, text, size=10, color=NAVY)


def add_code(document: Document, lines: list[str], lang: str = ""):
    if not lines:
        return
    paragraph = document.add_paragraph()
    fmt = paragraph.paragraph_format
    fmt.left_indent = Cm(0.3)
    fmt.right_indent = Cm(0.3)
    fmt.space_before = Pt(4)
    fmt.space_after = Pt(10)
    fmt.line_spacing = 1.05
    fmt.keep_together = True
    shade_paragraph(paragraph, "F6F8FB")
    paragraph_borders(paragraph,
                      left=("B7C7E0", 12, 6),
                      top=("E1E7F0", 4, 4),
                      bottom=("E1E7F0", 4, 4),
                      right=("E1E7F0", 4, 4))
    for index, line in enumerate(lines):
        run = paragraph.add_run(line)
        set_run_font(run, MONO, BODY_EA, 8.5, False, False, RGBColor(0x2B, 0x2B, 0x2B))
        preserve_space(run, line)
        if index < len(lines) - 1:
            run.add_break()


def add_table(document: Document, rows: list[list[str]]):
    if not rows:
        return
    columns = max(len(row) for row in rows)
    table = document.add_table(rows=len(rows), cols=columns)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = False
    table_width_percent(table, 5000)
    table_borders(table)
    cell_margins(table, top=60, bottom=60, left=90, right=90)
    widths = {
        1: [16.8],
        2: [4.2, 12.6],
        3: [3.5, 4.2, 9.1],
        4: [3.0, 3.4, 4.6, 5.8],
    }.get(columns)
    header = [cell.strip(' `') for cell in rows[0]] if rows else []
    if columns == 2 and header[:2] == ["文件", "用途"]:
        widths = [5.2, 11.6]
    elif columns == 3 and header[:3] == ["写法", "结果", "建议改法"]:
        widths = [4.6, 3.4, 8.8]
    elif columns == 3 and header[0] == "错误码":
        widths = [2.8, 4.0, 10.0]
    elif columns == 3 and header[0] == "部分":
        widths = [2.8, 4.2, 9.8]
    elif columns == 3 and header[:2] == ["项目", "限制"]:
        widths = [2.8, 4.2, 9.8]
    elif columns == 3 and header[0] == "你的需求":
        widths = [4.6, 2.8, 9.4]
    if widths:
        for index, width in enumerate(widths):
            table.columns[index].width = Cm(width)
            for cell in table.columns[index].cells:
                cell.width = Cm(width)

    for row_index, row in enumerate(rows):
        is_header = row_index == 0
        cant_split(table.rows[row_index])
        if is_header:
            repeat_header(table.rows[row_index])
        for col_index in range(columns):
            cell = table.cell(row_index, col_index)
            cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
            text = row[col_index] if col_index < len(row) else ""
            paragraph = cell.paragraphs[0]
            paragraph.paragraph_format.space_after = Pt(0)
            paragraph.paragraph_format.line_spacing = 1.2
            if is_header:
                shade_cell(cell, "1F3864")
                add_inline(paragraph, text, size=9, color=WHITE, bold=True)
                for run in paragraph.runs:
                    run.font.bold = True
            else:
                if row_index % 2 == 0:
                    shade_cell(cell, "F4F7FB")
                add_inline(paragraph, text, size=9, color=INK)

    spacer = document.add_paragraph()
    spacer.paragraph_format.space_after = Pt(2)
    spacer.paragraph_format.line_spacing = 1.0


def add_bullet(document: Document, text: str, level: int):
    paragraph = document.add_paragraph()
    fmt = paragraph.paragraph_format
    fmt.left_indent = Cm(0.65 + 0.55 * level)
    fmt.first_line_indent = Cm(-0.35)
    fmt.space_after = Pt(3)
    fmt.line_spacing = 1.35
    marker = "•" if level == 0 else "–"
    run = paragraph.add_run(f"{marker}  ")
    set_run_font(run, BODY_LATIN, BODY_EA, 10.5, False, False, BLUE)
    add_inline(paragraph, text)


def add_ordered(document: Document, number: str, text: str, level: int, toc=False):
    paragraph = document.add_paragraph()
    fmt = paragraph.paragraph_format
    fmt.left_indent = Cm(0.8 + 0.5 * level)
    fmt.first_line_indent = Cm(-0.55)
    fmt.space_after = Pt(3)
    fmt.line_spacing = 1.4
    run = paragraph.add_run(f"{number}.  ")
    set_run_font(run, BODY_LATIN, BODY_EA, 10.5, True, False, BLUE)
    add_inline(paragraph, text, size=10.5 if not toc else 10.5, color=INK)


def add_check(document: Document, text: str):
    paragraph = document.add_paragraph()
    fmt = paragraph.paragraph_format
    fmt.left_indent = Cm(0.6)
    fmt.first_line_indent = Cm(-0.42)
    fmt.space_after = Pt(2)
    fmt.line_spacing = 1.3
    run = paragraph.add_run("☐  ")
    set_run_font(run, "Segoe UI Symbol", BODY_EA, 10.5, False, False, BLUE)
    add_inline(paragraph, text)


def build(source: Path, target: Path):
    text = source.read_text(encoding="utf-8")
    blocks = parse_markdown(text)

    document = Document()
    configure_styles(document)
    setup_page(document)
    document.core_properties.title = "Finger 输入材料编写规范（用户版）"
    document.core_properties.subject = "英文打字练习材料的编写格式、模板与自检清单"
    document.core_properties.author = "Finger 项目组"
    document.core_properties.comments = "根据 docs/input-authoring-guide.md 生成"

    # Cover: first heading plus the following paragraphs up to the first page break.
    first_heading_index = next(
        (index for index, block in enumerate(blocks) if block.kind == "heading" and block.level == 1),
        None,
    )
    if first_heading_index is None:
        raise SystemExit("input document has no level-1 heading")
    title = blocks[first_heading_index].text
    cover_paragraphs = []
    break_index = None
    for index in range(first_heading_index + 1, len(blocks)):
        block = blocks[index]
        if block.kind == "pagebreak":
            break_index = index
            break
        if block.kind == "para":
            cover_paragraphs.append(block.text)
    subtitle = unescape(cover_paragraphs[0]) if cover_paragraphs else ""
    subtitle = subtitle.replace("**", "")
    audience = next((p for p in cover_paragraphs if p.startswith("适用对象：")), "")
    companion = next((p for p in cover_paragraphs if p.startswith("配套文档：")), "")
    principle = next((p for p in cover_paragraphs if p.startswith("一句话原则：")), "")
    add_cover(document, title, subtitle, audience, companion, principle)

    start = (break_index + 1) if break_index is not None else first_heading_index + 1
    in_toc = False
    for block in blocks[start:]:
        if block.kind == "pagebreak":
            document.add_page_break()
            continue
        if block.kind == "heading":
            add_heading(document, block.level, block.text)
            in_toc = block.text == "目录"
            continue
        if block.kind == "para":
            if in_toc and block.text.startswith("附录 "):
                paragraph = document.add_paragraph()
                paragraph.paragraph_format.left_indent = Cm(0.8)
                paragraph.paragraph_format.space_after = Pt(3)
                add_inline(paragraph, block.text)
            else:
                add_paragraph(document, block.text)
            continue
        if block.kind == "quote":
            add_quote(document, block.text)
            continue
        if block.kind == "code":
            add_code(document, block.lines, block.lang)
            continue
        if block.kind == "table":
            add_table(document, block.rows)
            continue
        if block.kind == "bullet":
            add_bullet(document, block.text, block.level)
            continue
        if block.kind == "ordered":
            add_ordered(document, block.number, block.text, block.level, toc=in_toc)
            continue
        if block.kind == "check":
            add_check(document, block.text)
            continue
        if block.kind == "hr":
            rule = document.add_paragraph()
            rule.paragraph_format.space_before = Pt(2)
            rule.paragraph_format.space_after = Pt(8)
            paragraph_borders(rule, bottom=("D0D7E2", 6, 1))
            continue

    target.parent.mkdir(parents=True, exist_ok=True)
    document.save(target)
    return len(blocks)


def main() -> int:
    root = Path(__file__).resolve().parent.parent
    source = Path(sys.argv[1]) if len(sys.argv) > 1 else root / "docs" / "input-authoring-guide.md"
    target = Path(sys.argv[2]) if len(sys.argv) > 2 else root / "docs" / "finger-input-authoring-guide.docx"
    count = build(source, target)
    print(f"built {target} from {source} ({count} blocks)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
