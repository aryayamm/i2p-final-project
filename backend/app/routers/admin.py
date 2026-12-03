"""Staff-only report review, served as HTML through the same-origin web proxy."""
from datetime import datetime, timedelta, timezone
from html import escape
from typing import Literal

from fastapi import APIRouter, Depends, Form, HTTPException
from fastapi.responses import HTMLResponse, RedirectResponse
from sqlalchemy import case, select
from sqlalchemy.orm import aliased

from app.core.config import settings
from app.core.db import get_db
from app.core.security import optional_user
from app.models.entities import ChatMessage, ChatReport, ChatThread, ModerationAction, User

router = APIRouter(prefix="/admin", tags=["Report moderation"])


def require_staff(user=Depends(optional_user)):
    if user is None:
        raise HTTPException(303, headers={"Location": "/login?next=/admin"})
    if not user.verified or user.id != settings.admin_user_id:
        raise HTTPException(403, "Staff access required.")
    return user


def page(title, content):
    return HTMLResponse(f"""<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>{title} · AgoraP2P</title>
<style>
*{{box-sizing:border-box}}body{{margin:0;background:#f4f6f2;color:#203232;font:16px/1.55 system-ui,sans-serif}}
main{{max-width:48rem;margin:clamp(1rem,5vw,4rem) auto;padding:0 1rem;overflow-wrap:anywhere}}
nav,footer{{display:flex;align-items:center;justify-content:space-between;gap:.75rem;flex-wrap:wrap}}
article,form,section{{background:white;border:1px solid #ccd7d1;border-radius:12px;margin:1rem 0;padding:1.2rem}}
h1,h2,p{{margin:.4rem 0}}h2{{font-size:1.15rem}}a{{color:#215c59}}small,time{{color:#50605b}}
ol{{padding-inline-start:1.4rem}}li{{padding:.55rem 0;border-bottom:1px solid #edf0ed}}li p{{white-space:pre-wrap}}
textarea{{display:block;width:100%;margin:.5rem 0 1rem;padding:.65rem;font:inherit}}
button{{border:1px solid #255a55;background:#255a55;color:white;border-radius:8px;padding:.65rem 1rem;cursor:pointer}}
button+button{{background:white;color:#255a55}}:focus-visible{{outline:3px solid #267775;outline-offset:3px}}
</style></head><body><main><nav><strong>AgoraP2P · Staff</strong><a href="/marketplace">Marketplace</a></nav>
<h1>{title}</h1>{content}</main></body></html>""",
        headers={"Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"})


def timestamp(value):
    # Both the university marketplace and its reviewers use Taipei time (UTC+8).
    return value.astimezone(timezone(timedelta(hours=8))).strftime("%Y-%m-%d %H:%M Taipei")


def reports():
    reporter, target = aliased(User), aliased(User)
    other = case((ChatReport.reporter == ChatThread.owner, ChatThread.guest), else_=ChatThread.owner)
    return (select(ChatReport, ChatThread, reporter.username, target.username)
            .join(ChatThread, ChatThread.id == ChatReport.thread)
            .join(reporter, reporter.id == ChatReport.reporter)
            .join(target, target.id == other))


def report_path(report):
    return f"/admin/reports/{report.thread}/{report.reporter}"


@router.get("", response_class=HTMLResponse)
def queue(staff=Depends(require_staff), db=Depends(get_db)):
    cards = []
    for report, thread, reporter, target in db.execute(reports().order_by(ChatReport.created.desc())):
        cards.append(f"""<article><h2><a href="{report_path(report)}">{escape(thread.title)}</a></h2>
<p>@{escape(reporter)} reported @{escape(target)}</p><time>{timestamp(report.created)}</time></article>""")
    return page("Open chat reports", "".join(cards) or "<section>No open reports.</section>")


@router.get("/reports/{thread_id}/{reporter_id}", response_class=HTMLResponse)
def review(thread_id: str, reporter_id: str, staff=Depends(require_staff), db=Depends(get_db)):
    row = db.execute(reports().where(ChatReport.thread == thread_id,
                                     ChatReport.reporter == reporter_id)).one_or_none()
    if row is None:
        raise HTTPException(404, "No open report found.")
    report, thread, reporter, target = row
    recent = db.execute(select(ChatMessage, User.username).join(User, User.id == ChatMessage.sender)
                        .where(ChatMessage.thread == thread_id).order_by(ChatMessage.id.desc()).limit(20)).all()
    excerpt = "".join(f"<li><strong>@{escape(name)}</strong> · <time>{timestamp(msg.created)}</time>"
                      f"<p>{escape(msg.body)}</p></li>" for msg, name in reversed(recent))
    return page("Review report", f"""<a href="/admin">← Open reports</a><article>
<h2>{escape(thread.title)}</h2><p>@{escape(reporter)} reported @{escape(target)}</p>
<time>{timestamp(report.created)}</time></article><section><h2>Latest messages</h2>
<ol>{excerpt}</ol></section><form method="post" action="{report_path(report)}">
<input type="hidden" name="reported_at" value="{report.created.isoformat()}">
<label for="note">Decision note</label><textarea id="note" name="note" required maxlength="500" rows="3"></textarea>
<button name="decision" value="resolve">Resolve</button> <button name="decision" value="dismiss">Dismiss</button>
</form>""")


@router.post("/reports/{thread_id}/{reporter_id}")
def decide(thread_id: str, reporter_id: str, reported_at: datetime = Form(),
           decision: Literal["resolve", "dismiss"] = Form(), note: str = Form(max_length=500),
           staff=Depends(require_staff), db=Depends(get_db)):
    note = note.strip()
    if not note:
        raise HTTPException(422, "Enter a decision note.")
    report = db.scalar(select(ChatReport).filter_by(thread=thread_id, reporter=reporter_id,
                        created=reported_at).with_for_update())
    if not report:
        raise HTTPException(409, "This report has already been handled. Return to the queue.")
    db.add(ModerationAction(thread=thread_id, reporter=reporter_id, reported_at=report.created,
                            actor=staff.id, decision=decision, note=note))
    db.delete(report)
    return RedirectResponse("/admin", status_code=303)
