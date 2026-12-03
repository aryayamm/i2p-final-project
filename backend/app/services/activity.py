"""Daily counts for the staff activity page and its downloadable report."""
import csv
from datetime import datetime, time, timedelta, timezone
from io import StringIO

from sqlalchemy import Date, cast, func, select

from app.core.db import database_now
from app.models.entities import ChatMessage, Listing, ModerationAction, Transaction, User

TAIPEI = timezone(timedelta(hours=8))
METRICS = {
    "Signups": User.created_at,
    "Listings posted": Listing.created_at,
    "Deals started": Transaction.created_at,
    "Messages sent": ChatMessage.created,
    "Reports reviewed": ModerationAction.created_at,
}


def daily_activity(db, days):
    """Include today up to the database clock; keep quiet days in the output."""
    now = database_now(db)
    today = now.astimezone(TAIPEI).date()
    first = today - timedelta(days=days - 1)
    start = datetime.combine(first, time.min, tzinfo=TAIPEI)
    rows = {first + timedelta(days=i): dict.fromkeys(METRICS, 0) for i in range(days)}
    for metric, column in METRICS.items():
        local_day = cast(func.timezone("Asia/Taipei", column), Date)
        query = (select(local_day.label("day"), func.count())
                 .where(column >= start, column <= now).group_by("day"))
        for day, count in db.execute(query):
            rows[day][metric] = count
    return rows


def csv_activity(rows):
    output = StringIO(newline="")
    writer = csv.writer(output)
    writer.writerow(["Date (Taipei)", *METRICS])
    for day, counts in rows.items():
        writer.writerow([day.isoformat(), *(counts[key] for key in METRICS)])
    return output.getvalue()
