from io import BytesIO

import pytest
from docx import Document
from docx.oxml import parse_xml
from pypdf import PdfWriter

from app.services.documents import parse_document, redact_contacts


def docx_bytes(document):
    output = BytesIO()
    document.save(output)
    return output.getvalue()


def test_docx_textbox_text_is_extracted_once():
    document = Document()
    paragraph = document.add_paragraph("简历")
    paragraph.add_run()._r.append(
        parse_xml("""
        <w:pict xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
                 xmlns:v="urn:schemas-microsoft-com:vml">
          <v:shape><v:textbox><w:txbxContent>
            <w:p><w:r><w:t>使用React和TypeScript开发复杂业务系统，负责前端性能优化与自动化测试。</w:t></w:r></w:p>
          </w:txbxContent></v:textbox></v:shape>
        </w:pict>""")
    )
    text = parse_document("textbox.docx", docx_bytes(document))
    assert text.count("使用React") == 1
    assert "自动化测试" in text


def test_docx_nested_table_and_header_are_extracted():
    document = Document()
    document.sections[0].header.paragraphs[0].text = "示例求职者"
    table = document.add_table(rows=1, cols=1)
    nested = table.cell(0, 0).add_table(rows=1, cols=1)
    nested.cell(0, 0).text = "拥有多年开发经验，负责业务系统、接口联调和自动化测试。"
    text = parse_document("nested.docx", docx_bytes(document))
    assert "示例求职者" in text
    assert text.count("拥有多年开发经验") == 1


def test_word_table_metadata_stays_on_one_row_with_entry_boundaries():
    document = Document()
    document.add_paragraph("工作经历")
    table = document.add_table(rows=2, cols=3)
    for row, company in zip(table.rows, ["公司甲", "公司乙"], strict=True):
        for cell, value in zip(
            row.cells, [company, "工程师", "2020—2023"], strict=True
        ):
            cell.text = value
    text = parse_document("entries.docx", docx_bytes(document))
    assert "公司甲\t工程师\t2020—2023\n\n公司乙\t工程师\t2020—2023" in text


def test_short_word_file_has_word_specific_error():
    document = Document()
    document.add_paragraph("简历")
    with pytest.raises(ValueError, match="Word中未提取"):
        parse_document("short.docx", docx_bytes(document))


@pytest.mark.parametrize("choice_count", [0, 1, 2])
def test_word_compatibility_branches_are_not_read_together(choice_count):
    document = Document()
    sentence = "使用React开发业务系统，负责接口联调、性能优化和自动化测试。"
    paragraph = f"<w:p><w:r><w:t>{sentence}</w:t></w:r></w:p>"
    choices = "".join(
        f'<mc:Choice Requires="w">{paragraph}</mc:Choice>' for _ in range(choice_count)
    )
    alternate = parse_xml(
        "<mc:AlternateContent "
        'xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" '
        'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        f"{choices}<mc:Fallback>{paragraph}</mc:Fallback>"
        "</mc:AlternateContent>"
    )
    document.element.body.insert(0, alternate)
    assert parse_document("compatible.docx", docx_bytes(document)).count(sentence) == 1


def test_repeated_real_paragraphs_are_preserved():
    document = Document()
    sentence = "负责业务系统的前端开发、接口联调和自动化测试。"
    document.add_paragraph(sentence)
    document.add_paragraph(sentence)
    assert parse_document("repeated.docx", docx_bytes(document)).count(sentence) == 2


def test_contact_redaction():
    text = redact_contacts("邮箱 test@example.com 电话 13800138000，使用React")
    assert "test@example.com" not in text
    assert "13800138000" not in text
    assert "React" in text


def test_scanned_pdf_is_not_accepted_as_empty_resume():
    writer = PdfWriter()
    writer.add_blank_page(width=100, height=100)
    output = BytesIO()
    writer.write(output)
    with pytest.raises(ValueError, match="未提取"):
        parse_document("scan.pdf", output.getvalue())
