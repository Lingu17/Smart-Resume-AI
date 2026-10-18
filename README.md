<p align="center">
  <img src="docs/assets/readme-hero.svg" alt="Smart Resume AI — Upload a resume. See how it scores. Upload, parse, score, coach." width="1200" />
</p>

<p align="center">
  <strong>AI resume analysis with an ATS score and concrete fixes.</strong><br />
  Upload a PDF or DOCX resume and get your best-fit roles, extracted skills and what to change next.
</p>

<p align="center">
  <a href="https://smart-resume-ai-1-vr5g.onrender.com/"><img src="https://img.shields.io/badge/Live%20demo-Analyze%20a%20resume-2563eb?style=for-the-badge" alt="Open the live Smart Resume AI demo" /></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Python-Flask-000000?style=flat-square" alt="Python and Flask" />
  <img src="https://img.shields.io/badge/LLM-Llama%203.1%208B%20on%20Groq-F55036?style=flat-square" alt="Llama 3.1 8B on Groq" />
  <img src="https://img.shields.io/badge/Parsing-pdfplumber%20%2B%20python--docx-0EA5E9?style=flat-square" alt="pdfplumber and python-docx" />
  <img src="https://img.shields.io/badge/Hosting-Render-46E3B7?style=flat-square" alt="Hosted on Render" />
</p>

<p align="center">
  <a href="#the-product">Product</a> ·
  <a href="#engineering-decisions">Engineering</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#screenshots">Screenshots</a> ·
  <a href="#run-locally">Run locally</a> ·
  <a href="#creator">Creator</a>
</p>

> The live demo runs on Render's free plan. If it has been idle, the first load can take up to a minute while the service wakes up.

---

## The product

Applicant tracking systems filter resumes before a person reads them, and most candidates never learn why theirs was skipped.

**Smart Resume AI reads your resume the way a screener would and tells you what to fix.** It extracts the text, asks Llama 3.1 for a structured assessment, and shows an ATS score, your strongest role matches and specific improvements. A built-in career-coach chat answers follow-up questions.

| Capability | What you can do |
| :--- | :--- |
| **Resume upload** | Upload a PDF or DOCX file from the browser. |
| **Text extraction** | PDF pages are read with `pdfplumber`, DOCX paragraphs with `python-docx`; the first 8,000 characters are analyzed. |
| **ATS score** | A 0–100 score with strengths and 3–5 actionable improvements. |
| **Role matching** | The five best-fit job roles with a match percentage each, plus the single best primary role. |
| **Skill extraction** | Skills, name and email pulled into a structured profile. |
| **Career-coach chat** | Ask follow-up questions to a concise AI coach without leaving the page. |

### A workflow you can follow

**Upload → extract text → structured JSON analysis → score, roles and fixes → ask the coach**

## Engineering decisions

| Engineering problem | Implementation | Inspect the code |
| :--- | :--- | :--- |
| Free-form model output is hard to render reliably | The prompt defines an exact JSON schema and the request uses Groq's JSON response mode before parsing. | [`resume_parser.py`](resume_parser.py) |
| The UI expects five role matches every time | Missing matches are padded so the results layout never breaks. | [`parse_resume`](resume_parser.py#L17) |
| Long resumes blow past the model's context budget | Extracted text is trimmed to 8,000 characters before analysis. | [`parse_resume`](resume_parser.py#L17) |
| Model or file errors should not crash the page | Failures return a well-formed result with a readable error message instead of a server error. | [`resume_parser.py`](resume_parser.py) |
| Uploaded filenames are untrusted | Files are saved through Werkzeug's `secure_filename`. | [`app.py`](app.py) |
| Hosting platforms assign the port | The app binds to `0.0.0.0` on `$PORT` and runs under Gunicorn on Render. | [`app.py`](app.py) |

## Architecture

```mermaid
flowchart LR
    UI[Browser<br/>index.html + script.js] -->|POST /upload| APP[Flask app]
    APP --> PARSE[pdfplumber / python-docx]
    PARSE --> LLM[Groq: llama-3.1-8b-instant<br/>JSON mode]
    LLM --> APP
    APP -->|rendered results| UI
    UI -->|POST /chat| APP
    APP --> COACH[Groq: career coach]
```

| Layer | Technology |
| :--- | :--- |
| Frontend | HTML, CSS and JavaScript ([`templates/index.html`](templates/index.html), [`static/`](static)) |
| Backend | Python, Flask, Werkzeug |
| AI | Groq API with `llama-3.1-8b-instant` |
| Parsing | `pdfplumber`, `python-docx` |
| Hosting | Gunicorn on Render |

## Screenshots

<img width="1919" height="972" alt="Smart Resume AI upload screen" src="https://github.com/user-attachments/assets/2549243e-fb04-40e9-986d-fa835eabf745" />
<img width="1919" height="973" alt="Smart Resume AI analysis results" src="https://github.com/user-attachments/assets/eef4b08e-daec-4fdc-a606-e17b70eeff28" />

<details>
<summary><strong>Scope and known limitations</strong></summary>

- The ATS score and role matches are model estimates from a prompt, not output from a real applicant tracking system.
- Only the first 8,000 characters of a resume are analyzed.
- Scanned (image-only) PDFs have no extractable text and need OCR first.
- Uploaded files are written to an `uploads/` folder on the server and are not deleted automatically.
- Both features need a valid `GROQ_API_KEY`.

</details>

## Run locally

```bash
git clone https://github.com/Lingu17/Smart-Resume-AI.git
cd Smart-Resume-AI
python -m venv venv
source venv/bin/activate          # Windows: venv\Scripts\activate
pip install -r requirements.txt
```

Create a `.env` file in the project root (never commit it):

```env
GROQ_API_KEY=your_api_key_here
```

```bash
python app.py
```

Open [http://127.0.0.1:5000](http://127.0.0.1:5000).

**Production (Render):** start command `gunicorn app:app`, with `GROQ_API_KEY` set in the service's environment.

| Route | Purpose |
| :--- | :--- |
| `GET /` | Upload page |
| `POST /upload` | Analyze an uploaded resume (`resume` form field) |
| `POST /chat` | Career-coach reply for `{"message": "..."}` |

## Project map

```text
Smart-Resume-AI/
├── app.py               Flask routes: upload, analysis, coach chat
├── resume_parser.py     Text extraction and structured Groq analysis
├── requirements.txt     Flask, pdfplumber, python-docx, groq, gunicorn
├── templates/index.html Upload form and results
└── static/              script.js (chat + UI), style.css
```

## Creator

**Lingraj Malipatil** · [GitHub @Lingu17](https://github.com/Lingu17) · [LinkedIn](https://www.linkedin.com/in/lingraj-malipatil-a2735a241/)

---

<p align="center"><strong>Smart Resume AI</strong><br />Upload a resume. See how it scores.</p>
