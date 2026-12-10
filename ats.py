"""Deterministic, explainable resume checks. Works without any API key."""

from __future__ import annotations

import re
from collections import Counter

SKILLS = {
    # languages
    "python", "java", "javascript", "typescript", "c", "c++", "c#", "go", "rust", "kotlin", "swift",
    "php", "ruby", "scala", "r", "sql", "bash", "dart",
    # web / frameworks
    "react", "next.js", "angular", "vue", "node.js", "express", "django", "flask", "fastapi",
    "spring", "spring boot", ".net", "html", "css", "tailwind", "redux", "graphql", "rest",
    "flutter", "android", "ios",
    # data / ml
    "pandas", "numpy", "scikit-learn", "tensorflow", "pytorch", "keras", "machine learning",
    "deep learning", "nlp", "computer vision", "llm", "rag", "langchain", "data analysis",
    "power bi", "tableau", "excel", "statistics", "spark", "hadoop", "airflow",
    # cloud / devops / db
    "aws", "azure", "gcp", "docker", "kubernetes", "terraform", "jenkins", "ci/cd", "git",
    "github actions", "linux", "postgresql", "mysql", "mongodb", "redis", "firebase", "supabase",
    "elasticsearch", "kafka", "microservices",
    # practices / soft
    "agile", "scrum", "jira", "testing", "unit testing", "system design", "leadership",
    "communication", "problem solving", "teamwork", "project management",
}

SECTIONS = {
    "summary": [r"\b(summary|profile|objective|about me)\b"],
    "experience": [r"\b(experience|employment|work history|internships?)\b"],
    "education": [r"\b(education|academic|qualifications?|degree|university|college)\b"],
    "skills": [r"\b(skills|technologies|tech stack|tools)\b"],
    "projects": [r"\b(projects?|portfolio)\b"],
    "certifications": [r"\b(certifications?|certificates?|licen[cs]es?|courses)\b"],
}

ACTION_VERBS = {
    "achieved", "automated", "built", "created", "delivered", "designed", "developed", "drove",
    "improved", "increased", "implemented", "launched", "led", "managed", "optimized", "reduced",
    "resolved", "scaled", "shipped", "streamlined", "migrated", "mentored", "architected",
    "analyzed", "deployed", "engineered", "integrated", "owned", "spearheaded", "accelerated",
}

WEAK_PHRASES = ["responsible for", "worked on", "helped with", "duties included", "involved in", "various"]

STOPWORDS = set(
    "a an and are as at be by for from has have in is it its of on or that the to was were will with "
    "you your we our they their this these those who what when where which while about into over under "
    "than then them he she his her i me my not no yes can could should would may might must also etc "
    "experience years year work working team role job candidate ability strong good excellent "
    "knowledge understanding required preferred plus including such using use well new need needs "
    "looking seeking join responsibilities requirements qualifications build building".split()
)

EMAIL_RE = re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+")
PHONE_RE = re.compile(r"\+?\(?\d[\d\s().-]{8,16}\d")
LINKEDIN_RE = re.compile(r"linkedin\.com/in/[\w-]+", re.I)
GITHUB_RE = re.compile(r"github\.com/[\w-]+", re.I)
METRIC_RE = re.compile(r"(\d+(?:\.\d+)?\s?%|[$₹€£]\s?\d|\b\d+(?:\.\d+)?\s?(?:k|m|x|\+|users|customers|ms|hrs?|hours|days)\b)", re.I)


def _skill_pattern(skill: str) -> re.Pattern:
    return re.compile(r"(?<![\w+#.])" + re.escape(skill) + r"(?![\w+#])", re.I)


_SKILL_PATTERNS = {s: _skill_pattern(s) for s in SKILLS}


def find_skills(text: str) -> list[str]:
    found = [s for s, pat in _SKILL_PATTERNS.items() if pat.search(text)]
    return sorted(found, key=str.lower)


def contact_info(text: str) -> dict:
    email = EMAIL_RE.search(text)
    # A phone number has 10-13 digits once separators are removed (years and ranges do not).
    phone = next((m for m in PHONE_RE.finditer(text) if 10 <= len(re.sub(r"\D", "", m.group(0))) <= 13), None)
    return {
        "email": email.group(0) if email else None,
        "phone": phone.group(0).strip() if phone else None,
        "linkedin": bool(LINKEDIN_RE.search(text)),
        "github": bool(GITHUB_RE.search(text)),
    }


def detect_sections(text: str) -> dict:
    lower = text.lower()
    return {name: any(re.search(p, lower) for p in pats) for name, pats in SECTIONS.items()}


def bullet_quality(text: str) -> dict:
    lines = [ln.strip("•-*▪●◦ \t") for ln in text.splitlines()]
    lines = [ln for ln in lines if len(ln.split()) >= 4]
    first_words = [ln.split()[0].lower().strip(",.:;") for ln in lines]
    action = sum(1 for w in first_words if w in ACTION_VERBS)
    metrics = len(METRIC_RE.findall(text))
    weak = {p: text.lower().count(p) for p in WEAK_PHRASES if p in text.lower()}
    return {"lines": len(lines), "action_verb_lines": action, "quantified_results": metrics, "weak_phrases": weak}


def keywords(text: str, limit: int = 40) -> list[str]:
    """Most frequent meaningful words and known skills in a job description."""
    skills = find_skills(text)
    words = re.findall(r"[a-zA-Z][a-zA-Z+#.\-]{2,}", text.lower())
    counts = Counter(w.strip(".-") for w in words if w not in STOPWORDS and len(w) > 2)
    ranked = [w for w, _ in counts.most_common(limit * 2) if w not in skills]
    return (skills + ranked)[:limit]


def job_match(resume_text: str, job_description: str) -> dict | None:
    if not job_description or len(job_description.strip()) < 30:
        return None
    jd_keys = keywords(job_description)
    lower = resume_text.lower()
    matched = [k for k in jd_keys if _skill_pattern(k).search(lower)]
    missing = [k for k in jd_keys if k not in matched]
    jd_skills = find_skills(job_description)
    skill_hits = [s for s in jd_skills if s in matched]
    # Skills weigh double: they are what ATS filters look for first.
    total = len(jd_keys) + len(jd_skills)
    score = round(100 * (len(matched) + len(skill_hits)) / total) if total else 0
    return {
        "score": score,
        "matched": matched,
        "missing": missing[:20],
        "missing_skills": [s for s in jd_skills if s not in matched],
    }


def analyze(text: str, job_description: str = "") -> dict:
    """Score a resume out of 100 with a transparent breakdown."""
    words = len(text.split())
    sections = detect_sections(text)
    contact = contact_info(text)
    bullets = bullet_quality(text)
    skills = find_skills(text)

    breakdown = []

    def add(name, points, max_points, tip):
        breakdown.append({"check": name, "points": points, "max": max_points, "tip": tip if points < max_points else ""})

    c = (5 if contact["email"] else 0) + (4 if contact["phone"] else 0) + (4 if contact["linkedin"] else 0) + (2 if contact["github"] else 0)
    add("Contact details", c, 15, "Add email, phone, LinkedIn and GitHub/portfolio links at the top.")

    core = ["experience", "education", "skills", "projects"]
    s = sum(5 for k in core if sections[k]) + (3 if sections["summary"] else 0) + (2 if sections["certifications"] else 0)
    missing_sections = [k for k in core + ["summary"] if not sections[k]]
    add("Standard sections", s, 25, "Use clear headings: " + ", ".join(m.title() for m in missing_sections) + "." if missing_sections else "")

    add("Skills coverage", min(20, len(skills) * 2), 20, "List more concrete tools and technologies in a Skills section.")

    q = min(10, bullets["quantified_results"] * 2)
    add("Quantified impact", q, 10, "Add numbers: %, time saved, users, revenue, latency.")

    a = min(10, bullets["action_verb_lines"])
    a -= min(a, sum(bullets["weak_phrases"].values()) * 2)
    add("Action-oriented bullets", a, 10, "Start bullets with verbs like Built, Led, Reduced; avoid 'responsible for'.")

    if 350 <= words <= 900:
        length_points = 10
    elif 250 <= words <= 1200:
        length_points = 6
    else:
        length_points = 2
    add("Length", length_points, 10, "Aim for roughly 400–800 words (one to two pages).")

    # Short all-caps lines are section headings, which are fine; long shouted text is not.
    body_words = [w for ln in text.splitlines() if len(ln.split()) > 4 for w in ln.split()]
    caps = sum(1 for w in body_words if len(w) > 3 and w.isupper() and w.isalpha())
    readability = 10 if caps / max(words, 1) < 0.08 else 5
    add("Readability", readability, 10, "Avoid long ALL-CAPS text; ATS parsers and recruiters skim faster without it.")

    score = sum(b["points"] for b in breakdown)
    return {
        "score": score,
        "grade": "Excellent" if score >= 85 else "Good" if score >= 70 else "Fair" if score >= 50 else "Needs work",
        "breakdown": breakdown,
        "sections": sections,
        "contact": contact,
        "skills": skills,
        "stats": {"words": words, **{k: v for k, v in bullets.items() if k != "weak_phrases"}},
        "weak_phrases": bullets["weak_phrases"],
        "job_match": job_match(text, job_description),
    }
