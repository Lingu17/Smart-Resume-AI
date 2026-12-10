"""Everyday resume fixes that need no API key: bullets, buzzwords, dates, tailoring and interview prep."""

from __future__ import annotations

import re
from collections import Counter
from datetime import date

import ats

# ------------------------------------------------------------------ bullets
BULLET_RE = re.compile(r"^\s*[-•*▪●◦]\s+")
WEAK_STARTS = ("responsible for", "worked on", "helped", "assisted", "involved in", "participated in", "duties included", "tasked with")
FIRST_PERSON = re.compile(r"\b(I|my|me|we|our)\b")
PASSIVE = re.compile(r"\b(was|were|been|being)\s+\w+ed\b", re.IGNORECASE)


def bullet_check(text: str) -> dict:
    """Flag bullets that start weakly, lack a number, run long, use I/my or passive voice."""
    lines = [BULLET_RE.sub("", ln).strip() for ln in text.splitlines() if BULLET_RE.match(ln)]
    if not lines:  # résumés without bullet symbols: check long sentences instead
        lines = [ln.strip() for ln in text.splitlines() if len(ln.split()) >= 8 and "@" not in ln]
    items = []
    for line in lines:
        lower = line.lower()
        words = line.split()
        issues = []
        first = words[0].lower().strip(",.:;") if words else ""
        ing_opener = first.endswith("ing") and first not in {"spring", "string", "during", "bring"}
        if lower.startswith(WEAK_STARTS) or ing_opener or first in {"i", "my", "we"}:
            issues.append("Start with an action verb (Built, Led, Reduced).")
        if not re.search(r"\d", line):
            issues.append("Add a number: %, time saved, users, money or team size.")
        if len(words) > 28:
            issues.append(f"Trim to one line ({len(words)} words; aim for under 25).")
        if FIRST_PERSON.search(line):
            issues.append("Drop I/my/we: resumes use an implied first person.")
        if PASSIVE.search(line):
            issues.append("Use active voice: say what you did.")
        if issues:
            items.append({"text": line, "issues": issues})
    return {"checked": len(lines), "strong": len(lines) - len(items), "items": items}


# ------------------------------------------------------------------ buzzwords
BUZZWORDS = {
    "hard-working": "Show effort with a result, e.g. 'shipped the release two weeks early'.",
    "hardworking": "Show effort with a result, e.g. 'shipped the release two weeks early'.",
    "team player": "Name a team result you contributed to.",
    "go-getter": "Describe something you started on your own.",
    "self-starter": "Describe something you started on your own.",
    "detail-oriented": "Mention an error rate you lowered or a review you owned.",
    "detail oriented": "Mention an error rate you lowered or a review you owned.",
    "results-driven": "Let the numbers in your bullets show it.",
    "results oriented": "Let the numbers in your bullets show it.",
    "synergy": "Say what the teams actually achieved together.",
    "think outside the box": "Describe the unusual approach and its outcome.",
    "dynamic": "Cut it; it adds no information.",
    "passionate": "Show interest with a side project, talk or contribution.",
    "motivated": "Cut it; your achievements show motivation.",
    "proven track record": "Replace with the track record itself: two numbers.",
    "excellent communication skills": "Mention a talk, document or stakeholder you handled.",
    "fast learner": "Say what you learned and how quickly you used it.",
    "quick learner": "Say what you learned and how quickly you used it.",
    "rockstar": "Use a plain job title.",
    "ninja": "Use a plain job title.",
    "guru": "Use a plain job title.",
    "references available upon request": "Remove it; employers assume this.",
}
_BUZZ = {k: re.compile(r"(?<![\w-])" + re.escape(k) + r"(?![\w-])", re.IGNORECASE) for k in BUZZWORDS}


def buzzwords(text: str) -> list[dict]:
    found: dict[str, dict] = {}
    for phrase, pat in _BUZZ.items():
        n = len(pat.findall(text))
        if not n:
            continue
        key = re.sub(r"[\s-]", "", phrase)  # "hard-working" and "hardworking" are one finding
        if key in found:
            found[key]["count"] += n
        else:
            found[key] = {"phrase": phrase, "count": n, "instead": BUZZWORDS[phrase]}
    return list(found.values())


# ------------------------------------------------------------------ dates
MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
MONTHS = {m.lower(): i + 1 for i, m in enumerate(MONTH_NAMES)}
_DATE = r"(?:(?P<{p}mon>jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+|(?P<{p}num>\d{{1,2}})\s*/\s*)?(?P<{p}year>(?:19|20)\d{{2}})"
RANGE_RE = re.compile(
    _DATE.format(p="a") + r"\s*(?:-|–|—|to|until)\s*(?:" + _DATE.format(p="b") + r"|(?P<open>present|current|now|today|ongoing))",
    re.IGNORECASE,
)


def _month(match, side: str, default: int) -> tuple[int, bool]:
    mon, num = match.group(f"{side}mon"), match.group(f"{side}num")
    if mon:
        return MONTHS[mon.lower()[:3]], True
    if num and 1 <= int(num) <= 12:
        return int(num), True
    return default, False


def _label(line: str, start: int) -> str:
    label = re.sub(r"[\s,(|–—-]+$", "", line[:start]).strip()
    return (label or line.strip())[:70]


def timeline(text: str, today: date | None = None) -> dict:
    """Dated periods, gaps of more than three months, overlaps and format problems."""
    today = today or date.today()
    now = today.year * 12 + today.month - 1
    periods, warnings = [], []
    with_month = year_only = 0
    for line in text.splitlines():
        for m in RANGE_RE.finditer(line):
            sm, s_has = _month(m, "a", 1)
            start = int(m.group("ayear")) * 12 + sm - 1
            if m.group("open"):
                end, e_has = now, s_has
            else:
                em, e_has = _month(m, "b", 12)
                end = int(m.group("byear")) * 12 + em - 1
            with_month += s_has + e_has
            year_only += (not s_has) + (not e_has)
            label = _label(line, m.start())
            if end < start:
                warnings.append(f"'{label}' ends before it starts.")
                continue
            if start > now:
                warnings.append(f"'{label}' starts in the future.")
                continue
            periods.append({"label": label, "start": start, "end": min(end, now), "months": min(end, now) - start + 1,
                            "open": bool(m.group("open"))})
    periods.sort(key=lambda p: p["start"])
    gaps, covered, max_end, union_start = [], 0, None, None
    for p in periods:
        if max_end is None:
            union_start, max_end = p["start"], p["end"]
            continue
        if p["start"] - max_end - 1 > 3:
            gaps.append({"after": next(q["label"] for q in periods if q["end"] == max_end), "before": p["label"],
                         "months": p["start"] - max_end - 1})
        if p["start"] > max_end:
            covered += max_end - union_start + 1
            union_start = p["start"]
        max_end = max(max_end, p["end"])
    if max_end is not None:
        covered += max_end - union_start + 1
    if with_month and year_only:
        warnings.append("Mix of 'Jan 2023' and '2023' dates: use one format throughout.")

    def fmt(v: int) -> str:
        return f"{MONTH_NAMES[v % 12]} {v // 12}"

    return {
        "periods": [{"label": p["label"], "from": fmt(p["start"]), "to": "Present" if p["open"] else fmt(p["end"]), "months": p["months"]} for p in periods],
        "gaps": gaps,
        "years_covered": round(covered / 12, 1),
        "warnings": warnings,
    }


# ------------------------------------------------------------------ tailoring and interview prep
DISPLAY = {
    "aws": "AWS", "gcp": "GCP", "sql": "SQL", "nlp": "NLP", "llm": "LLM", "rag": "RAG", "css": "CSS", "html": "HTML",
    "rest": "REST", "ci/cd": "CI/CD", "node.js": "Node.js", "next.js": "Next.js", "fastapi": "FastAPI", "graphql": "GraphQL",
    "postgresql": "PostgreSQL", "mysql": "MySQL", "mongodb": "MongoDB", "javascript": "JavaScript", "typescript": "TypeScript",
    "github actions": "GitHub Actions", "scikit-learn": "scikit-learn", "pytorch": "PyTorch", "tensorflow": "TensorFlow",
    "numpy": "NumPy", "power bi": "Power BI", "ios": "iOS", ".net": ".NET", "c#": "C#", "c++": "C++",
}


def display(skill: str) -> str:
    return DISPLAY.get(skill, skill if not skill.islower() else skill.title() if " " in skill else skill.capitalize())


TITLE_RE = re.compile(r"\b((?:Senior |Junior |Lead |Staff |Principal )?(?:[A-Z][a-z]+ ){0,2}(?:Engineer|Developer|Analyst|Scientist|Designer|Manager|Intern|Architect))\b")


def tailoring_plan(text: str, job_description: str, report: dict) -> list[str]:
    match = report.get("job_match")
    if not match:
        return []
    steps = []
    title = TITLE_RE.search(job_description)
    if title and title.group(1).lower() not in text.lower():
        steps.append(f"Use the posting's title \"{title.group(1)}\" in your headline if it describes what you do.")
    for skill in match["missing_skills"][:5]:
        steps.append(f"{display(skill)}: if you have used it, add it to Skills and show it in one bullet with a result.")
    jd_skills = [s for s in ats.find_skills(job_description) if s in match["matched"]][:3]
    top = text[:500].lower()
    absent = [display(s) for s in jd_skills if not ats._skill_pattern(s).search(top)]
    if report["sections"].get("summary") and absent:
        steps.append(f"Mention {', '.join(absent)} in your summary: it is the first thing recruiters read.")
    if not report["sections"].get("summary"):
        steps.append("Add a two-line summary that names the role and your strongest matching skills.")
    if match["score"] < 60:
        steps.append(f"Your keyword match is {match['score']}%. Aim for 60% or more before applying.")
    return steps


def interview_questions(text: str, report: dict, limit: int = 12) -> list[dict]:
    """Likely questions built from your own resume and the job description."""
    qs = [{"type": "Opener", "question": "Tell me about yourself in two minutes, ending with why this role."}]
    match = report.get("job_match")
    counts = Counter({s: len(ats._skill_pattern(s).findall(text)) for s in report["skills"]})
    pool = [s for s in (match["matched"] if match else []) if s in counts] or [s for s, _ in counts.most_common()]
    for skill in pool[:4]:
        qs.append({"type": "Technical", "question": f"Walk me through something you built with {display(skill)}. What trade-offs did you make?"})
    for skill in (match["missing_skills"] if match else [])[:2]:
        qs.append({"type": "Gap", "question": f"This role uses {display(skill)}. How would you get productive with it in your first month?"})
    metric = next((BULLET_RE.sub("", ln).strip() for ln in text.splitlines() if BULLET_RE.match(ln) and ats.METRIC_RE.search(ln)), None)
    if metric:
        quote = metric if len(metric) <= 90 else metric[:87].rstrip() + "…"
        qs.append({"type": "Impact", "question": f"You wrote \"{quote}\" How did you measure that, and what was your part?"})
    if report["sections"].get("projects"):
        qs.append({"type": "Projects", "question": "Which project on your resume would you build differently today, and why?"})
    qs += [
        {"type": "Behavioural", "question": "Tell me about a time you disagreed with a teammate. How was it resolved?"},
        {"type": "Behavioural", "question": "Describe a deadline you nearly missed and what you changed afterwards."},
        {"type": "Closing", "question": "What questions do you have for us? (Prepare two about the team and how success is measured.)"},
    ]
    return qs[:limit]


def guess_name(text: str) -> str:
    first = next((ln.strip() for ln in text.splitlines() if ln.strip()), "")
    words = first.split()
    return first if 2 <= len(words) <= 4 and all(re.fullmatch(r"[A-Za-z][A-Za-z.'-]*", w) for w in words) else ""


def review(text: str, job_description: str, report: dict, today: date | None = None) -> dict:
    """All offline tools in one payload for the /api/analyze response."""
    return {
        "name": guess_name(text),
        "bullets": bullet_check(text),
        "buzzwords": buzzwords(text),
        "timeline": timeline(text, today),
        "tailoring": tailoring_plan(text, job_description, report),
        "questions": interview_questions(text, report),
    }
