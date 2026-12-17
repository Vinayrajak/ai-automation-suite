"""Indian equity & macro news aggregator + deterministic sentiment & event-impact analyzer."""

from __future__ import annotations

import logging
import urllib.parse
import xml.etree.ElementTree as ET
from datetime import datetime

import httpx
from pydantic import BaseModel, Field

from trading.config import IST
from trading.market_data.providers import NewsItem

logger = logging.getLogger(__name__)

POSITIVE_TERMS = {
    "surge", "rally", "beat", "beats", "profit jump", "record profit", "upgrade", "buy",
    "outperform", "order win", "contract win", "dividend", "expansion", "strong growth",
    "margin expansion", "rbi rate cut", "accommodative", "approval", "bullish", "breakout",
    "debt reduction", "buyback", "partnership", "export growth", "fii buying",
}

NEGATIVE_TERMS = {
    "plunge", "slump", "miss", "misses", "loss", "downgrade", "sell", "underperform",
    "fraud", "sebi probe", "penalty", "fine", "default", "layoff", "margin pressure",
    "rbi hike", "hawkish", "bearish", "recall", "ban", "tax demand", "pledge",
    "guidance cut", "weak demand", "investigation", "resignation", "crash",
}

MACRO_EVENT_TERMS = {
    "rbi": "RBI Monetary Policy / Regulatory Update",
    "repo rate": "RBI Interest Rate Decision",
    "sebi": "SEBI Regulatory Development",
    "gst": "Government Tax / GST Policy",
    "budget": "Union Budget / Fiscal Policy",
    "inflation": "CPI/WPI Inflation Print",
    "gdp": "Indian GDP Macroeconomic Data",
    "quarterly": "Quarterly Earnings / Results",
    "q1": "Quarterly Earnings / Results",
    "q2": "Quarterly Earnings / Results",
    "q3": "Quarterly Earnings / Results",
    "q4": "Quarterly Earnings / Results",
    "dividend": "Corporate Action (Dividend)",
    "split": "Corporate Action (Stock Split)",
    "bonus": "Corporate Action (Bonus Issue)",
}


class AnalyzedHeadline(BaseModel):
    title: str
    publisher: str
    published_at_ist: str | None = None
    link: str = ""
    sentiment: str  # POSITIVE | NEGATIVE | NEUTRAL
    score: float
    event_tags: list[str] = Field(default_factory=list)


class NewsSentimentReport(BaseModel):
    symbol: str
    company_name: str
    stance: str            # POSITIVE | NEUTRAL | NEGATIVE | NO_RECENT_NEWS
    score: float           # 0 to 100
    article_count: int
    event_impact_alert: bool = False
    detected_events: list[str] = Field(default_factory=list)
    headlines: list[AnalyzedHeadline] = Field(default_factory=list)
    macro_headlines: list[AnalyzedHeadline] = Field(default_factory=list)
    summary: str
    fetched_at_ist: str


def fetch_google_news_india_rss(query: str, limit: int = 6) -> list[NewsItem]:
    """Fetch Indian financial news via Google News India RSS (no API key required)."""
    encoded = urllib.parse.quote_plus(query)
    url = f"https://news.google.com/rss/search?q={encoded}&hl=en-IN&gl=IN&ceid=IN:en"
    items: list[NewsItem] = []
    try:
        with httpx.Client(timeout=6.0, follow_redirects=True) as client:
            resp = client.get(url, headers={"User-Agent": "IndianMarketAIAgent/1.0"})
            if resp.status_code != 200:
                return []
            root = ET.fromstring(resp.text)
            for item in root.findall(".//item")[:limit]:
                title = (item.findtext("title") or "").strip()
                link = (item.findtext("link") or "").strip()
                pub_date = (item.findtext("pubDate") or "").strip()
                source_el = item.find("source")
                publisher = source_el.text.strip() if source_el is not None and source_el.text else "Google News India"
                if title:
                    items.append(
                        NewsItem(
                            title=title,
                            publisher=publisher,
                            published_at_ist=pub_date or None,
                            link=link,
                            source="google_news_in_rss",
                        )
                    )
    except Exception as exc:
        logger.debug("Google News RSS fetch failed for %s: %s", query, exc)
    return items


def _score_headline(item: NewsItem) -> AnalyzedHeadline:
    text = f"{item.title} {item.summary}".lower()
    pos_hits = sum(1 for kw in POSITIVE_TERMS if kw in text)
    neg_hits = sum(1 for kw in NEGATIVE_TERMS if kw in text)

    raw_score = pos_hits - neg_hits
    if raw_score > 0:
        sentiment = "POSITIVE"
    elif raw_score < 0:
        sentiment = "NEGATIVE"
    else:
        sentiment = "NEUTRAL"

    events = sorted({label for kw, label in MACRO_EVENT_TERMS.items() if kw in text})
    return AnalyzedHeadline(
        title=item.title,
        publisher=item.publisher,
        published_at_ist=item.published_at_ist,
        link=item.link,
        sentiment=sentiment,
        score=float(raw_score),
        event_tags=events,
    )


def analyze_news_sentiment(
    symbol: str,
    company_name: str,
    yf_news: list[NewsItem] | None = None,
    include_rss: bool = True,
) -> NewsSentimentReport:
    now_ist = datetime.now(IST).isoformat(timespec="seconds")
    clean_ticker = symbol.replace(".NS", "").replace(".BO", "")

    combined: list[NewsItem] = list(yf_news or [])
    if include_rss:
        rss_stock = fetch_google_news_india_rss(f"{company_name} {clean_ticker} NSE stock", limit=6)
        # Deduplicate by normalized title
        seen = {i.title.lower().strip() for i in combined}
        for r in rss_stock:
            if r.title.lower().strip() not in seen:
                combined.append(r)
                seen.add(r.title.lower().strip())

        macro_items = fetch_google_news_india_rss("RBI Nifty India stock market economy", limit=4)
    else:
        macro_items = []

    analyzed_stock = [_score_headline(i) for i in combined[:10]]
    analyzed_macro = [_score_headline(i) for i in macro_items[:4]]

    if not analyzed_stock:
        return NewsSentimentReport(
            symbol=symbol,
            company_name=company_name,
            stance="NO_RECENT_NEWS",
            score=50.0,
            article_count=0,
            headlines=[],
            macro_headlines=analyzed_macro,
            summary=f"No verified company-specific headlines found for {company_name}; sentiment kept neutral.",
            fetched_at_ist=now_ist,
        )

    net = sum(h.score for h in analyzed_stock)
    norm_score = round(max(0.0, min(100.0, 50.0 + net * 10.0)), 1)
    events = sorted({ev for h in analyzed_stock for ev in h.event_tags})
    neg_count = sum(1 for h in analyzed_stock if h.sentiment == "NEGATIVE")
    event_alert = neg_count >= 2 or any("RBI" in e or "SEBI" in e or "Quarterly" in e for e in events)

    if norm_score >= 60:
        stance = "POSITIVE"
    elif norm_score <= 40:
        stance = "NEGATIVE"
    else:
        stance = "NEUTRAL"

    summary = (
        f"Analyzed {len(analyzed_stock)} headlines for {company_name}: "
        f"{sum(1 for h in analyzed_stock if h.sentiment=='POSITIVE')} positive, "
        f"{neg_count} negative. Sentiment stance: {stance} ({norm_score}/100)."
    )

    return NewsSentimentReport(
        symbol=symbol,
        company_name=company_name,
        stance=stance,
        score=norm_score,
        article_count=len(analyzed_stock),
        event_impact_alert=event_alert,
        detected_events=events,
        headlines=analyzed_stock,
        macro_headlines=analyzed_macro,
        summary=summary,
        fetched_at_ist=now_ist,
    )
