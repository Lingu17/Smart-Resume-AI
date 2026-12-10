"""Smart Resume AI: rule-based ATS report plus Groq-powered coaching."""

import logging
import os

from dotenv import load_dotenv
from flask import Flask, jsonify, render_template, request
from werkzeug.exceptions import RequestEntityTooLarge

import ai
import ats
import career_tools
from resume_parser import ResumeParseError, extract_text

load_dotenv()
logging.basicConfig(level=logging.INFO, format="[%(levelname)s] %(message)s")

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 5 * 1024 * 1024  # 5 MB


def _error(message, status=400):
    return jsonify({"error": message}), status


def _json_body() -> dict:
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else {}


@app.errorhandler(RequestEntityTooLarge)
def too_large(_):
    return _error("The file is larger than 5 MB.", 413)


@app.get("/")
def index():
    return render_template("index.html", ai_enabled=ai.is_configured())


@app.get("/healthz")
def healthz():
    return jsonify({"status": "ok", "ai_enabled": ai.is_configured()})


@app.post("/api/analyze")
def analyze():
    file = request.files.get("resume")
    if not file or not file.filename:
        return _error("Please choose a resume file.")
    job_description = (request.form.get("job_description") or "")[:6000]
    try:
        text = extract_text(file.read(), file.filename)
    except ResumeParseError as exc:
        return _error(str(exc), 422)

    report = ats.analyze(text, job_description)
    result = {
        "report": report,
        "tools": career_tools.review(text, job_description, report),
        "resume_text": text,
        "ai": None,
        "ai_error": None,
    }
    if request.form.get("use_ai", "true") != "false":
        try:
            result["ai"] = ai.ai_review(text, job_description)
        except ai.AIUnavailable as exc:
            result["ai_error"] = str(exc)
    return jsonify(result)


@app.post("/api/rewrite")
def rewrite():
    data = _json_body()
    bullet = str(data.get("bullet", "")).strip()
    if len(bullet) < 10:
        return _error("Paste a bullet point of at least 10 characters.")
    try:
        return jsonify({"options": ai.rewrite_bullet(bullet, str(data.get("role", ""))[:80])})
    except ai.AIUnavailable as exc:
        return _error(str(exc), 503)


@app.post("/api/cover-letter")
def cover_letter():
    data = _json_body()
    resume_text = str(data.get("resume_text", ""))
    jd = str(data.get("job_description", "")).strip()
    if len(resume_text) < 100:
        return _error("Analyze a resume first.")
    if len(jd) < 50:
        return _error("Paste the job description (at least 50 characters).")
    try:
        return jsonify({"letter": ai.cover_letter(resume_text, jd, str(data.get("tone", "professional")))})
    except ai.AIUnavailable as exc:
        return _error(str(exc), 503)


@app.post("/api/chat")
def chat():
    data = _json_body()
    message = str(data.get("message", "")).strip()
    if not message:
        return _error("Type a question first.")
    history = data.get("history") if isinstance(data.get("history"), list) else []
    try:
        reply = ai.coach_reply(message, history, str(data.get("resume_text", "")))
    except ai.AIUnavailable as exc:
        return _error(str(exc), 503)
    return jsonify({"reply": reply})


def bind_host(env=os.environ) -> str:
    """Hosting platforms (Render, Railway, Heroku) set PORT and need every interface; local runs stay private."""
    return env.get("HOST") or ("0.0.0.0" if env.get("PORT") else "127.0.0.1")


if __name__ == "__main__":
    app.run(
        host=bind_host(),
        port=int(os.environ.get("PORT", "5000")),
        debug=os.environ.get("FLASK_DEBUG") == "1",
    )
