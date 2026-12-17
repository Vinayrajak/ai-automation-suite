"""Beginner-friendly Indian Stock Market Glossary & Concept Guide."""

from __future__ import annotations

from pydantic import BaseModel


class GlossaryEntry(BaseModel):
    term: str
    simple_english: str
    hinglish_tip: str
    example_inr: str


GLOSSARY_TERMS: list[GlossaryEntry] = [
    GlossaryEntry(
        term="Stock",
        simple_english="A tiny ownership slice of a real company (like ITC or SBI). When the company grows profits, the stock tends to gain value over time.",
        hinglish_tip="Kisi company mein chhota sa hissa (malikana haq). Company accha karegi toh stock ki value badhti hai.",
        example_inr="Buying 1 stock of ITC at ₹302 means you own a micro-slice of ITC Limited.",
    ),
    GlossaryEntry(
        term="Share",
        simple_english="One individual unit of a company's stock that you buy or sell on an exchange.",
        hinglish_tip="Stock ki ek single unit ko share kehte hain. India mein cash delivery mein aap 1, 2, 3 poora share hi kharid sakte hain (fractional nahi).",
        example_inr="With ₹1,000, you can buy 3 whole shares of a ₹300 stock (₹900), keeping ₹100 cash.",
    ),
    GlossaryEntry(
        term="NSE",
        simple_english="National Stock Exchange of India — India's largest equity exchange (home to NIFTY 50). Symbols end with .NS here.",
        hinglish_tip="Bharat ka sabse bada share bazaar jahan zyada liquidity (buyers/sellers) hoti hai.",
        example_inr="ITC.NS trades on NSE with millions of shares daily.",
    ),
    GlossaryEntry(
        term="BSE",
        simple_english="Bombay Stock Exchange — Asia's oldest stock exchange (home to SENSEX). Symbols end with .BO here.",
        hinglish_tip="Mumbai ka sabse purana exchange (Dalal Street). SENSEX yahin ka main index hai.",
        example_inr="RELIANCE.BO tracks Reliance Industries on BSE.",
    ),
    GlossaryEntry(
        term="Market order",
        simple_english="An order to buy or sell immediately at whatever the best available live price is right now.",
        hinglish_tip="Turant current market rate par buy/sell karne ka order. Fast hota hai, par price thoda upar-neeche (slippage) ho sakta hai.",
        example_inr="Placing a Market Buy on 2 shares fills around the live ask price.",
    ),
    GlossaryEntry(
        term="Limit order",
        simple_english="An order where you set the exact maximum price you're willing to pay (or minimum price to sell).",
        hinglish_tip="Apna fixed price batana: 'Isse mehenga mat kharidna'. Beginners ke liye safe hota hai.",
        example_inr="Setting a Buy Limit at ₹300 means it only executes at ₹300 or lower.",
    ),
    GlossaryEntry(
        term="Stop-loss",
        simple_english="A safety exit price below your buy price where you decide to exit to prevent a small loss from turning into a huge one. Note: in a gap-down market, exact exit price is not guaranteed.",
        hinglish_tip="Nuksan rokne ki lakshman rekha! Agar trade galat gaya toh chhote loss mein bahar nikalne ka plan.",
        example_inr="Buy at ₹302 with Stop-loss ₹288 limits planned risk to ₹14 per share.",
    ),
    GlossaryEntry(
        term="Target",
        simple_english="Your planned profit-booking price above entry where you sell part or all of your shares.",
        hinglish_tip="Munafa book karne ka goal price. Target 1 par partial profit aur Target 2 par bacha hua profit book kar sakte hain.",
        example_inr="Target 1 = ₹327, Target 2 = ₹344.",
    ),
    GlossaryEntry(
        term="RSI",
        simple_english="Relative Strength Index (0–100): measures speed of price moves. Below 30 often means oversold; above 70 means overbought/stretched.",
        hinglish_tip="Stock ki speed meter: 70+ matlab bahut tez bhaag chuka hai (ruk sakta hai), 30- matlab zyada gir chuka hai.",
        example_inr="RSI at 55 means healthy momentum without overheating.",
    ),
    GlossaryEntry(
        term="MACD",
        simple_english="Moving Average Convergence Divergence: shows trend direction and momentum shifts when the MACD line crosses its signal line.",
        hinglish_tip="Trend aur momentum badalne ka signal dene wala indicator.",
        example_inr="Bullish MACD crossover suggests buyers are gaining control.",
    ),
    GlossaryEntry(
        term="Volume",
        simple_english="Total number of shares traded in a day. High volume confirms real institutional/retail interest behind a price move.",
        hinglish_tip="Kitne shares aaj kharide-beche gaye. Agar price volume ke saath badhe toh move zyada bharosemand hota hai.",
        example_inr="Volume 1.8x above 20-day average signals unusual activity.",
    ),
    GlossaryEntry(
        term="Portfolio",
        simple_english="Your complete collection of cash plus all stocks you currently hold.",
        hinglish_tip="Aapka poora khata: kitna cash bacha hai aur kaunse shares aapke paas hain.",
        example_inr="₹604 invested in 2 shares + ₹396 cash = ₹1,000 portfolio.",
    ),
    GlossaryEntry(
        term="P&L",
        simple_english="Profit and Loss: Unrealised P&L changes as live prices move; Realised P&L is locked in after you sell (minus brokerage/taxes).",
        hinglish_tip="Fayda ya nuksan. Jab tak becha nahi tab tak 'Unrealised', bechne ke baad 'Realised' (taxes kat kar).",
        example_inr="Unrealised +₹25 becomes Realised net profit after STT and charges.",
    ),
    GlossaryEntry(
        term="Risk/reward",
        simple_english="Compares how much you could lose (to stop-loss) vs how much you could gain (to target). We aim for at least 1:1.5 or 1:2.",
        hinglish_tip="₹10 risk lekar ₹20 kamane ka chance = 1:2 Risk/Reward. Hamesha risk chhota aur reward bada hona chahiye.",
        example_inr="Risk ₹14/share for ₹28/share upside = 1:2.0 Risk/Reward.",
    ),
]


def get_glossary() -> list[GlossaryEntry]:
    return GLOSSARY_TERMS
