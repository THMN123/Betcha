"""Turns the question spreadsheet into Survey Showdown's question bank (JSON).

Usage: python3 scripts/party_questions.py questions.xlsx src/party/questions.json  (needs openpyxl)

Reads the scored sheets ("3 Answers" to "7 Answers", "Sheet1"). Rows without points are skipped, as are repeated
questions and repeated answers. Questions matching ADULT get "x": 1 and are hidden while "Family friendly" is on.
"""
import openpyxl, re, json, sys, unicodedata

src, out = sys.argv[1], sys.argv[2]
wb = openpyxl.load_workbook(src, data_only=True)
POINT_SHEETS = ['3 Answers', '4 Answers', '5 Answers', '6 Answers', '7 Answers', 'Sheet1']

ADULT = re.compile(r"\b(sex|sexy|sexual|sexually|naked|nude|nudist|nudity|strip club|stripper|strippers|striptease|exotic dancer|condoms?|hookers?|prostitut\w*|porn\w*|orgasm|viagra|boobs?|erotic|lingerie|playboy|one night stand|lap dance|marijuana|drugs?|cocaine|making out|seduc\w*|skinny ?dip\w*|booty|bachelor party|erection|horny|kinky|thong|panties|sleep with|slept with|intercourse|foreplay|mistress|stoned|affairs?)\b", re.I)

def clean_text(v):
    if v is None:
        return ''
    if isinstance(v, float):
        v = int(v) if v.is_integer() else v
    s = str(v).replace(' ', ' ')
    s = re.sub(r'\s+', ' ', s).strip()
    # Title-case artifacts: You’D -> You’d, Don’T -> Don’t
    s = re.sub(r"([’'])([A-Z])\b", lambda m: m.group(1) + m.group(2).lower(), s)
    s = s.replace("’", "'").replace('“', '"').replace('”', '"')
    # Text that went through the wrong encoding somewhere ("Donâ€™t").
    s = s.replace('â€™', "'").replace('â€œ', '"').replace('â€\x9d', '"').replace('â€_x009d_', '"')
    s = s.replace('â€¦', '').strip()
    return s

def norm(s):
    s = unicodedata.normalize('NFKD', s.lower())
    return re.sub(r'[^a-z0-9]+', ' ', s).strip()

# Mistakes in the spreadsheet: (question, answer) -> the answer it should be.
FIXES = {
    ('why might you leave a restaurant before even eating there', 'Bugs Bunny'): 'Bugs',
}

bank, seen = [], set()
stats = {'dup_question': 0, 'bad_points': 0, 'too_few': 0}
for name in POINT_SHEETS:
    ws = wb[name]
    for r in ws.iter_rows(min_row=2, values_only=True):
        if not r or not r[0] or not str(r[0]).strip():
            continue
        q = clean_text(r[0])
        vals = list(r[1:])
        while vals and vals[-1] in (None, ''):
            vals.pop()
        money = bool(re.search(r'money format|\$', q, re.I))
        q = re.sub(r'\s*\((use )?money format[^)]*\)\s*', ' ', q, flags=re.I).strip()
        answers, ok = [], True
        for i in range(0, len(vals) - 1, 2):
            a, p = vals[i], vals[i + 1]
            if a in (None, ''):
                continue
            if not isinstance(p, (int, float)) or p <= 0:
                ok = False
                break
            text = clean_text(a)
            text = FIXES.get((norm(q), text), text)
            if money and re.fullmatch(r'\d+(\.\d+)?', text):
                text = '$' + text
            if norm(text) in {norm(t) for t, _ in answers}:
                continue  # duplicate answer in the same row
            answers.append((text, int(round(p))))
        if not ok:
            stats['bad_points'] += 1
            continue
        if len(answers) < 3:
            stats['too_few'] += 1
            continue
        key = norm(q)
        if key in seen:
            stats['dup_question'] += 1
            continue
        seen.add(key)
        answers.sort(key=lambda x: -x[1])
        item = {'q': q, 'a': [[t, p] for t, p in answers]}
        blob = q + ' | ' + ' | '.join(t for t, _ in answers)
        if ADULT.search(blob):
            item['x'] = 1
        bank.append(item)

with open(out, 'w') as f:
    json.dump(bank, f, ensure_ascii=False, separators=(',', ':'))
import collections
print(len(bank), stats)
print('by answers', sorted(collections.Counter(len(b['a']) for b in bank).items()))
print('adult flagged', sum(1 for b in bank if b.get('x')))
print('family >=5 answers', sum(1 for b in bank if not b.get('x') and len(b['a']) >= 5))
