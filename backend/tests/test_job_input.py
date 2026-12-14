import json
import struct
from types import SimpleNamespace

import pytest

from app.integrations import job_page, ocr
from tests.conftest import register


def test_job_html_prefers_structured_posting_and_rejects_login_only():
    posting = {
        "@graph": [
            {
                "@type": "JobPosting",
                "title": "前端工程师",
                "description": (
                    "<p>岗位职责：使用React开发产品。</p>"
                    "<p>任职要求：熟悉TypeScript和SQL。</p>"
                ),
            }
        ]
    }
    html = (
        '<nav>无关导航</nav><script type="application/ld+json">'
        + json.dumps(posting)
        + "</script>"
    )
    result = job_page.extract_job_html(html)
    assert "TypeScript" in result and "前端工程师" in result
    assert "无关导航" not in result
    with pytest.raises(ValueError, match="登录"):
        job_page.extract_job_html("<h1>登录后查看更多</h1><script>任职要求</script>")


@pytest.mark.parametrize(
    "url",
    [
        "file:///etc/passwd",
        "http://127.0.0.1/a",
        "http://169.254.169.254/",
        "http://[::1]/",
        "http://example.com:8000/",
        "https://user:pass@example.com/",
    ],
)
def test_reject_nonpublic_link_targets(url):
    with pytest.raises(ValueError):
        job_page.public_target(url)


def test_revalidate_redirect_before_connecting_to_private_ip(monkeypatch):
    monkeypatch.setattr(
        job_page.socket,
        "getaddrinfo",
        lambda host, *a, **kw: [
            (
                2,
                1,
                6,
                "",
                ("93.184.216.34" if host == "public.test" else "127.0.0.1", 80),
            )
        ],
    )
    sockets = []
    monkeypatch.setattr(
        job_page.socket,
        "create_connection",
        lambda address, **kw: sockets.append(address) or object(),
    )

    class Connection:
        def __init__(self, *a, **kw):
            pass

        def request(self, *a, **kw):
            pass

        def getresponse(self):
            return SimpleNamespace(
                status=302,
                getheader=lambda key: "http://private.test/admin",
                close=lambda: None,
            )

        def close(self):
            pass

    monkeypatch.setattr(job_page.http.client, "HTTPConnection", Connection)
    with pytest.raises(ValueError):
        job_page.fetch_job_page("http://public.test/job")
    assert sockets == [("93.184.216.34", 80)]


def test_job_input_routes_require_auth_and_allow_reviewable_text(client, monkeypatch):
    assert (
        client.post(
            "/api/jobs/from-link", json={"url": "https://example.com/job"}
        ).status_code
        == 401
    )
    register(client)
    from app.routers import jobs

    monkeypatch.setattr(
        jobs,
        "fetch_job_page",
        lambda url: "岗位职责：开发React产品；任职要求：掌握TypeScript。",
    )
    assert (
        "React"
        in client.post(
            "/api/jobs/from-link", json={"url": "https://example.com/job"}
        ).json()["content"]
    )
    monkeypatch.setattr(
        jobs,
        "screenshot_text",
        lambda data: "岗位职责：编写API自动化测试；任职要求：掌握Python和SQL。",
    )
    assert (
        "SQL"
        in client.post(
            "/api/jobs/from-screenshot", files={"file": ("job.png", b"test")}
        ).json()["content"]
    )


def test_screenshot_validation_and_bounded_local_command(monkeypatch):
    data = b"\x89PNG\r\n\x1a\n" + b"\0" * 8 + struct.pack(">II", 1200, 300)
    called = []

    def run(command, **kwargs):
        called.append((command, kwargs))
        return SimpleNamespace(
            returncode=0, stdout="岗位要求：使用React和TypeScript开发业务系统。"
        )

    monkeypatch.setattr(ocr.subprocess, "run", run)
    monkeypatch.setattr(ocr.shutil, "which", lambda name: "/usr/bin/tesseract")
    assert "React" in ocr.screenshot_text(data)
    assert called[0][1]["timeout"] == 25
    assert "shell" not in called[0][1]
    with pytest.raises(ValueError):
        ocr.screenshot_text(b"not an image")
    with pytest.raises(ValueError):
        ocr.screenshot_text(data[:16] + struct.pack(">II", 20000, 20000))


def test_read_public_page_when_server_closes_connection_after_headers(monkeypatch):
    import io

    body = (
        "<h1>前端工程师</h1><p>岗位职责：使用React开发产品。</p>"
        "<p>任职要求：掌握SQL。</p>"
    ).encode()
    monkeypatch.setattr(
        job_page,
        "public_target",
        lambda url: (job_page.urlsplit(url), "public.test", 80, "93.184.216.34"),
    )
    stream = SimpleNamespace(settimeout=lambda timeout: None)
    monkeypatch.setattr(job_page.socket, "create_connection", lambda *a, **kw: stream)

    class Response:
        status = 200

        def __init__(self):
            self.body = io.BytesIO(body)

        def getheader(self, key, default=None):
            return {"Content-Type": "text/html; charset=utf-8"}.get(key, default)

        def read1(self, size):
            return self.body.read(size)

        def close(self):
            self.body.close()

    class Connection:
        def __init__(self, *a, **kw):
            pass

        def request(self, *a, **kw):
            pass

        def getresponse(self):
            self.sock = None
            return Response()

        def close(self):
            pass

    monkeypatch.setattr(job_page.http.client, "HTTPConnection", Connection)
    assert "React" in job_page.fetch_job_page("http://public.test/job")
