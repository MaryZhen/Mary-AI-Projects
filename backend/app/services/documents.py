"""Parse bounded in-memory documents and redact common contact details."""

import re
import zipfile
from copy import deepcopy
from io import BytesIO

from docx import Document
from docx.opc.constants import RELATIONSHIP_TYPE as RT
from docx.oxml.ns import qn
from pypdf import PdfReader

MAX_UPLOAD = 5 * 1024 * 1024
MAX_TEXT = 25000
MC = "{http://schemas.openxmlformats.org/markup-compatibility/2006}"


def select_word_layout(root):
    """Use one text-bearing layout, not every compatibility representation."""
    root = deepcopy(root)
    for alternate in list(root.iter(MC + "AlternateContent")):
        choices = alternate.findall(MC + "Choice")
        selected = next(
            (
                choice
                for choice in choices
                if any(node.text for node in choice.iter(qn("w:t")))
            ),
            alternate.find(MC + "Fallback"),
        )
        for branch in list(alternate):
            if branch is not selected:
                alternate.remove(branch)
    return root


def extract_word_text(document) -> str:
    """Read Word paragraphs including textboxes, nested tables and page furniture."""
    headers, footers = [], []
    seen_parts = set()
    for relation in document.part.rels.values():
        if relation.reltype not in {RT.HEADER, RT.FOOTER}:
            continue
        part = relation.target_part
        if part.partname in seen_parts:
            continue
        seen_parts.add(part.partname)
        (headers if relation.reltype == RT.HEADER else footers).append(part.element)

    lines = []
    for root in [*headers, document.element.body, *footers]:
        root = select_word_layout(root)
        current_row = None
        row_cells = {}

        def flush_row():
            if row_cells:
                lines.append(
                    "\t".join("\n".join(parts) for parts in row_cells.values())
                )
                row_cells.clear()

        for paragraph in root.iter(qn("w:p")):
            pieces = []
            for node in paragraph.iter():
                # A textbox may contain its own paragraphs. Read each only once.
                if node.tag not in {qn("w:t"), qn("w:tab"), qn("w:br")}:
                    continue
                if next(node.iterancestors(qn("w:p")), None) is not paragraph:
                    continue
                if node.tag == qn("w:t"):
                    pieces.append(node.text or "")
                else:
                    pieces.append("\t" if node.tag == qn("w:tab") else "\n")
            line = "".join(pieces).strip()
            if line:
                row = next(paragraph.iterancestors(qn("w:tr")), None)
                if row is not current_row:
                    flush_row()
                    current_row = row
                if row is not None:
                    cell = next(paragraph.iterancestors(qn("w:tc")), None)
                    row_cells.setdefault(cell, []).append(line)
                else:
                    lines.append(line)
        flush_row()
    return "\n\n".join(lines)


def parse_document(filename: str, data: bytes) -> str:
    if not data or len(data) > MAX_UPLOAD:
        raise ValueError("文件为空或超过5MB")
    try:
        if filename.lower().endswith(".docx"):
            with zipfile.ZipFile(BytesIO(data)) as archive:
                if (
                    sum(item.file_size for item in archive.infolist())
                    > 20 * 1024 * 1024
                ):
                    raise ValueError("文档解压后过大")
            document = Document(BytesIO(data))
            text = extract_word_text(document)
        elif filename.lower().endswith(".pdf"):
            reader = PdfReader(BytesIO(data))
            if reader.is_encrypted or len(reader.pages) > 20:
                raise ValueError("不支持加密PDF或超过20页的文件")
            parts = []
            for page in reader.pages:
                parts.append(page.extract_text() or "")
                if sum(map(len, parts)) > MAX_TEXT:
                    raise ValueError("解析文本过长，请精简到25000字符以内")
            text = "\n".join(parts)
        else:
            raise ValueError("仅支持DOCX或带文字层PDF")
    except ValueError:
        raise
    except Exception:
        raise ValueError("无法解析文件，请检查格式或改为粘贴文本") from None
    text = text.strip()
    if len(text) < 20:
        if filename.lower().endswith(".docx"):
            raise ValueError(
                "Word中未提取到足够文字（至少20字符）。"
                "请确认内容可选中复制；图片文字或特殊对象请转为普通文本，或直接粘贴。"
            )
        raise ValueError("PDF中未提取到足够文字，扫描件请先转为文字或直接粘贴")
    if len(text) > MAX_TEXT:
        raise ValueError("解析文本过长，请精简到25000字符以内")
    return text


def redact_contacts(text: str) -> str:
    text = re.sub(r"[\w.+-]+@[\w.-]+\.[a-zA-Z]{2,}", "[邮箱已隐藏]", text)
    return re.sub(r"(?<!\d)(?:\+?86[- ]?)?1[3-9]\d{9}(?!\d)", "[电话已隐藏]", text)
