import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import ats  # noqa: E402
import career_tools as ct  # noqa: E402
from app import app  # noqa: E402

SAMPLE = (ROOT / "samples" / "sample_resume.txt").read_text(encoding="utf-8")
JD = "We need a Senior Backend Engineer with Python, Kafka, Terraform, AWS and PostgreSQL experience to build scalable microservices."
TODAY = date(2026, 12, 10)


def test_bullet_checker_flags_each_problem_and_passes_strong_bullets():
    text = "- I was tasked with reports and was involved in the weekly sync\n- Built a cache that cut latency by 40%\n- Spring Boot service for 3 teams"
    result = ct.bullet_check(text)
    assert result["checked"] == 3 and result["strong"] == 2
    issues = " ".join(result["items"][0]["issues"])
    for word in ("action verb", "number", "I/my", "active voice"):
        assert word in issues
    long = "- Built " + "very " * 30 + "long 5 things"
    assert "Trim" in ct.bullet_check(long)["items"][0]["issues"][0]


def test_buzzwords_are_found_once_with_a_better_alternative():
    found = ct.buzzwords("Hard-working team player. Hardworking and a TEAM PLAYER. Detail oriented.")
    phrases = [f["phrase"] for f in found]
    assert phrases == ["hard-working", "team player", "detail oriented"]
    assert found[0]["count"] == 2 and found[1]["count"] == 2
    assert ct.buzzwords("Built a team dashboard") == []


def test_timeline_finds_gaps_overlaps_and_mixed_formats():
    text = "Analyst, Acme (Jan 2018 - Mar 2019)\nDeveloper, Beta | 06/2020 – 2021\nLead, Gamma, 2021 to Present\nIntern, X, 2030 - 2031\nOops, 2020 - 2019"
    t = ct.timeline(text, TODAY)
    assert [p["label"] for p in t["periods"]][:3] == ["Analyst, Acme", "Developer, Beta", "Lead, Gamma"]
    assert t["gaps"] == [{"after": "Analyst, Acme", "before": "Developer, Beta", "months": 14}]
    assert t["periods"][2]["to"] == "Present" and t["periods"][2]["months"] == 72
    assert any("future" in w for w in t["warnings"])
    assert any("ends before" in w for w in t["warnings"])
    assert any("one format" in w for w in t["warnings"])
    # Overlapping jobs are not double counted: Jan 2018-Mar 2019 (15) + Jun 2020-Dec 2026 (79).
    assert ct.timeline(text.rsplit("\nIntern", 1)[0], TODAY)["years_covered"] == round(94 / 12, 1)


def test_tailoring_plan_uses_the_job_description():
    report = ats.analyze(SAMPLE, JD)
    plan = ct.tailoring_plan(SAMPLE, JD, report)
    assert plan[0].startswith('Use the posting\'s title "Senior Backend Engineer"')
    assert any(p.startswith("Kafka:") for p in plan) and any(p.startswith("Terraform:") for p in plan)
    assert ct.tailoring_plan(SAMPLE, "", ats.analyze(SAMPLE)) == []


def test_interview_questions_come_from_the_resume():
    report = ats.analyze(SAMPLE, JD)
    qs = ct.interview_questions(SAMPLE, report)
    text = " ".join(q["question"] for q in qs)
    assert qs[0]["type"] == "Opener" and qs[-1]["type"] == "Closing"
    assert "PostgreSQL" in text and "Kafka" in text
    assert "2M requests" in text
    assert len(qs) <= 12
    assert ct.display("node.js") == "Node.js" and ct.display("machine learning") == "Machine Learning"


def test_review_payload_and_api_include_tools():
    tools = ct.review(SAMPLE, JD, ats.analyze(SAMPLE, JD), TODAY)
    assert tools["name"] == "Priya Sharma"
    assert set(tools) == {"name", "bullets", "buzzwords", "timeline", "tailoring", "questions"}
    assert ct.guess_name("priya@example.com\nRest") == ""
    client = app.test_client()
    res = client.post("/api/analyze", data={"resume": (__import__("io").BytesIO(SAMPLE.encode()), "cv.txt"), "job_description": JD, "use_ai": "false"})
    assert res.status_code == 200
    assert res.get_json()["tools"]["bullets"]["checked"] == 8
