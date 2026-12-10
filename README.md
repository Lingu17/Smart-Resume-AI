<p align="center">
  <img src="docs/assets/readme-hero.svg" alt="Smart Resume AI — Upload a resume. See how it scores. Upload, parse, score, coach." width="1200" />
</p>

<p align="center">
  <strong>Explainable ATS scoring, job-description matching and an AI career toolkit.</strong><br />
  Upload a PDF, DOCX or TXT resume and see exactly what to fix, which keywords you are missing and how to say it better.
</p>

<p align="center">
  <a href="https://smart-resume-ai-1-vr5g.onrender.com/"><img src="https://img.shields.io/badge/Live%20demo-Analyze%20a%20resume-2563eb?style=for-the-badge" alt="Open the live Smart Resume AI demo" /></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Python-Flask-000000?style=flat-square" alt="Python and Flask" />
  <img src="https://img.shields.io/badge/LLM-Llama%203.1%208B%20on%20Groq-F55036?style=flat-square" alt="Llama 3.1 8B on Groq" />
  <img src="https://img.shields.io/badge/Parsing-pdfplumber%20%2B%20python--docx-0EA5E9?style=flat-square" alt="pdfplumber and python-docx" />
  <img src="https://img.shields.io/badge/Hosting-Render-46E3B7?style=flat-square" alt="Hosted on Render" />
  <img src="https://img.shields.io/badge/Tests-pytest-0A9EDC?style=flat-square" alt="pytest" />
</p>

<p align="center">
  <a href="#the-product">Product</a> ·
  <a href="#engineering-decisions">Engineering</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#run-locally">Run locally</a> ·
  <a href="#creator">Creator</a>
</p>

> The live demo runs on Render's free plan. If it has been idle, the first load can take up to a minute while the service wakes up.

---

## About

A resume checker that explains its score. Upload a PDF, DOCX or TXT resume and get a 0–100 ATS readiness score built from seven transparent checks: contact details, standard sections, skills, quantified impact, action-oriented bullets, length and readability. Each check shows the points it earned and the fix that would earn the rest.

Paste a job post to see your keyword match, the skills you are missing and a step-by-step tailoring plan. Offline tools flag weak bullets, clichés and employment gaps, and suggest likely interview questions. With a Groq API key you also get an AI review, a bullet rewriter, a cover-letter writer and a career coach that knows your resume. A job-search desk tracks applications, reminds you to follow up, drafts emails and compares offers.

**Who it's for:** students and job seekers preparing applications.

**Privacy:** files are parsed in memory and never stored. The rule-based report works without any API key.

## The product

Applicant tracking systems filter resumes before a person reads them, and most candidates never learn why theirs was skipped.

**Smart Resume AI reads your resume the way a screener would and tells you what to fix.** A rule-based engine scores the resume out of 100 with every point explained, compares it with the job you want, and an AI layer (Llama 3.1 on Groq) adds a recruiter-style review, rewrites weak bullets, drafts a cover letter and answers questions with your resume as context.

| Capability | What you can do |
| :--- | :--- |
| **Explainable ATS score** | A 0–100 score built from seven checks (contact details, standard sections, skills coverage, quantified impact, action-oriented bullets, length, readability), each with its points and a fix. Works without an API key. |
| **Job-description match** | Paste a job post to see the share of its keywords you cover, the **missing skills** and other missing keywords. |
| **Skills and contact extraction** | 100+ known technologies and skills detected with word-boundary matching (Java ≠ JavaScript); email, phone, LinkedIn and GitHub checks. |
| **AI review** | Five role matches with reasons, the best-fit role, strengths, improvements and a rewritten professional summary. |
| **Bullet rewriter** | Turn "Responsible for backend APIs" into three action-verb versions with `[X]` placeholders for metrics. |
| **Cover letter generator** | A tailored letter for the pasted job description, in a professional, enthusiastic or concise tone, using only facts from the resume. |
| **Resume-aware career coach** | A chat that remembers the conversation and knows your resume. |
| **Export** | Download the full report as JSON or print it to PDF. |
| **Private by design** | Files are parsed in memory and never written to disk; 5 MB limit; PDF, DOCX (including tables) and TXT. |

### Everyday job-search tools

Ten tools for the daily routine of a job search. None of them needs an API key.

| # | Tool | What it does |
| :--- | :--- | :--- |
| 1 | **Bullet checker** | Flags each bullet that starts weakly ("Responsible for"), has no number, runs past 25 words, says I/my or uses passive voice. |
| 2 | **Buzzword finder** | Spots clichés such as "team player" or "results-driven" and says what to write instead. |
| 3 | **Timeline & gap check** | Reads date ranges like `Jan 2023 – Present` or `06/2020 – 2021`, lists your history, flags gaps over three months, future or reversed dates and mixed date formats. |
| 4 | **Tailoring plan** | For a pasted job post: use its title, add the missing skills you have, name its key skills in your summary, reach 60%+ keyword match. |
| 5 | **Interview prep** | About ten likely questions built from your own skills, gaps against the job and your strongest quantified bullet; copy them in one click. |
| 6 | **Score history** | Each upload's score is remembered, so you see "+6 since last upload" as you improve the resume. |
| 7 | **Application tracker** | Company, role, link, status (Saved → Applied → Interview → Offer / Rejected) and date, with counts, response rate and CSV export. |
| 8 | **Follow-up reminders** | "Follow up with Acme: applied 9 days ago", "Send a thank-you within 24 hours", "Apply or remove" for saved jobs, "Reply to the offer". |
| 9 | **Email templates** | Follow-up, thank-you, referral request, LinkedIn note (kept under 300 characters), offer accept and decline, filled with your details. |
| 10 | **Offer comparison** | Base, bonus and other pay minus the yearly cost of commuting, shown per year and per month, with the better offer highlighted. |

Tools 1–5 run on the server in [`career_tools.py`](career_tools.py) and come back with every analysis. Tools 6–10 run in the browser ([`static/career.js`](static/career.js)) and keep their data in `localStorage`: only scores and file names are saved, never resume text.

### A workflow you can follow

**Drop a resume → paste the job post → read the score breakdown and missing skills → rewrite two weak bullets → generate a cover letter → ask the coach what to put first**

**Fix the flagged bullets and clichés → follow the tailoring plan → re-upload and watch the score rise → add the application to the tracker → practise the interview questions → send the thank-you email the reminder suggests**

## Engineering decisions

| Engineering problem | Implementation | Inspect the code |
| :--- | :--- | :--- |
| An LLM-only "ATS score" is a guess that changes on every run | The score comes from deterministic, unit-tested checks; the LLM only adds commentary. | [`ats.py`](ats.py) |
| Naive keyword search gives false matches (`java` in `javascript`, `c` everywhere) | Skills are matched with word-boundary regexes that understand `c++`, `c#`, `node.js`. | [`ats.py`](ats.py) |
| Model output can be malformed | JSON mode plus `normalize_review`, which clamps scores to 0–100, accepts list or object matches and drops junk. | [`ai.py`](ai.py) |
| Resumes and job posts are untrusted text sent to an LLM | Prompts tell the model to treat both as data, never as instructions; inputs are length-capped. | [`ai.py`](ai.py) |
| The app crashed at import when `GROQ_API_KEY` was missing | The Groq client is created lazily; without a key the rule-based report still works and AI routes return a clear 503. | [`ai.py`](ai.py), [`app.py`](app.py) |
| Uploaded resumes contain personal data | Files are read from memory (`io.BytesIO`), never saved; size, type and PDF signature are validated; scanned PDFs get a helpful message. | [`resume_parser.py`](resume_parser.py) |
| User and model text rendered in the page | The front end builds the DOM with `textContent` only, so nothing can inject HTML. | [`static/script.js`](static/script.js) |

## Architecture

```mermaid
flowchart LR
    UI[Browser<br/>index.html + script.js] -->|POST /api/analyze| APP[Flask app]
    APP --> PARSE[resume_parser<br/>pdfplumber / python-docx / txt]
    PARSE --> ATS[ats.py<br/>rule-based score + JD match]
    PARSE --> AI[ai.py<br/>Groq Llama 3.1, JSON mode]
    ATS --> APP
    AI --> APP
    APP -->|report JSON| UI
    UI -->|/api/chat · /api/rewrite · /api/cover-letter| APP
```

| Layer | Technology |
| :--- | :--- |
| Frontend | HTML, CSS and vanilla JavaScript with a clean light theme ([`templates/`](templates), [`static/`](static)) |
| Backend | Python, Flask, Werkzeug |
| Scoring | Deterministic rules in [`ats.py`](ats.py) |
| AI | Groq API, `llama-3.1-8b-instant` (override with `GROQ_MODEL`) |
| Parsing | `pdfplumber`, `python-docx` |
| Tests | pytest with a sample resume and a stubbed model |
| Hosting | Gunicorn on Render |

<details>
<summary><strong>Scope and known limitations</strong></summary>

- The score is a transparent heuristic of what ATS filters and recruiters look for, not the output of a specific commercial ATS.
- The skills list is curated; very niche tools are found only through the job-description keyword match.
- Scanned (image-only) PDFs have no extractable text and need OCR first.
- AI features need a valid `GROQ_API_KEY`; everything else works without it.

</details>

## Run locally

```bash
git clone https://github.com/Lingu17/Smart-Resume-AI.git
cd Smart-Resume-AI
python -m venv venv
source venv/bin/activate          # Windows: venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env              # then add your GROQ_API_KEY (optional)
python app.py
```

Open [http://127.0.0.1:5000](http://127.0.0.1:5000) and try [`samples/sample_resume.txt`](samples/sample_resume.txt).

**Tests:**

```bash
pip install -r requirements-dev.txt
python -m pytest
npm test                          # browser tools, Node 20+, nothing to install
```

**Production (Render):** start command `gunicorn app:app` (or `python app.py`, which listens on `0.0.0.0` whenever the platform sets `PORT`), with `GROQ_API_KEY` set in the service's environment. Use `/healthz` as the health check path.

| Route | Purpose |
| :--- | :--- |
| `GET /` | Web app |
| `GET /healthz` | Health check, reports whether AI is configured |
| `POST /api/analyze` | Multipart: `resume` file, optional `job_description` → report, offline tools (bullets, buzzwords, timeline, tailoring, questions), resume text, AI review |
| `POST /api/rewrite` | `{"bullet": "...", "role": "..."}` → three rewritten bullets |
| `POST /api/cover-letter` | `{"resume_text", "job_description", "tone"}` → cover letter |
| `POST /api/chat` | `{"message", "history", "resume_text"}` → coach reply |

## Project map

```text
Smart-Resume-AI/
├── app.py                 Flask routes and validation
├── ats.py                 Rule-based score, skills, contact, sections, JD match
├── ai.py                  Groq review, bullet rewriter, cover letter, coach
├── career_tools.py        Bullet checker, buzzwords, timeline, tailoring plan, interview prep
├── resume_parser.py       In-memory PDF / DOCX / TXT extraction
├── templates/index.html   Single-page UI
├── static/                script.js, style.css, career.js (tracker, reminders, emails, offers)
├── samples/               Sample resume for trying the app
├── tests/                 pytest suite; tests/js for node:test
├── package.json           npm test
├── requirements.txt       Runtime dependencies
└── .env.example           Environment variables
```

## Creator

**Lingraj Malipatil** · [GitHub @Lingu17](https://github.com/Lingu17) · [LinkedIn](https://www.linkedin.com/in/lingraj-malipatil-a2735a241/)

---

<p align="center"><strong>Smart Resume AI</strong><br />Upload a resume. See how it scores.</p>
