#!/usr/bin/env python3
"""
book_tool.py — Zero-bloat EPUB/PDF extractor, active-glossary packet builder,
and deterministic Burmese QA & fluency scorer for Sar Oak Sin (စာအုပ်စင်).

EPUB parsing and Burmese linguistic cleaning use Python stdlib only.
Digital PDF parsing uses PyMuPDF (pymupdf/fitz) with pdftotext fallback.
"""

from __future__ import annotations

import argparse
from collections import Counter
import hashlib
import html
import io
import json
import os
import posixpath
import re
import shutil
import subprocess
import sys
import tempfile
import unicodedata
import urllib.parse
import xml.etree.ElementTree as ET
import zipfile
from dataclasses import dataclass, asdict
from pathlib import Path
from typing import Any

try:
    from PIL import Image  # type: ignore
except ImportError:  # pragma: no cover
    Image = None  # type: ignore

try:
    import pymupdf  # type: ignore
except ImportError:
    try:
        import fitz as pymupdf  # type: ignore
    except ImportError:
        pymupdf = None  # type: ignore


# ---------------------------------------------------------------------------
# Character classes & calibrated Burmese rules
# ---------------------------------------------------------------------------

# Myanmar LETTERS only (excludes U+1040..U+1049 digits and U+104A..U+104F punct)
MY_LETTER = "\u1000-\u103F"
# Dependent marks that continue a syllable
MY_DEPENDENT = "\u102B-\u103E"
# Myanmar digits
MY_DIGITS = "\u1040-\u1049"
# Myanmar punctuation
MY_PUNCT = "\u104A\u104B\u104C\u104D\u104E\u104F"

ZAWGYI_ONLY_RE = re.compile(r"[\u1060-\u107C\u1085-\u1097]")
ZAWGYI_ZERO_RE = re.compile(r"[\u1040-\u1049\u101D]{2,}")

MY_LETTER_CHAR_RE = re.compile(f"[{MY_LETTER}]")
MY_DEPENDENT_CHAR_RE = re.compile(f"[{MY_DEPENDENT}]")

# v2.0 Anti-Translationese & Fluency patterns
THUMA_RE = re.compile(r"(?<![\u1000-\u103F])သူမ(?![\u102B-\u103E]|တူ)")
THIN_RE = re.compile(
    r"(?<![\u1000-\u103F])သင်(?:ဟာ|က|တို့|လည်း)?(?=[\s။၊]|$)"
    r"|(?<![\u1000-\u103F])သင့်(?:ရဲ့|ကို|ဆီ|အတွက်|မှာ|အနေနဲ့)"
)
HMU_WORD_RE = re.compile(r"[^\s။၊“”\"()]+မှု[^\s။၊“”\"()]*")
HAA_TOPIC_RE = re.compile(r"ဟာ(?=\s)")
COPULA_BLOAT_RE = re.compile(r"(?:တာပဲ|မှာ|တာ)\s*ဖြစ်ပါတယ်")

# Split-particle candidates (longest first so "ပါတယ်" precedes "ပါ" / "တယ်")
SPLIT_PARTICLES = [
    "ပါတယ်",
    "ပေမဲ့",
    "ဟုတ်",
    "တယ်",
    "နော်",
    "ပေါ့",
    "လား",
    "ပါ",
    "လေ",
    "လဲ",
]

CHUNK_WORD_TARGET = 800
MIN_IMAGE_DIM = 100


# ---------------------------------------------------------------------------
# Data models
# ---------------------------------------------------------------------------

@dataclass
class ChapterInfo:
    index: int
    title: str
    word_count: int
    image_count: int
    locator: str  # spine href for EPUB; "pages:A-B" for PDF
    start_page: int | None = None
    end_page: int | None = None


@dataclass
class BookInfo:
    title: str
    author: str
    format: str
    total_chapters: int
    total_words: int
    chapters: list[ChapterInfo]


# ---------------------------------------------------------------------------
# Glossary helpers
# ---------------------------------------------------------------------------

def parse_glossary_file(path: str | Path | None) -> list[dict[str, str]]:
    """
    Parse glossary entries from:
      - JSON list of {en, my, notes} or {source, target}
      - Markdown table (`| English | Burmese | ... |`)
      - Plain lines: `Source -> Target`, `Source = Target`, `Source: Target`, or TSV
    """
    if not path:
        return []
    p = Path(path)
    if not p.exists():
        return []
    raw = p.read_text(encoding="utf-8").strip()
    if not raw:
        return []

    entries: list[dict[str, str]] = []
    if p.suffix.lower() == ".json" or raw.startswith("[") or raw.startswith("{"):
        try:
            data = json.loads(raw)
            if isinstance(data, dict):
                data = data.get("terms") or data.get("glossary") or [
                    {"en": k, "my": v} for k, v in data.items() if isinstance(v, str)
                ]
            if isinstance(data, list):
                for item in data:
                    if isinstance(item, dict):
                        en = str(item.get("en") or item.get("source") or item.get("term") or "").strip()
                        my = str(item.get("my") or item.get("target") or item.get("translation") or "").strip()
                        notes = str(item.get("notes") or item.get("note") or "").strip()
                        if en and my:
                            entries.append({"en": en, "my": my, "notes": notes})
                return _dedupe_glossary(entries)
        except json.JSONDecodeError:
            pass

    for line in raw.splitlines():
        s = line.strip()
        if not s or s.startswith("#"):
            continue
        # Markdown table row
        if s.startswith("|") and s.endswith("|"):
            cells = [c.strip() for c in s.strip("|").split("|")]
            if not cells or all(re.fullmatch(r":?-+:?", c or "") for c in cells):
                continue
            if len(cells) >= 2:
                c0, c1 = cells[0], cells[1]
                if c0.lower() in {"english", "term", "source", "english term", "english concept", "name"}:
                    continue
                if c0 and c1:
                    entries.append({"en": c0, "my": c1, "notes": cells[2] if len(cells) > 2 else ""})
            continue
        # Strip list bullets
        s = re.sub(r"^(?:[-*•]|\d+[.)])\s+", "", s)
        for sep in ["→", "->", "=>", "⇒", "\t", "=", ":"]:
            if sep in s:
                left, right = s.split(sep, 1)
                left = left.strip().strip("\"'")
                right = right.strip().strip("\"'")
                if left and right and len(left) <= 100:
                    entries.append({"en": left, "my": right, "notes": ""})
                break

    return _dedupe_glossary(entries)


def _dedupe_glossary(entries: list[dict[str, str]]) -> list[dict[str, str]]:
    seen: dict[str, dict[str, str]] = {}
    for item in entries:
        key = item["en"].casefold()
        seen[key] = item
    result = list(seen.values())
    result.sort(key=lambda x: len(x["en"]), reverse=True)
    return result


def filter_glossary_for_text(entries: list[dict[str, str]], text: str) -> list[dict[str, str]]:
    """Return only glossary entries whose source term appears in `text`."""
    active: list[dict[str, str]] = []
    for item in entries:
        term = item["en"]
        if all(ord(c) < 128 for c in term):
            pattern = re.compile(rf"(?<![A-Za-z0-9]){re.escape(term)}(?![A-Za-z0-9])", re.IGNORECASE)
            if pattern.search(text):
                active.append(item)
        else:
            if term in text:
                active.append(item)
    return active


# ---------------------------------------------------------------------------
# EPUB parser (100% Python stdlib)
# ---------------------------------------------------------------------------

def _local_name(tag: str) -> str:
    return tag.rsplit("}", 1)[-1] if "}" in tag else tag


def _image_dimensions(data: bytes) -> tuple[int, int] | None:
    if Image is not None:
        try:
            with Image.open(io.BytesIO(data)) as im:
                return im.size
        except Exception:
            pass
    # Stdlib PNG / JPEG / GIF dimension fallback
    if data[:8] == b"\x89PNG\r\n\x1a\n" and len(data) >= 24:
        w = int.from_bytes(data[16:20], "big")
        h = int.from_bytes(data[20:24], "big")
        return (w, h)
    if data[:6] in (b"GIF87a", b"GIF89a") and len(data) >= 10:
        w = int.from_bytes(data[6:8], "little")
        h = int.from_bytes(data[8:10], "little")
        return (w, h)
    if data[:2] == b"\xff\xd8":
        i = 2
        while i + 9 < len(data):
            if data[i] != 0xFF:
                i += 1
                continue
            marker = data[i + 1]
            if marker in (0xC0, 0xC1, 0xC2):
                h = int.from_bytes(data[i + 5:i + 7], "big")
                w = int.from_bytes(data[i + 7:i + 9], "big")
                return (w, h)
            if i + 3 >= len(data):
                break
            seg_len = int.from_bytes(data[i + 2:i + 4], "big")
            if seg_len < 2:
                break
            i += 2 + seg_len
    return None


def _save_png_bytes(data: bytes, out_path: Path) -> bool:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    if Image is not None:
        try:
            with Image.open(io.BytesIO(data)) as im:
                if im.mode not in ("RGB", "RGBA"):
                    im = im.convert("RGBA" if "A" in im.getbands() else "RGB")
                im.save(out_path, format="PNG")
            return True
        except Exception:
            pass
    out_path.write_bytes(data)
    return True


def _parse_epub_package(zf: zipfile.ZipFile) -> tuple[str, str, str, dict[str, tuple[str, str]], list[str], dict[str, str]]:
    """Return (opf_dir, title, author, manifest{id:(href,media)}, spine_hrefs, toc_map{href:title})."""
    container_bytes = zf.read("META-INF/container.xml")
    c_root = ET.fromstring(container_bytes)
    opf_path = ""
    for el in c_root.iter():
        if _local_name(el.tag) == "rootfile":
            opf_path = el.attrib.get("full-path", "")
            if opf_path:
                break
    if not opf_path:
        raise ValueError("EPUB missing rootfile in META-INF/container.xml")

    opf_dir = posixpath.dirname(opf_path)
    opf_root = ET.fromstring(zf.read(opf_path))

    title = "Untitled Book"
    author = ""
    manifest: dict[str, tuple[str, str, str]] = {}  # id -> (full_href, media_type, properties)
    spine_ids: list[str] = []
    ncx_id = ""

    for child in opf_root:
        lname = _local_name(child.tag)
        if lname == "metadata":
            for m in child:
                ml = _local_name(m.tag)
                txt = "".join(m.itertext()).strip()
                if ml == "title" and txt and title == "Untitled Book":
                    title = txt
                elif ml == "creator" and txt and not author:
                    author = txt
        elif lname == "manifest":
            for item in child:
                if _local_name(item.tag) == "item":
                    iid = item.attrib.get("id", "")
                    href = urllib.parse.unquote(item.attrib.get("href", ""))
                    full_href = posixpath.normpath(posixpath.join(opf_dir, href)) if opf_dir else posixpath.normpath(href)
                    media = item.attrib.get("media-type", "")
                    props = item.attrib.get("properties", "")
                    if iid:
                        manifest[iid] = (full_href, media, props)
        elif lname == "spine":
            ncx_id = child.attrib.get("toc", "")
            for itemref in child:
                if _local_name(itemref.tag) == "itemref":
                    idref = itemref.attrib.get("idref", "")
                    if idref and itemref.attrib.get("linear", "yes").lower() != "no":
                        spine_ids.append(idref)

    toc_map: dict[str, str] = {}
    # Prefer EPUB 3 nav
    nav_href = next((h for (_, (h, _, p)) in manifest.items() if "nav" in p.split()), None)
    if nav_href and nav_href in zf.namelist():
        nav_dir = posixpath.dirname(nav_href)
        try:
            nav_root = ET.fromstring(zf.read(nav_href))
            for nav in nav_root.iter():
                if _local_name(nav.tag) == "nav":
                    nav_type = next((v for k, v in nav.attrib.items() if _local_name(k) == "type"), "")
                    if nav_type and nav_type != "toc":
                        continue
                    for a in nav.iter():
                        if _local_name(a.tag) == "a":
                            href = urllib.parse.unquote(a.attrib.get("href", "")).split("#", 1)[0]
                            label = " ".join("".join(a.itertext()).split())
                            if href and label:
                                full = posixpath.normpath(posixpath.join(nav_dir, href)) if nav_dir else posixpath.normpath(href)
                                toc_map.setdefault(full, label)
                    if toc_map:
                        break
        except ET.ParseError:
            pass

    # NCX fallback
    if not toc_map:
        ncx_href = manifest.get(ncx_id, ("", "", ""))[0] if ncx_id else ""
        if not ncx_href:
            ncx_href = next((h for (_, (h, m, _)) in manifest.items() if "ncx" in m), "")
        if ncx_href and ncx_href in zf.namelist():
            ncx_dir = posixpath.dirname(ncx_href)
            try:
                ncx_root = ET.fromstring(zf.read(ncx_href))
                for np in ncx_root.iter():
                    if _local_name(np.tag) == "navPoint":
                        label = ""
                        src = ""
                        for sub in np:
                            sl = _local_name(sub.tag)
                            if sl == "navLabel":
                                label = " ".join("".join(sub.itertext()).split())
                            elif sl == "content":
                                src = urllib.parse.unquote(sub.attrib.get("src", "")).split("#", 1)[0]
                        if label and src:
                            full = posixpath.normpath(posixpath.join(ncx_dir, src)) if ncx_dir else posixpath.normpath(src)
                            toc_map.setdefault(full, label)
            except ET.ParseError:
                pass

    spine_hrefs = [manifest[sid][0] for sid in spine_ids if sid in manifest]
    simple_manifest = {k: (v[0], v[1]) for k, v in manifest.items()}
    return opf_dir, title, author, simple_manifest, spine_hrefs, toc_map


def _xhtml_to_blocks(
    raw_bytes: bytes,
    doc_href: str,
    zf: zipfile.ZipFile | None = None,
    extract_images: bool = False,
    assets_dir: Path | None = None,
    chapter_idx: int = 1,
) -> tuple[str, list[str], list[str], int]:
    """
    Parse XHTML bytes into clean Markdown blocks.
    Returns (heading_title, md_blocks, saved_asset_relpaths, non_decorative_image_count).
    """
    text_xml = raw_bytes.decode("utf-8", errors="replace")
    # Strip HTML entities unknown to XML safely (e.g., &nbsp;)
    text_xml = re.sub(r"&nbsp;", "&#160;", text_xml)
    text_xml = re.sub(r"&mdash;", "—", text_xml)
    text_xml = re.sub(r"&ndash;", "–", text_xml)
    text_xml = re.sub(r"&hellip;", "…", text_xml)
    text_xml = re.sub(r"&lsquo;", "‘", text_xml)
    text_xml = re.sub(r"&rsquo;", "’", text_xml)
    text_xml = re.sub(r"&ldquo;", "“", text_xml)
    text_xml = re.sub(r"&rdquo;", "”", text_xml)
    try:
        root = ET.fromstring(text_xml)
    except ET.ParseError:
        # Plain regex fallback for messy XHTML
        stripped = re.sub(r"<(script|style)[^>]*>.*?</\1>", "", text_xml, flags=re.S | re.I)
        paras = [html.unescape(" ".join(re.sub(r"<[^>]+>", " ", p).split())) for p in re.split(r"</(?:p|h[1-6]|li|div|blockquote)>", stripped, flags=re.I)]
        blocks = [p for p in paras if p]
        return (blocks[0][:80] if blocks else "", blocks, [], 0)

    doc_dir = posixpath.dirname(doc_href)
    blocks: list[str] = []
    heading_title = ""
    assets: list[str] = []
    img_counter = 0
    seen_imgs: set[str] = set()

    def inline_text(el: ET.Element) -> str:
        parts: list[str] = []
        tag = _local_name(el.tag).lower()
        if tag in ("script", "style"):
            return ""
        if tag == "br":
            return "\n"
        if tag == "img":
            src = urllib.parse.unquote(el.attrib.get("src", ""))
            alt = " ".join((el.attrib.get("alt") or "").split())
            handle_image(src, alt)
            return ""
        if el.text:
            parts.append(el.text)
        for child in el:
            cl = _local_name(child.tag).lower()
            inner = inline_text(child)
            if cl in ("em", "i") and inner.strip():
                parts.append(f"*{inner.strip()}*")
            elif cl in ("strong", "b") and inner.strip():
                parts.append(f"**{inner.strip()}**")
            elif cl == "code" and inner.strip():
                parts.append(f"`{inner.strip()}`")
            else:
                parts.append(inner)
            if child.tail:
                parts.append(child.tail)
        return "".join(parts)

    def handle_image(src: str, alt: str) -> None:
        nonlocal img_counter
        if not src or zf is None:
            return
        full_src = posixpath.normpath(posixpath.join(doc_dir, src)) if doc_dir else posixpath.normpath(src)
        if full_src not in zf.namelist():
            return
        img_bytes = zf.read(full_src)
        dims = _image_dimensions(img_bytes)
        if dims and (dims[0] < MIN_IMAGE_DIM or dims[1] < MIN_IMAGE_DIM):
            return
        img_counter += 1
        if extract_images and assets_dir is not None:
            digest = hashlib.sha1(img_bytes).hexdigest()[:10]
            if digest not in seen_imgs:
                seen_imgs.add(digest)
            fname = f"ch_{chapter_idx:02d}_img_{img_counter:02d}.png"
            out_path = assets_dir / fname
            _save_png_bytes(img_bytes, out_path)
            rel = f"assets/{fname}"
            assets.append(rel)
            dim_str = f" ({dims[0]}x{dims[1]})" if dims else ""
            cap = f" — {alt}" if alt else ""
            blocks.append(f"![{alt or 'Illustration'}]({rel})\n<!-- IMAGE: {rel}{dim_str}{cap} -->")

    BLOCK_TAGS = {"p", "h1", "h2", "h3", "h4", "h5", "h6", "li", "blockquote", "pre", "figcaption", "caption"}

    def walk(el: ET.Element) -> None:
        tag = _local_name(el.tag).lower()
        if tag in ("script", "style", "head"):
            return
        if tag == "img":
            src = urllib.parse.unquote(el.attrib.get("src", ""))
            alt = " ".join((el.attrib.get("alt") or "").split())
            handle_image(src, alt)
            return
        if tag == "image":  # SVG <image xlink:href="...">
            href = ""
            for k, v in el.attrib.items():
                if _local_name(k) == "href":
                    href = urllib.parse.unquote(v)
                    break
            handle_image(href, "")
            return
        if tag == "table":
            rows_md: list[str] = []
            for tr in el.iter():
                if _local_name(tr.tag).lower() == "tr":
                    cells = [" ".join(inline_text(td).split()) for td in tr if _local_name(td.tag).lower() in ("td", "th")]
                    if cells:
                        rows_md.append("| " + " | ".join(cells) + " |")
            if rows_md:
                ncols = rows_md[0].count("|") - 1
                if ncols > 0:
                    sep = "| " + " | ".join(["---"] * ncols) + " |"
                    rows_md.insert(1, sep)
                blocks.append("\n".join(rows_md))
            return
        if tag in BLOCK_TAGS:
            # Skip container blockquote if it wraps inner <p> elements
            if tag == "blockquote" and any(_local_name(c.tag).lower() in BLOCK_TAGS for c in el):
                for c in el:
                    walk(c)
                return
            txt = " ".join(inline_text(el).split()).strip()
            if not txt:
                return
            if tag.startswith("h") and len(tag) == 2 and tag[1].isdigit():
                lvl = min(4, max(1, int(tag[1])))
                nonlocal heading_title
                if not heading_title:
                    heading_title = re.sub(r"[*`]", "", txt)
                blocks.append(f"{'#' * lvl} {txt}")
            elif tag == "li":
                blocks.append(f"- {txt}")
            elif tag == "blockquote":
                blocks.append(f"> {txt}")
            elif tag == "pre":
                raw_pre = "".join(el.itertext()).strip("\n")
                blocks.append(f"```\n{raw_pre}\n```")
            else:
                blocks.append(txt)
            return
        for c in el:
            walk(c)

    walk(root)
    return heading_title, blocks, assets, img_counter


def inspect_epub(path: Path) -> BookInfo:
    with zipfile.ZipFile(path, "r") as zf:
        _, title, author, _, spine_hrefs, toc_map = _parse_epub_package(zf)
        chapters: list[ChapterInfo] = []
        total_words = 0
        idx = 0
        for href in spine_hrefs:
            if href not in zf.namelist():
                continue
            raw = zf.read(href)
            h_title, blocks, _, img_cnt = _xhtml_to_blocks(raw, href, zf=zf, extract_images=False)
            text = "\n\n".join(blocks)
            wc = len(text.split())
            if wc < 15 and img_cnt == 0:
                continue
            idx += 1
            ch_title = toc_map.get(href) or h_title or f"Section {idx}"
            total_words += wc
            chapters.append(ChapterInfo(
                index=idx,
                title=ch_title,
                word_count=wc,
                image_count=img_cnt,
                locator=href,
            ))
    return BookInfo(
        title=title,
        author=author,
        format="epub",
        total_chapters=len(chapters),
        total_words=total_words,
        chapters=chapters,
    )


# ---------------------------------------------------------------------------
# PDF parser (PyMuPDF primary, pdftotext fallback)
# ---------------------------------------------------------------------------

def _normalize_pdf_toc(raw_toc: list[list[Any]], num_pages: int) -> list[tuple[int, int, str]]:
    """
    Convert PyMuPDF TOC entries into sorted, non-overlapping (start_1b, end_1b, title).
    Merges duplicate/parent titles sharing the same start page and re-sorts out-of-order entries.
    """
    if not raw_toc:
        return []
    cleaned: list[tuple[int, int, int, str]] = []  # (page, level, seq, title)
    for seq, entry in enumerate(raw_toc):
        if len(entry) < 3:
            continue
        lvl, title, page = int(entry[0]), " ".join(str(entry[1]).split()), int(entry[2])
        if page < 1 or page > num_pages or not title:
            continue
        cleaned.append((page, lvl, seq, title))
    if not cleaned:
        return []

    # Sort strictly by page ascending, preserving order within the same page
    cleaned.sort(key=lambda x: (x[0], x[2]))

    # Collapse entries sharing the same start page
    by_page: list[tuple[int, str]] = []
    for page, _, _, title in cleaned:
        if by_page and by_page[-1][0] == page:
            prev_t = by_page[-1][1]
            if title not in prev_t:
                sep = " " if prev_t.endswith(":") else " — "
                by_page[-1] = (page, f"{prev_t}{sep}{title}")
        else:
            by_page.append((page, title))

    ranges: list[tuple[int, int, str]] = []
    for i, (start_p, title) in enumerate(by_page):
        end_p = by_page[i + 1][0] - 1 if i + 1 < len(by_page) else num_pages
        if end_p < start_p:
            end_p = start_p
        ranges.append((start_p, end_p, title))
    return ranges


def _detect_pdf_headings_fallback(doc: Any) -> list[tuple[int, int, str]]:
    """Fallback chapter splitter when PDF has no outline/TOC."""
    num_pages = len(doc)
    candidates: list[tuple[int, str]] = []
    chapter_re = re.compile(r"^(?:chapter|part|section)\s+(?:\d+|[ivxlcdm]+)\b", re.I)
    for p_idx in range(num_pages):
        page = doc[p_idx]
        d = page.get_text("dict")
        sizes: list[float] = []
        top_lines: list[tuple[float, str]] = []
        for b in d.get("blocks", []):
            if b.get("type") != 0:
                continue
            for line in b.get("lines", []):
                spans = line.get("spans", [])
                txt = " ".join("".join(s.get("text", "") for s in spans).split())
                if not txt:
                    continue
                max_sz = max((s.get("size", 0.0) for s in spans), default=0.0)
                sizes.append(max_sz)
                if b["bbox"][1] < page.rect.height * 0.35:
                    top_lines.append((max_sz, txt))
        if not sizes:
            continue
        sizes.sort()
        median_sz = sizes[len(sizes) // 2]
        for sz, txt in top_lines[:3]:
            if (chapter_re.match(txt) or sz >= median_sz * 1.45) and 3 <= len(txt) <= 90:
                candidates.append((p_idx + 1, txt))
                break

    if len(candidates) >= 2:
        ranges: list[tuple[int, int, str]] = []
        for i, (sp, title) in enumerate(candidates):
            ep = candidates[i + 1][0] - 1 if i + 1 < len(candidates) else num_pages
            ranges.append((sp, max(sp, ep), title))
        return ranges

    # Ultimate fallback: 15-page reading sections
    step = 15
    ranges = []
    for sp in range(1, num_pages + 1, step):
        ep = min(num_pages, sp + step - 1)
        ranges.append((sp, ep, f"Pages {sp}–{ep}"))
    return ranges


def inspect_pdf(path: Path) -> BookInfo:
    if pymupdf is None:
        # pdftotext fallback if PyMuPDF is unavailable
        txt = subprocess.check_output(["pdftotext", str(path), "-"], text=True, errors="replace")
        pages = txt.split("\f")
        num_pages = max(1, len(pages) - (1 if not pages[-1].strip() else 0))
        chapters: list[ChapterInfo] = []
        step = 15
        total_words = 0
        idx = 0
        for sp in range(1, num_pages + 1, step):
            ep = min(num_pages, sp + step - 1)
            chunk = "\n".join(pages[sp - 1:ep])
            wc = len(chunk.split())
            if wc < 15:
                continue
            idx += 1
            total_words += wc
            chapters.append(ChapterInfo(
                index=idx,
                title=f"Pages {sp}–{ep}",
                word_count=wc,
                image_count=0,
                locator=f"pages:{sp}-{ep}",
                start_page=sp,
                end_page=ep,
            ))
        return BookInfo(
            title=path.stem.replace("_", " "),
            author="",
            format="pdf",
            total_chapters=len(chapters),
            total_words=total_words,
            chapters=chapters,
        )

    doc = pymupdf.open(str(path))
    meta = doc.metadata or {}
    title = (meta.get("title") or "").strip() or path.stem.replace("_", " ")
    author = (meta.get("author") or "").strip()
    num_pages = len(doc)

    ranges = _normalize_pdf_toc(doc.get_toc(), num_pages)
    if not ranges:
        ranges = _detect_pdf_headings_fallback(doc)

    # Check if there's substantial frontmatter before ranges[0][0]
    if ranges and ranges[0][0] > 1:
        fm_words = sum(len(doc[p].get_text("text").split()) for p in range(0, ranges[0][0] - 1))
        if fm_words >= 150:
            ranges.insert(0, (1, ranges[0][0] - 1, "Front Matter & Contents"))

    chapters: list[ChapterInfo] = []
    total_words = 0
    for idx, (sp, ep, ch_title) in enumerate(ranges, start=1):
        wc = 0
        img_cnt = 0
        for pno in range(sp - 1, ep):
            page = doc[pno]
            wc += len(page.get_text("text").split())
            for img in page.get_images(full=True):
                try:
                    w, h = int(img[2]), int(img[3])
                    if w >= MIN_IMAGE_DIM and h >= MIN_IMAGE_DIM:
                        img_cnt += 1
                except Exception:
                    pass
        total_words += wc
        chapters.append(ChapterInfo(
            index=idx,
            title=ch_title,
            word_count=wc,
            image_count=img_cnt,
            locator=f"pages:{sp}-{ep}",
            start_page=sp,
            end_page=ep,
        ))
    return BookInfo(
        title=title,
        author=author,
        format="pdf",
        total_chapters=len(chapters),
        total_words=total_words,
        chapters=chapters,
    )


def _join_pdf_lines(lines: list[str]) -> str:
    out = ""
    for line in lines:
        s = line.strip()
        if not s:
            continue
        if not out:
            out = s
        elif out.endswith("-") and s[:1].islower():
            out = out[:-1] + s
        else:
            out += " " + s
    return out


def _extract_pdf_pages_md(
    doc: Any,
    start_page: int,
    end_page: int,
    assets_dir: Path,
    chapter_idx: int,
    skip_opener_cover: bool = False,
) -> tuple[list[str], list[str]]:
    """Extract clean paragraphs, headings, and non-decorative images from 1-based page range."""
    # First pass: collect top/bottom repeated header/footer candidates & median body font size
    header_counts: dict[str, int] = {}
    all_sizes: list[float] = []
    num_pages_in_range = max(1, end_page - start_page + 1)

    for pno in range(start_page - 1, end_page):
        page = doc[pno]
        ph = page.rect.height
        d = page.get_text("dict")
        for b in d.get("blocks", []):
            if b.get("type") != 0:
                continue
            y0, y1 = b["bbox"][1], b["bbox"][3]
            block_txt = " ".join(
                "".join(s.get("text", "") for s in ln.get("spans", []))
                for ln in b.get("lines", [])
            ).strip()
            if (y0 < ph * 0.08 or y1 > ph * 0.92) and block_txt and len(block_txt) < 100:
                norm = re.sub(r"\d+", "#", block_txt)
                header_counts[norm] = header_counts.get(norm, 0) + 1
            for ln in b.get("lines", []):
                for sp in ln.get("spans", []):
                    if sp.get("text", "").strip():
                        all_sizes.append(float(sp.get("size", 10.0)))

    all_sizes.sort()
    body_size = all_sizes[len(all_sizes) // 2] if all_sizes else 10.0
    repeated_hf = {k for k, cnt in header_counts.items() if num_pages_in_range >= 4 and cnt >= max(3, int(num_pages_in_range * 0.4))}

    blocks_out: list[str] = []
    assets_out: list[str] = []
    seen_hashes: set[str] = set()
    img_counter = 0

    for pno in range(start_page - 1, end_page):
        page = doc[pno]
        ph = page.rect.height
        is_opener_sparse = skip_opener_cover and pno == start_page - 1 and len(page.get_text("text").split()) < 20
        # Images on this page
        for img in page.get_images(full=True):
            xref = img[0]
            try:
                info = doc.extract_image(xref)
                w, h = int(info.get("width", 0)), int(info.get("height", 0))
                if w < MIN_IMAGE_DIM or h < MIN_IMAGE_DIM:
                    continue
                if is_opener_sparse and h > w * 1.1 and h >= 700:
                    continue
                img_bytes = info["image"]
                digest = hashlib.sha1(img_bytes).hexdigest()[:12]
                if digest in seen_hashes:
                    continue
                seen_hashes.add(digest)
                img_counter += 1
                fname = f"ch_{chapter_idx:02d}_img_{img_counter:02d}.png"
                _save_png_bytes(img_bytes, assets_dir / fname)
                rel = f"assets/{fname}"
                assets_out.append(rel)
                blocks_out.append(f"![Page {pno + 1} Illustration]({rel})\n<!-- IMAGE: {rel} (p.{pno + 1}, {w}x{h}) -->")
            except Exception:
                continue

        d = page.get_text("dict")
        text_blocks = [b for b in d.get("blocks", []) if b.get("type") == 0]
        text_blocks.sort(key=lambda b: (round(b["bbox"][1], 1), round(b["bbox"][0], 1)))

        for b in text_blocks:
            y0, y1 = b["bbox"][1], b["bbox"][3]
            lines_txt: list[str] = []
            max_sz = 0.0
            bold_chars = 0
            total_chars = 0
            for ln in b.get("lines", []):
                ln_parts: list[str] = []
                for sp in ln.get("spans", []):
                    t = sp.get("text", "")
                    if not t:
                        continue
                    ln_parts.append(t)
                    sz = float(sp.get("size", body_size))
                    if sz > max_sz:
                        max_sz = sz
                    total_chars += len(t.strip())
                    if sp.get("flags", 0) & 16:  # bold flag
                        bold_chars += len(t.strip())
                joined_ln = "".join(ln_parts).strip()
                if joined_ln:
                    lines_txt.append(joined_ln)

            para = _join_pdf_lines(lines_txt)
            if not para:
                continue
            # Skip standalone page numbers or repeated headers/footers
            if (y0 < ph * 0.08 or y1 > ph * 0.92) and (para.isdigit() or re.sub(r"\d+", "#", para) in repeated_hf):
                continue

            is_heading = (max_sz >= body_size * 1.18 and len(para) <= 120) or (
                bold_chars >= max(4, int(total_chars * 0.9)) and len(para) <= 90 and not para.endswith(".")
            )
            if is_heading:
                blocks_out.append(f"## {para}")
            else:
                # Merge paragraph broken across page boundary
                if (
                    blocks_out
                    and not blocks_out[-1].startswith(("#", "!", ">", "- ", "```"))
                    and blocks_out[-1][-1:] not in ".?!:\"”’)"
                    and para[:1].islower()
                ):
                    if blocks_out[-1].endswith("-"):
                        blocks_out[-1] = blocks_out[-1][:-1] + para
                    else:
                        blocks_out[-1] = blocks_out[-1] + " " + para
                else:
                    blocks_out.append(para)

    return blocks_out, assets_out


# ---------------------------------------------------------------------------
# Packet & Chapter spec helpers
# ---------------------------------------------------------------------------

def parse_chapter_spec(spec: str, info: BookInfo) -> list[ChapterInfo]:
    s = spec.strip()
    if s.lower().startswith("pages:"):
        rng = s.split(":", 1)[1].strip()
        if "-" in rng:
            a, b = rng.split("-", 1)
            sp, ep = int(a), int(b)
        else:
            sp = ep = int(rng)
        return [ChapterInfo(index=1, title=f"Pages {sp}–{ep}", word_count=0, image_count=0, locator=f"pages:{sp}-{ep}", start_page=sp, end_page=ep)]

    wanted: list[int] = []
    for part in s.split(","):
        part = part.strip()
        if not part:
            continue
        if "-" in part:
            a, b = part.split("-", 1)
            wanted.extend(range(int(a), int(b) + 1))
        else:
            wanted.append(int(part))
    by_idx = {c.index: c for c in info.chapters}
    result: list[ChapterInfo] = []
    for i in wanted:
        if i in by_idx:
            result.append(by_idx[i])
    return result


def chunk_blocks(blocks: list[str], target_words: int = CHUNK_WORD_TARGET) -> list[list[str]]:
    chunks: list[list[str]] = []
    cur: list[str] = []
    cur_words = 0
    for b in blocks:
        bw = len(b.split())
        if cur and cur_words + bw > target_words:
            chunks.append(cur)
            cur = [b]
            cur_words = bw
        else:
            cur.append(b)
            cur_words += bw
    if cur:
        chunks.append(cur)
    return chunks or [[]]


def cmd_inspect(args: argparse.Namespace) -> int:
    path = Path(args.file_path)
    if not path.exists():
        print(f"File not found: {path}", file=sys.stderr)
        return 1
    ext = path.suffix.lower()
    if ext == ".epub":
        info = inspect_epub(path)
    elif ext == ".pdf":
        info = inspect_pdf(path)
    else:
        print(f"Unsupported format: {ext} (supported: .epub, .pdf)", file=sys.stderr)
        return 1

    if args.json:
        print(json.dumps(asdict(info), ensure_ascii=False, indent=2))
    else:
        print(f"Title:    {info.title}")
        if info.author:
            print(f"Author:   {info.author}")
        print(f"Format:   {info.format.upper()}")
        print(f"Chapters: {info.total_chapters}  (~{info.total_words:,} words)")
        print()
        for ch in info.chapters:
            extra = f" | {ch.locator}"
            print(f"  {ch.index:2d}. {ch.title} ({ch.word_count:,} words, {ch.image_count} imgs{extra})")
    return 0


def cmd_extract(args: argparse.Namespace) -> int:
    path = Path(args.file_path)
    out_dir = Path(args.out_dir)
    assets_dir = out_dir / "assets"
    out_dir.mkdir(parents=True, exist_ok=True)
    assets_dir.mkdir(parents=True, exist_ok=True)

    ext = path.suffix.lower()
    info = inspect_epub(path) if ext == ".epub" else inspect_pdf(path)
    selected = parse_chapter_spec(args.chapters, info)
    if not selected:
        print(f"No matching chapters for spec: {args.chapters}", file=sys.stderr)
        return 1

    glossary_all = parse_glossary_file(args.glossary)
    zf = zipfile.ZipFile(path, "r") if ext == ".epub" else None
    pdf_doc = pymupdf.open(str(path)) if (ext == ".pdf" and pymupdf is not None) else None

    extracted_files: list[dict[str, Any]] = []
    try:
        for ch in selected:
            if ext == ".epub" and zf is not None:
                raw = zf.read(ch.locator)
                _, blocks, assets, _ = _xhtml_to_blocks(
                    raw, ch.locator, zf=zf, extract_images=True, assets_dir=assets_dir, chapter_idx=ch.index
                )
            elif ext == ".pdf" and pdf_doc is not None and ch.start_page and ch.end_page:
                blocks, assets = _extract_pdf_pages_md(
                    pdf_doc,
                    ch.start_page,
                    ch.end_page,
                    assets_dir=assets_dir,
                    chapter_idx=ch.index,
                    skip_opener_cover=getattr(args, "skip_opener_cover", False),
                )
            else:
                # pdftotext fallback
                txt = subprocess.check_output(
                    ["pdftotext", "-f", str(ch.start_page or 1), "-l", str(ch.end_page or 1), str(path), "-"],
                    text=True,
                    errors="replace",
                )
                blocks = [p.strip() for p in re.split(r"\n\s*\n", txt) if p.strip()]
                assets = []

            full_text = "\n\n".join(blocks)
            active_terms = filter_glossary_for_text(glossary_all, full_text)
            chunks = chunk_blocks(blocks, CHUNK_WORD_TARGET)

            src_path = out_dir / f"ch_{ch.index:02d}_source.md"
            src_path.write_text(full_text + "\n", encoding="utf-8")

            packet_lines = [
                f"# Source Packet — Chapter {ch.index}: {ch.title}",
                f"- Book: {info.title}",
                f"- Words: {len(full_text.split())} | Chunks: {len(chunks)} | Extracted Images: {len(assets)}",
                "",
                "## Active Glossary Terms (Use Exactly / Pre-Matched)",
            ]
            if active_terms:
                for t in active_terms:
                    note = f" ({t['notes']})" if t.get("notes") else ""
                    packet_lines.append(f"- {t['en']} -> {t['my']}{note}")
            else:
                packet_lines.append("- (No prior glossary matches in this chapter; extract any new key terms & characters.)")

            if assets:
                packet_lines.extend(["", "## Extracted Images"])
                for a in assets:
                    packet_lines.append(f"- `{a}`")

            packet_lines.extend(["", "## Source Content"])
            for ci, c_blocks in enumerate(chunks, start=1):
                if len(chunks) > 1:
                    packet_lines.append(f"\n<!-- CHUNK {ci}/{len(chunks)} -->\n")
                packet_lines.append("\n\n".join(c_blocks))

            pkt_path = out_dir / f"ch_{ch.index:02d}_packet.md"
            pkt_path.write_text("\n".join(packet_lines).rstrip() + "\n", encoding="utf-8")
            extracted_files.append({
                "chapter": ch.index,
                "title": ch.title,
                "source_file": str(src_path),
                "packet_file": str(pkt_path),
                "words": len(full_text.split()),
                "chunks": len(chunks),
                "active_glossary_count": len(active_terms),
                "assets": assets,
            })
    finally:
        if zf is not None:
            zf.close()
        if pdf_doc is not None:
            pdf_doc.close()

    print(json.dumps({"book": info.title, "extracted": extracted_files}, ensure_ascii=False, indent=2))
    return 0


# ---------------------------------------------------------------------------
# Deterministic Burmese QA & Repair (V1 - V11 + Register & Glossary Audit)
# ---------------------------------------------------------------------------

def _repair_split_particles_line(line: str) -> tuple[str, list[str]]:
    fixes: list[str] = []
    text = line
    changed = True
    while changed:
        changed = False
        best_idx = -1
        best_p = ""
        for p in SPLIT_PARTICLES:
            start = 0
            while True:
                i = text.find(p, start)
                if i < 0:
                    break
                start = i + 1
                # (3) Must be a complete syllable (next char cannot be a dependent mark)
                after_pos = i + len(p)
                if after_pos < len(text) and MY_DEPENDENT_CHAR_RE.match(text[after_pos]):
                    continue
                # (1) Preceded by horizontal space after a Myanmar LETTER
                if i < 2 or text[i - 1] != " ":
                    continue
                # Collapse lookback across multiple spaces if any? Only single space here
                if not MY_LETTER_CHAR_RE.match(text[i - 2]):
                    continue
                # (2) Word-final: not followed by Myanmar letter or dependent mark
                if after_pos < len(text):
                    nxt = text[after_pos]
                    if MY_LETTER_CHAR_RE.match(nxt) or MY_DEPENDENT_CHAR_RE.match(nxt):
                        continue
                if best_idx < 0 or i < best_idx:
                    best_idx = i
                    best_p = p
                break
        if best_idx >= 0:
            fixes.append(best_p)
            text = text[:best_idx - 1] + text[best_idx:]
            changed = True
    return text, fixes


def _clean_prose_line(line: str) -> tuple[str, dict[str, int]]:
    stats: dict[str, int] = {}
    s = line

    # V2b: ရှ without asat (U+101B U+103A U+103E -> U+101B U+103E) & နော့ -> နော်
    s_new = s.replace("\u101b\u103a\u103e", "\u101b\u103e")
    if s_new != s:
        stats["orthography_sha_fixed"] = stats.get("orthography_sha_fixed", 0) + 1
        s = s_new

    s_new = re.sub(rf"\u1014\u1031\u102c\u1037(?=$|\s|[{MY_PUNCT}.?!,)\"”’])", "နော်", s)
    if s_new != s:
        stats["orthography_naw_fixed"] = stats.get("orthography_naw_fixed", 0) + 1
        s = s_new

    # V3: space before ။ or ၊
    s_new = re.sub(r"[ \t]+([။၊])", r"\1", s)
    if s_new != s:
        stats["space_before_punct_fixed"] = stats.get("space_before_punct_fixed", 0) + 1
        s = s_new

    # V3: ASCII full stop immediately after Myanmar letter/digit (not '..' or '...') -> ။
    s_new = re.sub(r"(?<=[\u1000-\u1049\u104C-\u104F])\.(?!\.)", "။", s)
    if s_new != s:
        stats["ascii_period_fixed"] = stats.get("ascii_period_fixed", 0) + 1
        s = s_new

    # V3: doubled or mixed Burmese punctuation -> ။
    s_new = re.sub(r"[။၊]{2,}", "။", s)
    if s_new != s:
        stats["doubled_punct_fixed"] = stats.get("doubled_punct_fixed", 0) + 1
        s = s_new

    # V7: Calibrated split-particle repair
    s, sp_fixes = _repair_split_particles_line(s)
    if sp_fixes:
        stats["split_particles_fixed"] = stats.get("split_particles_fixed", 0) + len(sp_fixes)

    # MLF spacing: ensure space between ASCII alphanumeric/closing-paren and Myanmar letters
    # Protect Markdown links [label](url) and inline code `...`
    protected: list[str] = []

    def _stash(m: re.Match[str]) -> str:
        protected.append(m.group(0))
        return f"\x00P{len(protected) - 1}\x00"

    s_work = re.sub(r"`[^`]+`|\[[^\]]+\]\([^)]+\)|https?://\S+", _stash, s)
    s_spaced = re.sub(rf"([A-Za-z0-9\)])([{MY_LETTER}])", r"\1 \2", s_work)
    s_spaced = re.sub(rf"([{MY_LETTER}])([A-Za-z0-9\(])", r"\1 \2", s_spaced)
    if s_spaced != s_work:
        stats["latin_my_spacing_fixed"] = stats.get("latin_my_spacing_fixed", 0) + 1
    for idx, val in enumerate(protected):
        s_spaced = s_spaced.replace(f"\x00P{idx}\x00", val)
    s = s_spaced

    # V6: collapse extra horizontal spaces (keep leading indent if list/blockquote)
    m_indent = re.match(r"^(\s*)(.*)$", s)
    if m_indent:
        indent, body = m_indent.group(1), m_indent.group(2)
        body_collapsed = re.sub(r" {2,}", " ", body)
        if body_collapsed != body:
            stats["double_spaces_fixed"] = stats.get("double_spaces_fixed", 0) + 1
            s = indent + body_collapsed

    return s, stats


def clean_burmese_markdown(
    raw_text: str,
    register: str = "modern",
    glossary_entries: list[dict[str, str]] | None = None,
    source_text: str | None = None,
) -> dict[str, Any]:
    # V2: NFC normalize entire document
    text_nfc = unicodedata.normalize("NFC", raw_text)
    fixes_summary: dict[str, int] = {}
    if text_nfc != raw_text:
        fixes_summary["nfc_normalized"] = 1

    lines = text_nfc.splitlines()
    out_lines: list[str] = []
    in_fence = False

    for line in lines:
        stripped = line.strip()
        if stripped.startswith("```"):
            in_fence = not in_fence
            out_lines.append(line)
            continue
        if in_fence or stripped.startswith("<!--"):
            out_lines.append(line)
            continue
        cleaned_line, line_stats = _clean_prose_line(line)
        for k, v in line_stats.items():
            fixes_summary[k] = fixes_summary.get(k, 0) + v
        out_lines.append(cleaned_line)

    cleaned = "\n".join(out_lines) + ("\n" if raw_text.endswith("\n") else "")

    hard_fails: list[dict[str, Any]] = []
    warnings: list[dict[str, Any]] = []

    # V1: Zawgyi detection
    for idx, ln in enumerate(cleaned.splitlines(), start=1):
        m = ZAWGYI_ONLY_RE.search(ln)
        if m:
            hard_fails.append({
                "rule": "V1.zawgyi",
                "line": idx,
                "detail": f"Zawgyi-only codepoint U+{ord(m.group(0)):04X} found",
            })
        for zm in ZAWGYI_ZERO_RE.finditer(ln):
            if "\u101d" in zm.group(0):
                hard_fails.append({
                    "rule": "V11.zawgyi_zero",
                    "line": idx,
                    "detail": f"Letter ဝ (U+101D) used inside digit sequence '{zm.group(0)}'",
                })

    # Register consistency & v2.0 anti-translationese fluency audit
    in_fence = False
    prose_words = 0
    heading_leak_count = 0
    literary_leak_count = 0
    nominaliser_count = 0
    spoken_leak_count = 0
    thuma_count = 0
    thuma_lines: list[int] = []
    thin_count = 0
    thin_lines: list[int] = []
    hmu_words: list[str] = []
    haa_count = 0
    cop_bloat_hits = 0
    cop_bloat_lines: list[int] = []
    copula_ending_count = 0

    paragraphs: list[tuple[int, str]] = []
    cur_para_lines: list[str] = []
    cur_para_start = 0

    def _flush_para() -> None:
        nonlocal cur_para_lines, cur_para_start
        if cur_para_lines:
            paragraphs.append((cur_para_start, " ".join(cur_para_lines)))
            cur_para_lines = []
            cur_para_start = 0

    for idx, ln in enumerate(cleaned.splitlines(), start=1):
        s = ln.strip()
        if s.startswith("```"):
            _flush_para()
            in_fence = not in_fence
            continue
        if in_fence or not s or s.startswith(("![", "|", "<!--")) or re.fullmatch(r"[-*_]{3,}", s):
            _flush_para()
            continue

        if s.startswith("#"):
            _flush_para()
            if register == "modern":
                heading_body = re.sub(r"^#+\s*", "", s)
                h_no_quotes = re.sub(r"“[^”]*”|\"[^\"]*\"", "", heading_body)
                if (
                    re.search(r"သည်(?:[။၊\s()]|$)", h_no_quotes)
                    or re.search(r"၏(?:[။၊\s()]|$)", h_no_quotes)
                    or "များဆိုင်ရာ" in h_no_quotes
                ):
                    heading_leak_count += 1
                    warnings.append({
                        "rule": "REG.heading_literary_leak",
                        "line": idx,
                        "detail": "Literary marker ('သည်'/'၏'/'များဆိုင်ရာ') found in modern heading",
                    })
                if "ခြင်း" in h_no_quotes:
                    nominaliser_count += 1
                    warnings.append({
                        "rule": "REG.nominaliser",
                        "line": idx,
                        "detail": "Literary AI nominaliser 'ခြင်း' found in heading (prefer 'တာ')",
                    })
                t_hits = THUMA_RE.findall(heading_body)
                if t_hits:
                    thuma_count += len(t_hits)
                    thuma_lines.append(idx)
            continue

        if not cur_para_lines:
            cur_para_start = idx
        cur_para_lines.append(s)

        prose_words += len(s.split())
        # Remove quoted dialogue spans so dialogue quotes remain exempt from narration rules
        no_quotes = re.sub(r"“[^”]*”|\"[^\"]*\"", "", s)

        if register == "modern":
            if "ခြင်း" in no_quotes:
                nominaliser_count += 1
                warnings.append({
                    "rule": "REG.nominaliser",
                    "line": idx,
                    "detail": "Literary AI nominaliser 'ခြင်း' found in modern register narration (prefer 'တာ')",
                })
            if re.search(r"သည်(?:[။\s]|$)", no_quotes) or re.search(r"၏(?:[။\s]|$)", no_quotes):
                literary_leak_count += 1
                warnings.append({
                    "rule": "REG.literary_leak",
                    "line": idx,
                    "detail": "Literary final 'သည်'/'၏' found outside quotes in modern narration",
                })
            t_hits = THUMA_RE.findall(s)
            if t_hits:
                thuma_count += len(t_hits)
                thuma_lines.append(idx)
            thin_hits = THIN_RE.findall(no_quotes)
            if thin_hits:
                thin_count += len(thin_hits)
                thin_lines.append(idx)
            hmu_words.extend(HMU_WORD_RE.findall(s))
            haa_count += len(HAA_TOPIC_RE.findall(s))
            c_hits = COPULA_BLOAT_RE.findall(no_quotes)
            if c_hits:
                cop_bloat_hits += len(c_hits)
                cop_bloat_lines.append(idx)
            copula_ending_count += len(re.findall(r"ဖြစ်(?:ပါ)?တယ်", no_quotes))
        elif register == "literary":
            if re.search(r"(?:ပါ)?တယ်(?:[။\s]|$)", no_quotes):
                spoken_leak_count += 1
                warnings.append({
                    "rule": "REG.spoken_leak",
                    "line": idx,
                    "detail": "Spoken 'တယ်' ending found outside quotes in literary narration",
                })

    _flush_para()

    hmu_count = len(hmu_words)
    hmu_per_100w = round((hmu_count / max(1, prose_words)) * 100, 2)
    haa_per_100w = round((haa_count / max(1, prose_words)) * 100, 2)
    copula_per_100w = round((copula_ending_count / max(1, prose_words)) * 100, 2)

    para_haa_lines: list[int] = []
    sat_paras: list[tuple[int, int, int]] = []
    if register == "modern":
        for p_line, p_text in paragraphs:
            if len(HAA_TOPIC_RE.findall(p_text)) >= 3:
                para_haa_lines.append(p_line)
            we_cnt = len(re.findall(r"ကျွန်တော်တို့", p_text))
            thuto_cnt = len(re.findall(r"သူတို့", p_text))
            if we_cnt >= 4 or thuto_cnt >= 3:
                sat_paras.append((p_line, we_cnt, thuto_cnt))

        if thuma_count > 0:
            line_preview = ", ".join(str(x) for x in thuma_lines[:12])
            warnings.append({
                "rule": "REG.calqued_pronoun_thuma",
                "line": thuma_lines[0],
                "detail": f"Calqued pronoun 'သူမ' used {thuma_count}x (lines {line_preview}) — prefer 'သူ'/'သူ့', name/role, or pro-drop",
            })
        if thin_count > 0:
            line_preview = ", ".join(str(x) for x in thin_lines[:12])
            warnings.append({
                "rule": "REG.stiff_pronoun_thin",
                "line": thin_lines[0],
                "detail": f"Stiff 'သင်/သင့်' used {thin_count}x outside quotes (lines {line_preview}) — prefer 'ကိုယ်'/'ကိုယ့်', pro-drop, or 'ကျွန်တော်တို့'",
            })
        if prose_words >= 150 and hmu_per_100w > 2.5:
            top_hmu = ", ".join(f"{w} ({c})" for w, c in Counter(hmu_words).most_common(6))
            warnings.append({
                "rule": "STYLE.hmu_density",
                "line": 0,
                "detail": f"High 'မှု' nominalisation density: {hmu_count}x ({hmu_per_100w}/100w > 2.5); unpack into living verbs ({top_hmu})",
            })
        if (prose_words >= 150 and haa_per_100w > 2.2) or para_haa_lines:
            para_note = f"; >=3 'ဟာ ' in paragraph line(s) {', '.join(str(x) for x in para_haa_lines[:8])}" if para_haa_lines else ""
            warnings.append({
                "rule": "STYLE.haa_monotony",
                "line": para_haa_lines[0] if para_haa_lines else 0,
                "detail": f"Topic marker 'ဟာ' overuse ({haa_count}x, {haa_per_100w}/100w{para_note}) — rotate with 'ဆိုတာ', 'ကတော့', 'က', or Ø",
            })
        if cop_bloat_hits > 0 or (prose_words >= 150 and copula_per_100w > 1.5):
            cop_line = cop_bloat_lines[0] if cop_bloat_lines else 0
            warnings.append({
                "rule": "STYLE.copula_bloat",
                "line": cop_line,
                "detail": f"Heavy copula padding ({cop_bloat_hits} padded 'တာ/မှာ ဖြစ်ပါတယ်'; {copula_ending_count}x 'ဖြစ်(ပါ)တယ်', {copula_per_100w}/100w) — trim to '...တာပါ' / '...ပါတယ်'",
            })
        if sat_paras:
            sat_desc = ", ".join(f"L{ln}(ကျွန်တော်တို့:{w},သူတို့:{t})" for ln, w, t in sat_paras[:6])
            warnings.append({
                "rule": "STYLE.pronoun_saturation",
                "line": sat_paras[0][0],
                "detail": f"Pronoun saturation in paragraph(s) {sat_desc} — apply pro-drop or demonstratives ('အဲဒါတွေ')",
            })

    # Compute deterministic Fluency Score (0-100)
    score = 100.0
    score -= len(hard_fails) * 20.0
    if register == "modern":
        score -= thuma_count * 3.0
        score -= thin_count * 2.0
        score -= (literary_leak_count + nominaliser_count + heading_leak_count) * 5.0
        if prose_words >= 150 and hmu_per_100w > 2.2:
            score -= min(15.0, (hmu_per_100w - 2.2) * 5.0)
        if prose_words >= 150 and haa_per_100w > 2.0:
            score -= min(15.0, (haa_per_100w - 2.0) * 5.0)
        score -= len(para_haa_lines) * 3.0
        score -= len(sat_paras) * 3.0
        cop_density_pen = max(0.0, copula_per_100w - 1.5) * 4.0 if prose_words >= 150 else 0.0
        score -= min(12.0, cop_bloat_hits * 2.0 + cop_density_pen)
    elif register == "literary":
        score -= spoken_leak_count * 5.0
    fluency_score = max(0, min(100, round(score)))

    fluency_metrics = {
        "prose_words": prose_words,
        "thuma_count": thuma_count,
        "thin_count": thin_count,
        "hmu_count": hmu_count,
        "hmu_per_100w": hmu_per_100w,
        "haa_count": haa_count,
        "haa_per_100w": haa_per_100w,
        "haa_monotony_paragraphs": len(para_haa_lines),
        "copula_bloat_hits": cop_bloat_hits,
        "copula_per_100w": copula_per_100w,
        "pronoun_saturated_paragraphs": len(sat_paras),
        "heading_literary_leaks": heading_leak_count,
        "literary_leaks": literary_leak_count,
        "nominaliser_leaks": nominaliser_count,
    }

    # Glossary compliance check
    if glossary_entries:
        check_scope = filter_glossary_for_text(glossary_entries, source_text) if source_text else glossary_entries
        missing_terms: list[str] = []
        for g in check_scope:
            if g["my"] not in cleaned:
                missing_terms.append(f"{g['en']} -> {g['my']}")
        if missing_terms:
            warnings.append({
                "rule": "GLOSSARY.missing",
                "line": 0,
                "detail": f"Expected glossary translations missing from prose: {', '.join(missing_terms[:8])}",
            })

    # Untranslated English prose leak check (paragraphs > 20 words that are >70% ASCII words)
    in_fence = False
    for idx, ln in enumerate(cleaned.splitlines(), start=1):
        s = ln.strip()
        if s.startswith("```"):
            in_fence = not in_fence
            continue
        if in_fence or not s or s.startswith(("#", "![", "|", "<!--")):
            continue
        # Strip inline markdown links
        s_plain = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", s)
        latin_words = re.findall(r"\b[A-Za-z]{2,}\b", s_plain)
        my_chars = len(re.findall(r"[\u1000-\u104F]", s_plain))
        if len(latin_words) >= 20 and my_chars < 10:
            warnings.append({
                "rule": "V8.untranslated_block",
                "line": idx,
                "detail": f"Line appears untranslated ({len(latin_words)} English words, {my_chars} Myanmar chars)",
            })

    return {
        "cleaned_text": cleaned,
        "status": "fail" if hard_fails else ("repaired" if fixes_summary else "ok"),
        "fluency_score": fluency_score,
        "fluency_metrics": fluency_metrics,
        "fixes": fixes_summary,
        "hard_fails": hard_fails,
        "warnings": warnings,
    }


def cmd_clean(args: argparse.Namespace) -> int:
    p = Path(args.md_file)
    if not p.exists():
        print(f"Markdown file not found: {p}", file=sys.stderr)
        return 1
    raw = p.read_text(encoding="utf-8")
    glossary = parse_glossary_file(args.glossary)
    src_text = Path(args.source).read_text(encoding="utf-8") if getattr(args, "source", None) else None

    res = clean_burmese_markdown(raw, register=args.register, glossary_entries=glossary, source_text=src_text)
    if args.in_place:
        p.write_text(res["cleaned_text"], encoding="utf-8")

    summary = {k: v for k, v in res.items() if k != "cleaned_text"}
    if args.json:
        print(json.dumps(summary, ensure_ascii=False, indent=2))
    else:
        print(f"Status: {summary['status']} | Fluency: {summary['fluency_score']}/100 | Fixes: {summary['fixes']}")
        for f in summary["hard_fails"]:
            print(f"  [FAIL] line {f['line']} {f['rule']}: {f['detail']}")
        for w in summary["warnings"]:
            print(f"  [WARN] line {w['line']} {w['rule']}: {w['detail']}")
    return 1 if summary["hard_fails"] else 0


# ---------------------------------------------------------------------------
# Instant-Next Hidden Buffer (pack-buffer / unpack-buffer)
# ---------------------------------------------------------------------------

def cmd_pack_buffer(args: argparse.Namespace) -> int:
    md_path = Path(args.md)
    if not md_path.exists():
        print(f"Markdown file not found: {md_path}", file=sys.stderr)
        return 1
    out_zip = Path(args.out)
    out_zip.parent.mkdir(parents=True, exist_ok=True)
    md_text = md_path.read_text(encoding="utf-8")

    # Find referenced assets like assets/ch_05_img_01.png
    assets_root = Path(args.assets_dir) if args.assets_dir else (md_path.parent / "assets")
    referenced = sorted(set(re.findall(r"assets/([A-Za-z0-9._-]+)", md_text)))
    packed_assets: list[str] = []

    new_glossary = parse_glossary_file(args.new_glossary) if args.new_glossary else []
    word_count = len(md_text.split())
    reading_minutes = args.reading_minutes if args.reading_minutes is not None else max(2, round(word_count / 180))

    meta = {
        "chapter": int(args.chapter),
        "title": args.title,
        "tab_title": args.tab_title,
        "md_filename": md_path.name,
        "word_count": word_count,
        "reading_minutes": reading_minutes,
        "recap": args.recap or "",
        "new_glossary": new_glossary,
        "assets": [],
    }

    with zipfile.ZipFile(out_zip, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr(md_path.name, md_text.encode("utf-8"))
        for fname in referenced:
            candidate = assets_root / fname
            if not candidate.exists():
                candidate = md_path.parent / "assets" / fname
            if candidate.exists() and candidate.is_file():
                rel = f"assets/{fname}"
                zf.write(candidate, arcname=rel)
                packed_assets.append(rel)
        meta["assets"] = packed_assets
        zf.writestr("meta.json", json.dumps(meta, ensure_ascii=False, indent=2).encode("utf-8"))

    print(json.dumps({"buffer_zip": str(out_zip), **meta}, ensure_ascii=False, indent=2))
    return 0


def _unpack_zip_safe(zip_path: Path, out_dir: Path) -> dict[str, Any]:
    out_dir.mkdir(parents=True, exist_ok=True)
    out_root = out_dir.resolve()

    with zipfile.ZipFile(zip_path, "r") as zf:
        for info in zf.infolist():
            name = info.filename
            # Zip-slip & symlink defense
            if name and (name.startswith(("/", "\\")) or ":" in Path(name).parts[0]):
                raise ValueError(f"Unsafe zip member path: {name}")
            parts = Path(name).parts
            if any(p in ("..", "") for p in parts):
                raise ValueError(f"Unsafe zip traversal path: {name}")
            mode = (info.external_attr >> 16) & 0o170000
            if mode == 0o120000:
                raise ValueError(f"Symlink entry disallowed in buffer zip: {name}")
            dest = (out_root / name).resolve()
            if dest != out_root and out_root not in dest.parents:
                raise ValueError(f"Path escapes output directory: {name}")
        for info in zf.infolist():
            dest = (out_root / info.filename).resolve()
            if info.is_dir():
                dest.mkdir(parents=True, exist_ok=True)
            else:
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_bytes(zf.read(info.filename))

    meta_path = out_root / "meta.json"
    if not meta_path.exists():
        raise ValueError("Buffer zip missing meta.json")
    meta = json.loads(meta_path.read_text(encoding="utf-8"))
    md_file = out_root / meta["md_filename"]
    return {
        **meta,
        "md_file": str(md_file),
        "assets": [str(out_root / a) for a in meta.get("assets", [])],
    }


def cmd_unpack_buffer(args: argparse.Namespace) -> int:
    zip_path = Path(args.zip_file)
    if not zip_path.exists():
        print(f"Buffer zip not found: {zip_path}", file=sys.stderr)
        return 1
    payload = _unpack_zip_safe(zip_path, Path(args.out_dir))
    print(json.dumps(payload, ensure_ascii=False, indent=2))
    return 0


def _extract_tab_id(obj: Any) -> str:
    if isinstance(obj, dict):
        for key in ("tabId", "tab_id"):
            val = obj.get(key)
            if isinstance(val, str) and val:
                return val
        for val in obj.values():
            found = _extract_tab_id(val)
            if found:
                return found
    elif isinstance(obj, list):
        for item in obj:
            found = _extract_tab_id(item)
            if found:
                return found
    return ""


def cmd_promote_buffer(args: argparse.Namespace) -> int:
    """
    Atomically promote all ready .buffer.zip files from Drive _buffer/ into
    Google Doc tabs in one call (download -> unpack -> create-tab -> import-md
    with embedded assets -> format Noto Sans Myanmar -> trash consumed zip).
    """
    work_root = Path(args.work_dir)
    work_root.mkdir(parents=True, exist_ok=True)

    ls_raw = subprocess.check_output(
        ["gdrive", "readonly", "ls", args.buffer_dir_id, "--json"],
        text=True,
    )
    parsed = json.loads(ls_raw) if ls_raw.strip() else []
    files = parsed if isinstance(parsed, list) else parsed.get("files", [])
    zips = sorted(
        (f for f in files if str(f.get("name", "")).endswith(".buffer.zip")),
        key=lambda f: str(f.get("name", "")),
    )

    if not zips:
        result = {"doc_id": args.doc_id, "empty_buffer": True, "promoted": []}
        if args.json:
            print(json.dumps(result, ensure_ascii=False, indent=2))
        else:
            print("Buffer is empty; no ready .buffer.zip files found.")
        return 0

    promoted: list[dict[str, Any]] = []
    for zf_entry in zips:
        zip_id = str(zf_entry["id"])
        zip_name = str(zf_entry["name"])
        local_zip = work_root / zip_name
        extract_dir = work_root / zip_name.replace(".buffer.zip", "")
        if extract_dir.exists():
            shutil.rmtree(extract_dir)

        subprocess.run(
            ["gdrive", "readonly", "download", zip_id, "-o", str(local_zip)],
            check=True,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )
        meta = _unpack_zip_safe(local_zip, extract_dir)
        tab_title = str(meta["tab_title"])

        tab_out = subprocess.check_output(
            ["gdocs", "mutate", "create-tab", args.doc_id, "--title", tab_title, "--json"],
            text=True,
        )
        tab_id = _extract_tab_id(json.loads(tab_out) if tab_out.strip() else {})
        if not tab_id:
            doc_info = json.loads(
                subprocess.check_output(["gdocs", "readonly", "info", args.doc_id, "--json"], text=True)
            )
            for t in reversed(doc_info.get("tabs", [])):
                props = t.get("tabProperties", {})
                if props.get("title") == tab_title and props.get("tabId"):
                    tab_id = str(props["tabId"])
                    break
        if not tab_id:
            raise RuntimeError(f"Failed to determine created tabId for '{tab_title}'")

        subprocess.run(
            [
                "gdocs", "mutate", "import-md", meta["md_filename"],
                "--update", args.doc_id,
                "--tab", tab_id,
                "--auto-fit-tables",
            ],
            cwd=str(extract_dir),
            check=True,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )
        subprocess.run(
            [
                "gdocs", "mutate", "format-named-styles", args.doc_id,
                "--tab", tab_id,
                "--style-type", "NORMAL_TEXT",
                "--font-family", "Noto Sans Myanmar",
                "--font-size", "12.5",
                "--text-color", "#202124",
            ],
            check=True,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )
        subprocess.run(
            ["gdrive", "mutate", "trash", zip_id],
            check=True,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )

        promoted.append({
            "chapter": meta.get("chapter"),
            "title": meta.get("title"),
            "tab_title": tab_title,
            "tab_id": tab_id,
            "tab_url": f"https://docs.google.com/document/d/{args.doc_id}/edit?tab={tab_id}",
            "word_count": meta.get("word_count"),
            "reading_minutes": meta.get("reading_minutes"),
            "recap": meta.get("recap", ""),
            "new_glossary": meta.get("new_glossary", []),
        })

    result = {"doc_id": args.doc_id, "empty_buffer": False, "promoted": promoted}
    if args.json:
        print(json.dumps(result, ensure_ascii=False, indent=2))
    else:
        for item in promoted:
            print(f"Promoted {item['tab_title']} -> {item['tab_url']}")
    return 0


# ---------------------------------------------------------------------------
# Built-in unit tests
# ---------------------------------------------------------------------------

def cmd_test(_: argparse.Namespace) -> int:
    with tempfile.TemporaryDirectory(prefix="book_tool_test_") as td:
        tmp = Path(td)

        # 1. Synthetic EPUB test (spine order, nav TOC, large vs tiny PNG filtering)
        epub_path = tmp / "sample.epub"
        big_png = _make_png(160, 140)
        tiny_png = _make_png(16, 16)
        with zipfile.ZipFile(epub_path, "w") as zf:
            zf.writestr("META-INF/container.xml", '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>')
            zf.writestr("OEBPS/content.opf", '''<?xml version="1.0"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>Test Mental Book</dc:title>
    <dc:creator>Test Author</dc:creator>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/>
    <item id="ch2" href="ch2.xhtml" media-type="application/xhtml+xml"/>
    <item id="img1" href="images/diagram.png" media-type="image/png"/>
    <item id="icon" href="images/icon.png" media-type="image/png"/>
  </manifest>
  <spine>
    <itemref idref="ch1"/>
    <itemref idref="ch2"/>
  </spine>
</package>''')
            zf.writestr("OEBPS/nav.xhtml", '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><ol><li><a href="ch1.xhtml">Chapter One: Maps</a></li><li><a href="ch2.xhtml">Chapter Two: Competence</a></li></ol></nav></body></html>')
            words_1 = " ".join(["First principles help us map reality accurately."] * 10)
            words_2 = " ".join(["Circle of competence keeps our decisions grounded."] * 10)
            zf.writestr("OEBPS/ch1.xhtml", f'<html xmlns="http://www.w3.org/1999/xhtml"><body><h1>Chapter One: Maps</h1><p>{words_1}</p><img src="images/diagram.png" alt="Map Diagram"/><img src="images/icon.png" alt="Tiny"/></body></html>')
            zf.writestr("OEBPS/ch2.xhtml", f'<html xmlns="http://www.w3.org/1999/xhtml"><body><h1>Chapter Two: Competence</h1><p>{words_2}</p></body></html>')
            zf.writestr("OEBPS/images/diagram.png", big_png)
            zf.writestr("OEBPS/images/icon.png", tiny_png)

        ep_info = inspect_epub(epub_path)
        assert ep_info.title == "Test Mental Book"
        assert ep_info.author == "Test Author"
        assert ep_info.total_chapters == 2
        assert ep_info.chapters[0].title == "Chapter One: Maps"
        assert ep_info.chapters[0].image_count == 1  # tiny icon skipped!

        # 2. Glossary filtering + EPUB extraction test
        g_file = tmp / "glossary.md"
        g_file.write_text(
            "| English | Burmese |\n|---|---|\n"
            "| First principles | ပထမအခြေခံမူ |\n"
            "| Circle of competence | ကျွမ်းကျင်မှု စက်ဝိုင်း |\n",
            encoding="utf-8",
        )
        out_ep = tmp / "out_ep"
        assert cmd_extract(argparse.Namespace(file_path=str(epub_path), chapters="1", out_dir=str(out_ep), glossary=str(g_file))) == 0
        pkt = (out_ep / "ch_01_packet.md").read_text(encoding="utf-8")
        assert "First principles -> ပထမအခြေခံမူ" in pkt
        assert "Circle of competence" not in pkt  # only in ch2!
        assert (out_ep / "assets" / "ch_01_img_01.png").exists()

        # 3. Synthetic PDF test + skip_opener_cover test (if PyMuPDF installed)
        if pymupdf is not None:
            pdf_path = tmp / "sample.pdf"
            cover_png = _make_png(600, 800)
            doc = pymupdf.open()
            p0 = doc.new_page()
            p0.insert_image(pymupdf.Rect(0, 0, 595, 842), stream=cover_png)
            p1 = doc.new_page()
            p1.insert_text((72, 72), "Chapter 1: Thinking Clear", fontsize=18)
            p1.insert_text((72, 120), "Mental models help us navigate complex systems every day. " * 6, fontsize=11)
            p1.insert_image(pymupdf.Rect(72, 260, 260, 420), stream=big_png)
            p2 = doc.new_page()
            p2.insert_text((72, 72), "Chapter 2: Inversion", fontsize=18)
            p2.insert_text((72, 120), "Invert, always invert when solving hard problems. " * 6, fontsize=11)
            doc.set_toc([[1, "Chapter 1: Thinking Clear", 1], [1, "Chapter 2: Inversion", 3]])
            doc.save(str(pdf_path))
            doc.close()

            pdf_info = inspect_pdf(pdf_path)
            assert pdf_info.total_chapters == 2
            assert pdf_info.chapters[0].title == "Chapter 1: Thinking Clear"
            out_pdf = tmp / "out_pdf"
            assert cmd_extract(argparse.Namespace(
                file_path=str(pdf_path), chapters="1", out_dir=str(out_pdf), glossary=None, skip_opener_cover=True
            )) == 0
            assert "Mental models" in (out_pdf / "ch_01_source.md").read_text(encoding="utf-8")
            # Cover portrait image skipped; only diagram image extracted!
            assert (out_pdf / "assets" / "ch_01_img_01.png").exists()
            assert not (out_pdf / "assets" / "ch_01_img_02.png").exists()

        # 4. Burmese linter & repair tests (V1-V11 + MLF spacing + Register)
        sample_bad = (
            "ဒီ systemကို နားလည် ပါ တယ်.\n"
            "ပြင်းထန်တဲ့ လေ့ကျင့်မှု နဲ့ ပါတီ ပွဲ.\n"
            "နောက်မှ ပြန်ပြောမယ်နော့ ။။\n"
            "```python\nx = 'systemကို'\n```\n"
            "“သူသည် လာမည်” လို့ ပြော ပါတယ်.\n"
        )
        res = clean_burmese_markdown(sample_bad, register="modern")
        cleaned = res["cleaned_text"]
        assert not res["hard_fails"]
        assert "ဒီ system ကို နားလည်ပါတယ်။" in cleaned
        assert "လေ့ကျင့်မှု" in cleaned  # must NOT false-join လေ inside လေ့ကျင့်မှု!
        assert "ပါတီ" in cleaned
        assert "ပြန်ပြောမယ်နော်။" in cleaned
        assert "x = 'systemကို'" in cleaned  # code block untouched!
        assert "“သူသည် လာမည်” လို့ ပြောပါတယ်။" in cleaned
        assert not any(w["rule"] == "REG.literary_leak" for w in res["warnings"])  # quoted သည် exempt!

        # Zawgyi V1 & V11 hard-fail tests
        zg_res = clean_burmese_markdown("အကျီၤချုပ်တဲ့ ၂၀၂ဝ", register="modern")
        rules_failed = {f["rule"] for f in zg_res["hard_fails"]}
        assert "V1.zawgyi" in rules_failed
        assert "V11.zawgyi_zero" in rules_failed

        # Modern register warning test
        lit_leak = clean_burmese_markdown("ဒီနည်းလမ်းကို အသုံးပြုခြင်း ဖြစ်သည်။", register="modern")
        warn_rules = {w["rule"] for w in lit_leak["warnings"]}
        assert "REG.nominaliser" in warn_rules
        assert "REG.literary_leak" in warn_rules

        # 4b. v2.0 Anti-Translationese & Fluency Scorecard tests
        trans_heavy = (
            "## မြေပုံသည် နယ်မြေအစစ် မဟုတ်\n"
            "## မက်လုံးများဆိုင်ရာ ပြဿနာ\n\n"
            "သူမက သူမရဲ့ ကျွမ်းကျင်မှု စက်ဝိုင်းထဲမှာ နေထိုင်မှု လုပ်နေတာ ဖြစ်ပါတယ်။ "
            "ဒီနည်းလမ်းဟာ အသုံးဝင်ပြီး သင့်ရဲ့ ဆုံးဖြတ်ချက်ချမှုဟာ ကောင်းမွန်လာမှာ ဖြစ်ပါတယ်။ "
            "ပြဿနာဟာ ကြီးမားနေပေမဲ့ သင်ဟာ ကြိုးစားမှု ဆက်လုပ်ရမှာပါ။\n\n"
            "ကျွန်တော်တို့ တွေးကြည့်ရင် ကျွန်တော်တို့ သိတာထက် ကျွန်တော်တို့ မသိတာ များလို့ ကျွန်တော်တို့ သတိထားရပါမယ်။ "
            "သူတို့က မြေပုံတွေ ဖြစ်ပြီး သူတို့က ကူညီပေးသလို သူတို့က လမ်းညွှန်ပေးပါတယ်။\n\n"
            + ("စီမံခန့်ခွဲမှု တိုးတက်မှု ဖွံ့ဖြိုးမှု အကောင်အထည်ဖော်မှု နားလည်မှု စွမ်းဆောင်မှု လုပ်ဆောင်မှု ပူးပေါင်းမှု " * 15)
        )
        t_res = clean_burmese_markdown(trans_heavy, register="modern")
        t_rules = {w["rule"] for w in t_res["warnings"]}
        assert "REG.heading_literary_leak" in t_rules
        assert "REG.calqued_pronoun_thuma" in t_rules
        assert "REG.stiff_pronoun_thin" in t_rules
        assert "STYLE.hmu_density" in t_rules
        assert "STYLE.haa_monotony" in t_rules
        assert "STYLE.copula_bloat" in t_rules
        assert "STYLE.pronoun_saturation" in t_rules
        assert t_res["fluency_score"] < 70

        clean_native = (
            "## မြေပုံဆိုတာ နယ်မြေအစစ် မဟုတ်ပါ\n"
            "## မက်လုံးပေးစနစ်ရဲ့ ပြဿနာ\n\n"
            "သူများစကား နားမယောင်ဘဲ ဘယ်သူမှ မတုပနိုင်တဲ့ သူမတူတဲ့ စွမ်းရည်နဲ့ သူ ကြိုးစားခဲ့ပါတယ်။ "
            "သင်ယူချင်စိတ် ရှိရင် သင့်တော်တဲ့ လမ်းကြောင်းကို ကိုယ်တိုင် ရှာတွေ့မှာပါ။ "
            "“သင် ဘာလုပ်ချင်လဲ” လို့ မေးတဲ့အခါ မစ္စစ် ဘီက မြန်မြန်ဆန်ဆန် ဖြေလိုက်ပါတယ်။\n"
        )
        n_res = clean_burmese_markdown(clean_native, register="modern")
        n_rules = {w["rule"] for w in n_res["warnings"]}
        assert "REG.calqued_pronoun_thuma" not in n_rules  # သူများ / ဘယ်သူမှ / သူမတူ must NOT false-trigger!
        assert "REG.stiff_pronoun_thin" not in n_rules     # သင်ယူ / သင့်တော် / quoted သင် must NOT false-trigger!
        assert "REG.heading_literary_leak" not in n_rules
        assert n_res["fluency_score"] >= 95

        # 5. Buffer pack & unpack round-trip + zip-slip guard
        buf_src = tmp / "buf_src"
        (buf_src / "assets").mkdir(parents=True)
        (buf_src / "assets" / "ch_05_img_01.png").write_bytes(big_png)
        buf_md = buf_src / "ch_05_my.md"
        buf_md.write_text("# ကျွမ်းကျင်မှု စက်ဝိုင်း\n\n![Diagram](assets/ch_05_img_01.png)\n\nနားလည်ပါတယ်။\n", encoding="utf-8")
        new_gl = buf_src / "new_terms.json"
        new_gl.write_text(json.dumps([{"en": "Circle of Competence", "my": "ကျွမ်းကျင်မှု စက်ဝိုင်း", "notes": "Ch 2"}]), encoding="utf-8")
        buf_zip = tmp / "ch_05.buffer.zip"
        assert cmd_pack_buffer(argparse.Namespace(
            md=str(buf_md), out=str(buf_zip), chapter=5, title="Circle of Competence",
            tab_title="📘 Ch 02: Circle of Competence", recap="အနှစ်ချုပ်",
            assets_dir=None, new_glossary=str(new_gl), reading_minutes=None,
        )) == 0
        assert buf_zip.exists()

        unpack_dir = tmp / "buf_unpacked"
        assert cmd_unpack_buffer(argparse.Namespace(zip_file=str(buf_zip), out_dir=str(unpack_dir), json=True)) == 0
        assert (unpack_dir / "ch_05_my.md").exists()
        assert (unpack_dir / "assets" / "ch_05_img_01.png").exists()
        meta = json.loads((unpack_dir / "meta.json").read_text(encoding="utf-8"))
        assert meta["tab_title"] == "📘 Ch 02: Circle of Competence"
        assert len(meta["new_glossary"]) == 1

        # Zip-slip guard test
        evil_zip = tmp / "evil.zip"
        with zipfile.ZipFile(evil_zip, "w") as zf:
            zf.writestr("../escape.txt", "bad")
        try:
            cmd_unpack_buffer(argparse.Namespace(zip_file=str(evil_zip), out_dir=str(tmp / "evil_out"), json=True))
            raise AssertionError("Expected zip-slip rejection")
        except ValueError:
            pass

        # 6. promote-buffer CLI parser & tabId extraction test
        p_args = _build_parser().parse_args([
            "promote-buffer", "--doc-id", "DOC_123", "--buffer-dir-id", "BUF_456", "--json"
        ])
        assert p_args.cmd == "promote-buffer"
        assert p_args.doc_id == "DOC_123"
        assert p_args.buffer_dir_id == "BUF_456"
        assert p_args.work_dir == "/tmp/saroaksin_promote"
        assert p_args.json is True
        assert _extract_tab_id({"tab": {"tabProperties": {"tabId": "t.abc123"}}}) == "t.abc123"

    print("ALL TESTS PASSED")
    return 0


def _make_png(w: int, h: int) -> bytes:
    """Minimal valid uncompressed RGB PNG generator using Python stdlib only."""
    import struct
    import zlib

    def chunk(ctype: bytes, data: bytes) -> bytes:
        return struct.pack("!I", len(data)) + ctype + data + struct.pack("!I", zlib.crc32(ctype + data) & 0xFFFFFFFF)

    ihdr = struct.pack("!IIBBBBB", w, h, 8, 2, 0, 0, 0)
    raw_rows = b"".join(b"\x00" + b"\x40\x80\xc0" * w for _ in range(h))
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw_rows)) + chunk(b"IEND", b"")


# ---------------------------------------------------------------------------
# CLI entrypoint
# ---------------------------------------------------------------------------

def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="EPUB/PDF extractor & Burmese QA tool")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_ins = sub.add_parser("inspect", help="Inspect EPUB or digital PDF TOC and chapter stats")
    p_ins.add_argument("file_path")
    p_ins.add_argument("--json", action="store_true")

    p_ext = sub.add_parser("extract", help="Extract selected chapters, filtered glossary, and diagrams")
    p_ext.add_argument("file_path")
    p_ext.add_argument("--chapters", required=True, help="e.g. 1, 1-2, 1,3, or pages:10-25")
    p_ext.add_argument("--out-dir", required=True)
    p_ext.add_argument("--glossary", default=None)
    p_ext.add_argument("--skip-opener-cover", action="store_true", help="Skip wordless portrait cover graphic on PDF chapter page 1")

    p_cln = sub.add_parser("clean", help="Run zero-token Burmese orthography, particle, and register QA")
    p_cln.add_argument("md_file")
    p_cln.add_argument("--in-place", action="store_true")
    p_cln.add_argument("--register", choices=["modern", "literary"], default="modern")
    p_cln.add_argument("--glossary", default=None)
    p_cln.add_argument("--source", default=None)
    p_cln.add_argument("--json", action="store_true")

    p_pack = sub.add_parser("pack-buffer", help="Pack translated chapter, assets, and metadata into a .buffer.zip")
    p_pack.add_argument("--md", required=True)
    p_pack.add_argument("--out", required=True)
    p_pack.add_argument("--chapter", type=int, required=True)
    p_pack.add_argument("--title", required=True)
    p_pack.add_argument("--tab-title", required=True)
    p_pack.add_argument("--recap", default="")
    p_pack.add_argument("--assets-dir", default=None)
    p_pack.add_argument("--new-glossary", default=None)
    p_pack.add_argument("--reading-minutes", type=int, default=None)

    p_unp = sub.add_parser("unpack-buffer", help="Safely extract a .buffer.zip and print metadata JSON")
    p_unp.add_argument("zip_file")
    p_unp.add_argument("--out-dir", required=True)
    p_unp.add_argument("--json", action="store_true")

    p_prom = sub.add_parser("promote-buffer", help="Atomically promote all .buffer.zip files from Drive _buffer/ into Google Doc tabs")
    p_prom.add_argument("--doc-id", required=True)
    p_prom.add_argument("--buffer-dir-id", required=True)
    p_prom.add_argument("--work-dir", default="/tmp/saroaksin_promote")
    p_prom.add_argument("--json", action="store_true")

    sub.add_parser("test", help="Run built-in unit tests")
    return parser


def main() -> int:
    parser = _build_parser()
    args = parser.parse_args()
    if args.cmd == "inspect":
        return cmd_inspect(args)
    if args.cmd == "extract":
        return cmd_extract(args)
    if args.cmd == "clean":
        return cmd_clean(args)
    if args.cmd == "pack-buffer":
        return cmd_pack_buffer(args)
    if args.cmd == "unpack-buffer":
        return cmd_unpack_buffer(args)
    if args.cmd == "promote-buffer":
        return cmd_promote_buffer(args)
    if args.cmd == "test":
        return cmd_test(args)
    return 1


if __name__ == "__main__":
    sys.exit(main())
