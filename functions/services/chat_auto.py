"""Automatic chat replies the shop writes itself. No generated text.

zarqa_settings/chat = {welcomeOn, welcomeText, awayOn, awayText, days [0-6, 0 is
Sunday], open, close (minutes after midnight, Jakarta), faqOn, faq [{q, a}]}.
A buyer who taps a question sends exactly its words, so an answer is found by
an exact match. lib/chat/settings.ts reads the same document.
"""
import datetime

WIB = datetime.timezone(datetime.timedelta(hours=7))
COOLDOWN = {'welcome': datetime.timedelta(hours=24), 'away': datetime.timedelta(hours=12)}


def is_open(settings, now):
    local = now.astimezone(WIB)
    days, opens, closes = settings.get('days'), settings.get('open'), settings.get('close')
    if not isinstance(days, list) or type(opens) is not int or type(closes) is not int:
        return True
    return (local.weekday() + 1) % 7 in days and opens <= local.hour * 60 + local.minute < closes


def faq_answer(settings, message):
    text = message.get('text')
    if not settings.get('faqOn') or message.get('card') or message.get('photo') or not isinstance(text, str):
        return None
    for entry in settings.get('faq') or []:
        if isinstance(entry, dict) and entry.get('q') == text.strip() and entry.get('a'):
            return entry['a']
    return None


def auto_reply(settings, message, thread):
    """(kind, text) to send after this buyer message, or None.

    The greeting goes out once a day and never into a conversation staff are
    already in; the closed notice goes out once per closed period.
    """
    answer = faq_answer(settings, message)
    if answer:
        return 'faq', answer
    now = message.get('createdAt')
    if now is None:
        return None
    kind = 'welcome' if is_open(settings, now) else 'away'
    text = settings.get(f'{kind}Text')
    if not settings.get(f'{kind}On') or not isinstance(text, str) or not text.strip():
        return None
    sent = (thread.get('autoAt') or {}).get(kind)
    if sent is not None and now - sent < COOLDOWN[kind]:
        return None
    replied = thread.get('lastStaffAt')
    if kind == 'welcome' and replied is not None and now - replied < COOLDOWN['welcome']:
        return None
    return kind, text.strip()
