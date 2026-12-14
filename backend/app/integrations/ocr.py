"""Local OCR: Windows built-in recognizer, or Tesseract on Linux."""

import os
import shutil
import struct
import subprocess
import tempfile
from pathlib import Path


def image_size(data):
    if data.startswith(b"\x89PNG\r\n\x1a\n") and len(data) >= 24:
        return (*struct.unpack(">II", data[16:24]), ".png")
    if data.startswith(b"\xff\xd8"):
        position = 2
        while position + 4 <= len(data):
            if data[position] != 255:
                break
            marker = data[position + 1]
            position += 2
            if marker == 255:
                position -= 1
                continue
            length = int.from_bytes(data[position : position + 2], "big")
            if length < 2 or position + length > len(data):
                break
            if marker in {0xC0, 0xC1, 0xC2} and length >= 7:
                height, width = struct.unpack(">HH", data[position + 3 : position + 7])
                return width, height, ".jpg"
            position += length
    raise ValueError("仅支持有效的PNG或JPG截图")


def screenshot_text(data: bytes) -> str:
    if not data or len(data) > 5 * 1024 * 1024:
        raise ValueError("截图为空或超过5MB")
    width, height, suffix = image_size(data)
    if (
        not width
        or not height
        or width * height > 16000000
        or max(width, height) > 10000
    ):
        raise ValueError("截图尺寸过大，请分成几张清晰截图上传")
    try:
        with tempfile.TemporaryDirectory(prefix="job-ocr-") as directory:
            path = Path(directory) / ("screenshot" + suffix)
            path.write_bytes(data)
            if os.name == "nt":
                command = [
                    "powershell.exe",
                    "-NoProfile",
                    "-NonInteractive",
                    "-ExecutionPolicy",
                    "Bypass",
                    "-File",
                    str(Path(__file__).with_name("windows_ocr.ps1")),
                    "-ImagePath",
                    str(path),
                ]
            else:
                executable = shutil.which("tesseract")
                if not executable:
                    raise ValueError("服务器尚未安装截图识别组件，请先粘贴岗位文字")
                command = [executable, str(path), "stdout", "-l", "chi_sim+eng"]
            result = subprocess.run(
                command,
                capture_output=True,
                timeout=25,
                encoding="utf-8",
                errors="replace",
                creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
            )
            if result.returncode:
                raise ValueError(
                    "截图识别失败，请裁剪过宽截图或换清晰图片，也可粘贴岗位文字"
                )
            text = result.stdout.strip()
    except subprocess.TimeoutExpired:
        raise ValueError("截图识别超时，请裁剪为较小的岗位内容截图") from None
    except OSError:
        raise ValueError("截图识别组件不可用，请直接粘贴岗位文字") from None
    if len(text) < 10:
        raise ValueError("截图中未识别到足够文字，请上传清晰的岗位截图")
    if len(text) > 15000:
        raise ValueError("截图文字过长，请只截取岗位职责与任职要求")
    return text
