"""Staff-only report review, served as HTML through the same-origin web proxy."""
from datetime import datetime, timedelta, timezone
from html import escape
from typing import Literal

from fastapi import APIRouter, Depends, Form, HTTPException, Query
from fastapi.responses import HTMLResponse, RedirectResponse, Response
from sqlalchemy import case, func, select
from sqlalchemy.orm import aliased

from app.services.activity import METRICS, csv_activity, daily_activity
from app.core.config import settings
from app.core.db import get_db
from app.core.security import optional_user
from app.models.entities import ChatMessage, ChatReport, ChatThread, Listing, ModerationAction, Transaction, User

router = APIRouter(prefix="/admin", tags=["Report moderation"])


def require_staff(user=Depends(optional_user)):
    if user is None:
        raise HTTPException(303, headers={"Location": "/login?next=/admin"})
    if not user.verified or user.id != settings.admin_user_id:
        raise HTTPException(403, "Staff access required.")
    return user


def page(title, content):
    sections = [("Open", "/admin", ("Open chat reports", "Review report")),
                ("Reviewed", "/admin/reviewed", ("Reviewed reports",)),
                ("Stats", "/admin/stats", ("Marketplace stats",)),
                ("Activity", "/admin/activity", ("Daily activity",))]
    tabs = []
    for label, url, titles in sections:
        current = ' aria-current="page"' if title in titles else ""
        tabs.append(f'<a href="{url}"{current}>{label}</a>')
    return HTMLResponse(f"""<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="same-origin"><title>{title} · AgoraP2P</title>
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
nav.tabs{{justify-content:flex-start;margin:1.25rem 0;border-bottom:1px solid #ccd7d1}}
.tabs a{{padding:.6rem .9rem}}.tabs [aria-current]{{font-weight:bold;border-bottom:3px solid #255a55}}
dl{{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:.4rem 1rem}}dd{{margin:0;text-align:right;font-variant-numeric:tabular-nums}}
.note{{white-space:pre-wrap}}select{{padding:.5rem;margin:0 .5rem;font:inherit}}
.scroll-table{{overflow-x:auto}}table{{border-collapse:collapse;width:100%}}th,td{{padding:.45rem;text-align:right;border-bottom:1px solid #ccd7d1}}th:first-child{{text-align:left;white-space:nowrap}}
</style></head><body><main><nav><strong>AgoraP2P · Staff</strong><a href="/marketplace">Marketplace</a></nav>
<nav class="tabs" aria-label="Staff pages">{''.join(tabs)}</nav><h1>{title}</h1>{content}</main></body></html>""",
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


@router.get("/reviewed", response_class=HTMLResponse)
def reviewed(decision: Literal["all", "resolve", "dismiss"] = "all",
             number: int = Query(1, ge=1, le=100000), staff=Depends(require_staff), db=Depends(get_db)):
    reporter, actor, target = aliased(User), aliased(User), aliased(User)
    action = ModerationAction
    other = case((action.reporter == ChatThread.owner, ChatThread.guest), else_=ChatThread.owner)
    query = (select(action, ChatThread.title, reporter.username, target.username, actor.username)
             .join(ChatThread, ChatThread.id == action.thread)
             .join(reporter, reporter.id == action.reporter).join(target, target.id == other)
             .join(actor, actor.id == action.actor).order_by(action.created_at.desc(), action.id.desc()))
    if decision != "all":
        query = query.where(action.decision == decision)
    size = 20
    rows = db.execute(query.offset((number - 1) * size).limit(size + 1)).all()
    labels = {"all": "All decisions", "resolve": "Resolved", "dismiss": "Dismissed"}
    options = "".join(f'<option value="{key}" {"selected" if key == decision else ""}>{label}</option>'
                      for key, label in labels.items())
    parts = [f'<form method="get"><label>Decision <select name="decision">{options}</select></label>'
             '<button>Filter</button></form>']
    for record, title, by, against, reviewer in rows[:size]:
        parts.append(f"""<article><small>{labels[record.decision]}</small><h2>{escape(title)}</h2>
<p>@{escape(by)} reported @{escape(against)} · {timestamp(record.reported_at)}</p>
<p class="note">{escape(record.note)}</p><small>Reviewed by @{escape(reviewer)} · {timestamp(record.created_at)}</small></article>""")
    if not rows:
        parts.append("<section>No reviewed reports match this view.</section>")
    links = []
    if number > 1:
        links.append(f'<a href="?decision={decision}&amp;number={number-1}">Newer decisions</a>')
    if len(rows) > size:
        links.append(f'<a href="?decision={decision}&amp;number={number+1}">Older decisions</a>')
    return page("Reviewed reports", "".join(parts) + "<footer>" + "".join(links) + "</footer>")


def metric_section(title, values):
    cells = "".join(f"<dt>{escape(label)}</dt><dd>{escape(str(value))}</dd>" for label, value in values)
    return f"<section><h2>{title}</h2><dl>{cells}</dl></section>"


@router.get("/stats", response_class=HTMLResponse)
def stats(staff=Depends(require_staff), db=Depends(get_db)):
    def count(model):
        return select(func.count()).select_from(model).scalar_subquery()

    accounts, verified, available, threads, messages, pending, reviewed_count = db.execute(select(
        count(User), select(func.count()).select_from(User).where(User.verified.is_(True)).scalar_subquery(),
        select(func.count()).select_from(Listing).where(Listing.status == "available").scalar_subquery(),
        count(ChatThread), count(ChatMessage), count(ChatReport), count(ModerationAction))).one()
    states = dict(db.execute(select(Transaction.status, func.count()).group_by(Transaction.status)).all())
    total = sum(states.values())
    completed = states.get("completed", 0)
    rate = f"{completed / total:.1%}" if total else "—"
    activity = metric_section("Marketplace activity", [
        ("Registered users", accounts), ("Verified users", verified), ("Listings marked available", available),
        ("Conversations", threads), ("Messages sent", messages)])
    deals = metric_section("Deals", [("Total started", total), ("Pending", states.get("pending", 0)),
        ("In progress", states.get("in_progress", 0)), ("Completed", completed),
        ("Declined", states.get("declined", 0)), ("Cancelled", states.get("cancelled", 0)),
        ("Completed / all started", rate)])
    moderation = metric_section("Moderation", [("Open reports", pending), ("Reviewed reports", reviewed_count)])
    return page("Marketplace stats", "<p>All-time totals, including demo activity.</p>" + activity + deals + moderation)


@router.get("/activity", response_class=HTMLResponse)
def activity(period: Literal["7", "30"] = "7", staff=Depends(require_staff), db=Depends(get_db)):
    rows = daily_activity(db, int(period))
    totals = {metric: sum(counts[metric] for counts in rows.values()) for metric in METRICS}
    headers = "".join(f'<th scope="col">{metric}</th>' for metric in METRICS)
    body = []
    for day, counts in reversed(rows.items()):
        cells = "".join(f"<td>{counts[metric]}</td>" for metric in METRICS)
        body.append(f'<tr><th scope="row">{day.isoformat()}</th>{cells}</tr>')
    links = " · ".join(f'<a href="?period={n}">{n} days</a>' for n in (7, 30))
    return page("Daily activity", f"""<p>Last {period} days in Taipei, including today so far.
Counts include demo activity and cover records still in the database.</p>
<nav aria-label="Report period">{links}<a href="/admin/activity.csv?period={period}">Download CSV</a></nav>
{metric_section("Period totals", totals.items())}
<section class="scroll-table"><table><caption>Daily counts, newest first</caption>
<thead><tr><th scope="col">Date</th>{headers}</tr></thead><tbody>{''.join(body)}</tbody></table></section>""")


@router.get("/activity.csv")
def download_activity(period: Literal["7", "30"] = "7", staff=Depends(require_staff), db=Depends(get_db)):
    rows = daily_activity(db, int(period))
    filename = f"agorap2p-activity-{min(rows)}-to-{max(rows)}.csv"
    return Response(csv_activity(rows), media_type="text/csv",
                    headers={"Content-Disposition": f'attachment; filename="{filename}"'})
