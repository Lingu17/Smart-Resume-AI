import io
import sys
from pathlib import Path

import docx
import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import ai  # noqa: E402
import ats  # noqa: E402
from app import app  # noqa: E402
from resume_parser import ResumeParseError, extract_text  # noqa: E402

SAMPLE = (ROOT / "samples" / "sample_resume.txt").read_text(encoding="utf-8")
JD = "We need a Backend Engineer with Python, Kafka, Terraform, AWS and PostgreSQL experience to build scalable microservices."


def test_extract_txt_and_docx():
    assert "Priya Sharma" in extract_text(SAMPLE.encode(), "cv.txt")
    d = docx.Document()
    for line in SAMPLE.splitlines():
        d.add_paragraph(line)
    buf = io.BytesIO()
    d.save(buf)
    assert "FastAPI" in extract_text(buf.getvalue(), "cv.docx")


@pytest.mark.parametrize("data,name", [(b"hello", "cv.exe"), (b"not a pdf", "cv.pdf"), (b"short", "cv.txt")])
def test_extract_rejects_bad_files(data, name):
    with pytest.raises(ResumeParseError):
        extract_text(data, name)


def test_ats_report_on_strong_resume():
    r = ats.analyze(SAMPLE)
    assert r["score"] >= 75
    assert r["contact"]["email"] == "priya.sharma@example.com"
    assert r["contact"]["linkedin"] and r["contact"]["github"]
    assert {"python", "fastapi", "kubernetes", "aws"} <= set(r["skills"])
    assert all(r["sections"][k] for k in ("experience", "education", "skills", "projects"))
    assert r["stats"]["quantified_results"] >= 5
    assert sum(b["points"] for b in r["breakdown"]) == r["score"]


def test_ats_flags_weak_resume():
    weak = "JOHN DOE\nResponsible for various tasks. Worked on things. Helped with stuff.\n" * 5
    r = ats.analyze(weak)
    assert r["score"] < 40
    assert r["weak_phrases"]
    assert any(b["tip"] for b in r["breakdown"])


def test_skill_matching_is_word_bounded():
    assert ats.find_skills("I know Java.") == ["java"]
    assert "java" not in ats.find_skills("JavaScript developer")
    assert "c++" in ats.find_skills("Skilled in C++ and Go")


def test_job_match_reports_missing_skills():
    m = ats.job_match(SAMPLE, JD)
    assert 0 < m["score"] < 100
    assert {"kafka", "terraform"} <= set(m["missing_skills"])
    assert "python" in m["matched"]
    assert ats.job_match(SAMPLE, "too short") is None


def test_normalize_review_coerces_model_output():
    out = ai.normalize_review({"job_matches": [["Dev", "88"], {"role": "SRE", "match": 140}, "junk"], "strengths": "x"})
    assert out["job_matches"][0] == {"role": "SRE", "match": 100, "reason": ""}
    assert out["strengths"] == []
    assert out["best_job_role"] == "SRE"


@pytest.fixture
def client(monkeypatch):
    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    monkeypatch.setattr(ai, "_client", None)
    app.config["TESTING"] = True
    return app.test_client()


def test_pages(client):
    assert client.get("/").status_code == 200
    assert client.get("/healthz").get_json()["ai_enabled"] is False


def test_analyze_without_ai_key_still_returns_report(client):
    res = client.post(
        "/api/analyze",
        data={"resume": (io.BytesIO(SAMPLE.encode()), "cv.txt"), "job_description": JD},
        content_type="multipart/form-data",
    )
    body = res.get_json()
    assert res.status_code == 200
    assert body["report"]["score"] >= 75
    assert body["report"]["job_match"]["missing_skills"]
    assert body["ai"] is None and "GROQ_API_KEY" in body["ai_error"]


def test_analyze_validation(client):
    assert client.post("/api/analyze", data={}, content_type="multipart/form-data").status_code == 400
    res = client.post("/api/analyze", data={"resume": (io.BytesIO(b"x"), "cv.exe")}, content_type="multipart/form-data")
    assert res.status_code == 422


def test_ai_endpoints_without_key_return_503(client):
    assert client.post("/api/chat", json={"message": "hi"}).status_code == 503
    assert client.post("/api/rewrite", json={"bullet": "Responsible for backend APIs"}).status_code == 503
    assert client.post("/api/chat", json={"message": ""}).status_code == 400
    assert client.post("/api/cover-letter", json={"resume_text": "", "job_description": JD}).status_code == 400


def test_ai_endpoints_with_stubbed_model(client, monkeypatch):
    monkeypatch.setattr(ai, "rewrite_bullet", lambda b, r="": ["Built backend APIs serving [X] users"])
    monkeypatch.setattr(ai, "coach_reply", lambda m, h, t="": "Lead with the payments project.")
    monkeypatch.setattr(ai, "cover_letter", lambda r, j, t="professional": "Dear [Hiring Manager], ...")
    assert client.post("/api/rewrite", json={"bullet": "Responsible for backend APIs"}).get_json()["options"]
    assert "payments" in client.post("/api/chat", json={"message": "What first?"}).get_json()["reply"]
    res = client.post("/api/cover-letter", json={"resume_text": SAMPLE, "job_description": JD})
    assert res.get_json()["letter"].startswith("Dear")


@pytest.mark.parametrize("text,ok", [("+91 98765 43210", True), ("(555) 123-4567", True), ("2019 - 2023", False), ("Call 98450 12345 now", True)])
def test_phone_detection(text, ok):
    assert bool(ats.contact_info(text)["phone"]) is ok


def test_section_headings_in_caps_are_not_penalized():
    r = ats.analyze(SAMPLE)
    assert next(b for b in r["breakdown"] if b["check"] == "Readability")["points"] == 10


def test_binds_all_interfaces_only_on_hosting_platforms():
    import app as app_module

    assert app_module.bind_host({}) == "127.0.0.1"
    assert app_module.bind_host({"PORT": "10000"}) == "0.0.0.0"
    assert app_module.bind_host({"PORT": "10000", "HOST": "127.0.0.1"}) == "127.0.0.1"
