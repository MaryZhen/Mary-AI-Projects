"""Read public job pages with pinned public IPs, bounded reads and redirects."""

import http.client
import ipaddress
import json
import re
import socket
import ssl
import time
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit

MAX_PAGE = 2 * 1024 * 1024


class PageText(HTMLParser):
    def __init__(self):
        super().__init__()
        self.hidden = 0
        self.parts = []
        self.scripts = []
        self.json_parts = None

    def handle_starttag(self, tag, attrs):
        if tag in {"script", "style", "nav", "footer", "noscript", "svg"}:
            self.hidden += 1
        if (
            tag == "script"
            and dict(attrs).get("type", "").lower() == "application/ld+json"
        ):
            self.json_parts = []
        if (
            tag in {"p", "div", "br", "li", "h1", "h2", "h3", "section"}
            and not self.hidden
        ):
            self.parts.append("\n")

    def handle_endtag(self, tag):
        if tag == "script" and self.json_parts is not None:
            self.scripts.append("".join(self.json_parts))
            self.json_parts = None
        if tag in {"script", "style", "nav", "footer", "noscript", "svg"}:
            self.hidden = max(0, self.hidden - 1)
        if tag in {"p", "div", "li", "h1", "h2", "h3", "section"} and not self.hidden:
            self.parts.append("\n")

    def handle_data(self, data):
        if self.json_parts is not None:
            self.json_parts.append(data)
        elif not self.hidden:
            self.parts.append(data)

    def text(self):
        return "\n".join(
            line.strip() for line in "".join(self.parts).splitlines() if line.strip()
        )


def extract_job_html(html):
    parser = PageText()
    parser.feed(html)

    def jobs(value, depth=0):
        if depth > 15:
            return
        if isinstance(value, list):
            for item in value:
                yield from jobs(item, depth + 1)
        elif isinstance(value, dict):
            kind = value.get("@type", [])
            if kind == "JobPosting" or isinstance(kind, list) and "JobPosting" in kind:
                yield value
            for child in value.values():
                if isinstance(child, (dict, list)):
                    yield from jobs(child, depth + 1)

    for script in parser.scripts:
        try:
            for job in jobs(json.loads(script)):
                description = job.get("description", "")
                if isinstance(description, str) and len(description) >= 20:
                    body = PageText()
                    body.feed(description)
                    title = job.get("title", "")
                    return (
                        title + "\n" if isinstance(title, str) else ""
                    ) + body.text()
        except ValueError, RecursionError:
            continue
    text = parser.text()
    if not any(
        word in text.lower()
        for word in [
            "岗位职责",
            "职位描述",
            "任职要求",
            "工作职责",
            "招聘要求",
            "requirements",
            "responsibilities",
            "qualifications",
        ]
    ):
        raise ValueError(
            "页面没有可直接读取的岗位正文，可能需要登录或验证；请粘贴文字或上传截图"
        )
    return text


def public_target(url):
    parsed = urlsplit(url)
    try:
        port = parsed.port or (443 if parsed.scheme == "https" else 80)
        host = parsed.hostname
        if (
            parsed.scheme not in {"http", "https"}
            or not host
            or parsed.username
            or parsed.password
            or port not in {80, 443}
        ):
            raise ValueError
        host = host.encode("idna").decode("ascii")
        addresses = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
        ips = [item[4][0] for item in addresses]
        if not ips or any(
            not ipaddress.ip_address(ip).is_global
            or ipaddress.ip_address(ip).is_multicast
            for ip in ips
        ):
            raise ValueError
    except ValueError, UnicodeError, OSError:
        raise ValueError("请输入可公开访问的HTTP或HTTPS岗位链接") from None
    return parsed, host, port, ips[0]


def fetch_job_page(url):
    for _ in range(4):
        parsed, host, port, ip = public_target(url)
        connection = http.client.HTTPConnection(host, port, timeout=8)
        response = None
        try:
            # Pin the validated IP so DNS cannot change between checks and the request.
            stream = socket.create_connection((ip, port), timeout=8)
            if parsed.scheme == "https":
                stream = ssl.create_default_context().wrap_socket(
                    stream, server_hostname=host
                )
            connection.sock = stream
            path = (parsed.path or "/") + ("?" + parsed.query if parsed.query else "")
            connection.request(
                "GET",
                path,
                headers={
                    "Host": host if port in {80, 443} else f"{host}:{port}",
                    "User-Agent": "JobResumeAI/0.1",
                    "Accept": "text/html",
                    "Accept-Encoding": "identity",
                },
            )
            response = connection.getresponse()
            if response.status in {301, 302, 303, 307, 308}:
                location = response.getheader("Location")
                if not location:
                    raise ValueError("岗位页面跳转无效，请粘贴岗位文字")
                url = urljoin(url, location)
                continue
            if response.status != 200:
                raise ValueError(
                    "无法读取岗位页面，可能需要登录或验证；请粘贴文字或上传截图"
                )
            content_type = response.getheader("Content-Type", "")
            if (
                "text/html" not in content_type
                and "application/xhtml+xml" not in content_type
            ):
                raise ValueError("该链接不是可读取的岗位网页")
            if response.getheader("Content-Encoding", "identity") != "identity":
                raise ValueError("网页编码暂不支持，请粘贴岗位文字")
            chunks = []
            length = 0
            deadline = time.monotonic() + 8
            while length <= MAX_PAGE:
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    raise TimeoutError
                stream.settimeout(remaining)
                chunk = response.read1(min(65536, MAX_PAGE + 1 - length))
                if not chunk:
                    break
                chunks.append(chunk)
                length += len(chunk)
            data = b"".join(chunks)
            if len(data) > MAX_PAGE:
                raise ValueError("岗位网页过大，请粘贴岗位正文")
            match = re.search(r"charset=([^;\s]+)", content_type, re.I)
            encoding = match[1].strip("\"'") if match else "utf-8"
            try:
                html = data.decode(encoding, errors="replace")
            except LookupError:
                html = data.decode("utf-8", errors="replace")
            text = extract_job_html(html).strip()
            if not 20 <= len(text) <= 15000:
                raise ValueError("提取内容为空或过长，请粘贴岗位职责和任职要求")
            return text
        except OSError, http.client.HTTPException:
            raise ValueError("岗位链接读取超时或失败，请粘贴文字或上传截图") from None
        finally:
            if response is not None:
                response.close()
            connection.close()
    raise ValueError("岗位页面跳转过多，请粘贴岗位文字")
