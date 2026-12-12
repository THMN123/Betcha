"""Builds src/party/words.json: which words a player may say for each word on the survey answers,
from WordNet (a free English dictionary of meanings; Debian/Ubuntu package `wordnet-base`).

For every answer term (a whole answer like "report card", or one of its words like "computer"):
  - its synonyms in its two most common senses ("report" for "report card", "pc" for "computer"),
  - and the more specific kinds of it ("laptop" is a kind of computer, "jeans" a kind of clothing),
so a player who names a specific thing gets the general answer on the board.

    sudo apt-get install -y wordnet-base
    pip install wordfreq       # keeps only words people actually use
    python3 scripts/party_words.py src/party/questions.json src/party/words.json
"""
import json
import re
import sys
from collections import defaultdict

WN = '/usr/share/wordnet'
SENSES = 2  # the most common senses of an answer word
DEPTH = 4  # how many "kind of" steps down
BIG = 600  # answers this general only get kinds 2 steps down ("food", "animal")
MIN_ZIPF = 3.0  # word frequency (wordfreq's Zipf scale): 3 = once per million words
# Answer words whose WordNet entry is thin, and the fuller entry that has all the kinds of it.
ALSO = {'clothe': ['clothing'], 'clothing': ['clothing'], 'shoe': ['footwear'], 'drink': ['beverage'], 'beverage': ['beverage'],
        'toy': ['plaything'], 'candy': ['sweet'], 'snack': ['bite'], 'pet': ['domestic_animal'], 'vegetable': ['vegetable'],
        'fruit': ['edible_fruit'], 'jewelry': ['jewelry'], 'sport': ['sport'], 'weapon': ['weapon'], 'tool': ['tool'],
        'appliance': ['home_appliance'], 'furniture': ['furniture'], 'instrument': ['musical_instrument']}
STOP = set('a an the my your his her their our its it is are be to of for at in on and or with by from i you we they me them some any this that'.split())

# Very general ideas: a guess never counts as one of these just by being "a kind of thing".
TOO_GENERAL = {
    'entity', 'physical_entity', 'abstraction', 'abstract_entity', 'object', 'physical_object', 'whole', 'unit',
    'artifact', 'artefact', 'thing', 'matter', 'substance', 'group', 'grouping', 'measure', 'quantity', 'attribute',
    'relation', 'psychological_feature', 'event', 'act', 'deed', 'human_action', 'location', 'causal_agent',
    'cognition', 'communication', 'state', 'process', 'activity', 'stuff', 'item', 'part', 'portion', 'way', 'kind', 'type',
    'organism', 'being', 'living_thing', 'person', 'individual', 'someone', 'somebody', 'mortal', 'soul', 'people',
    'instrumentality', 'instrumentation', 'device', 'structure', 'construction', 'container', 'covering', 'commodity',
    'goods', 'article', 'property', 'possession', 'quality', 'condition', 'feeling', 'action', 'change', 'time',
}


def singular(w):
    """Same as singular() in src/party/match.ts."""
    if len(w) <= 3:
        return w
    if w.endswith('ies') and len(w) > 4:
        return w[:-3] + 'y'
    if re.search(r'(ss|sh|ch|x|z)es$', w):
        return w[:-2]
    if w.endswith('s') and not w.endswith('ss') and not w.endswith('us') and not w.endswith('is'):
        return w[:-1]
    return w


def norm(text):
    ws = re.sub(r"['’`]", '', text.lower().replace('_', ' ').replace('-', ' '))
    ws = [w for w in re.split(r'[^a-z0-9]+', ws) if w]
    sig = [w for w in ws if w not in STOP] or ws
    return ' '.join(singular(w) for w in sig)


def load(pos):
    data = {}
    with open(f'{WN}/data.{pos}', encoding='latin-1') as f:
        for line in f:
            if line.startswith('  '):
                continue
            head = line.split('|')[0].split()
            off = head[0]
            wcnt = int(head[3], 16)
            lemmas = [head[4 + 2 * i].lower() for i in range(wcnt)]
            k = 4 + 2 * wcnt
            pcnt = int(head[k])
            ptrs = []
            for i in range(pcnt):
                sym, toff, tpos = head[k + 1 + 4 * i: k + 4 + 4 * i]
                ptrs.append((sym, toff, tpos))
            data[off] = (lemmas, ptrs)
    index = {}
    with open(f'{WN}/index.{pos}', encoding='latin-1') as f:
        for line in f:
            if line.startswith('  '):
                continue
            p = line.split()
            lemma = p[0].lower()
            scnt = int(p[2])
            index[lemma] = p[-scnt:]  # synsets, most common sense first
    return data, index


def answer_terms(answer):
    """The answer as a whole, each side of "A/B", and each word: mirrors variants() in match.ts."""
    base = re.sub(r'\(([^)]*)\)', ' ', answer)
    parts = [answer, base] + re.split(r'/|,|;|\bor\b', base, flags=re.I)
    inner = re.search(r'\(([^)]*)\)', answer)
    if inner:
        parts.append(inner.group(1))
    out = set()
    for p in parts:
        t = norm(p)
        if t:
            out.add(t)
    return out


def main(src, dst):
    bank = json.load(open(src))
    terms = set()
    for q in bank:
        for a, _ in q['a']:
            terms |= answer_terms(a)
    print(f'{len(terms)} answer terms')

    db = {pos: load(pos) for pos in ('noun', 'verb', 'adj')}
    lex = defaultdict(set)  # what a player says -> answer terms it can stand for

    def common(lemma, off, index, n=SENSES):
        """This meaning is one of the word's own most common ones (rare senses don't count)."""
        return off in index.get(lemma, [])[:n]

    for term in terms:
        key = term.replace(' ', '_')
        for pos, (data, index) in db.items():
            # WordNet keys are base forms: try the term as written and as its singular.
            offs = list(index.get(key) or index.get(key + 's') or [])
            # Verbs and adjectives: only the main meaning, and synonyms only.
            offs = offs[:SENSES if pos == 'noun' else 1]
            if pos == 'noun':
                for extra in ALSO.get(term, []):
                    offs += [o for o in index.get(extra, [])[:1] if o not in offs]
            for off in offs:
                lemmas, ptrs = data[off]
                for l in lemmas:
                    if common(l, off, index, SENSES if pos == 'noun' else 1):
                        lex[norm(l)].add(term)
                if pos == 'adj':
                    for sym, toff, tpos in ptrs:  # "similar to" adjectives
                        if sym == '&' and tpos in ('a', 's') and toff in data:
                            for l in data[toff][0]:
                                if common(l, toff, index, 1):
                                    lex[norm(l)].add(term)
                    continue
                if pos == 'verb' or any(l in TOO_GENERAL for l in lemmas):
                    continue
                # more specific kinds (hyponyms; for verbs, ways of doing it)
                seen = {off}
                frontier = [off]
                kinds = []
                for depth in range(DEPTH):
                    nxt = []
                    for o in frontier:
                        for sym, toff, tpos in data[o][1]:
                            if sym in ('~', '~i') and toff not in seen and toff in data:
                                seen.add(toff)
                                nxt.append(toff)
                                kinds.append((depth, toff))
                    frontier = nxt
                limit = 2 if len(kinds) > BIG else DEPTH
                for depth, o in kinds:
                    if depth < limit:
                        for l in data[o][0]:
                            # single words and two-word names, through their own common meaning
                            if l.count('_') <= 1 and common(l, o, index):
                                lex[norm(l)].add(term)

    # Drop "X stands for X", and words hardly anyone says (an aardwolf is an animal, but nobody
    # types it), to keep the file small.
    try:
        from wordfreq import zipf_frequency
    except ImportError:
        zipf_frequency = None
    out = {}
    for say, ts in lex.items():
        ts = sorted(t for t in ts if t != say)
        if not ts or len(say) <= 2:
            continue
        if zipf_frequency and zipf_frequency(say, 'en') < MIN_ZIPF:
            continue
        out[say] = ts
    vocab = sorted({t for ts in out.values() for t in ts})
    ix = {t: i for i, t in enumerate(vocab)}
    # Compact: "word:3,17|other word:5" (indexes into terms).
    say = '|'.join(f"{k}:{','.join(str(ix[t]) for t in ts)}" for k, ts in sorted(out.items()))
    payload = {'v': 1, 'terms': vocab, 'say': say}
    with open(dst, 'w') as f:
        json.dump(payload, f, separators=(',', ':'))
    pairs = sum(len(v) for v in out.values())
    print(f'{len(out)} words a player might say, {pairs} links to {len(vocab)} answer terms -> {dst}')


if __name__ == '__main__':
    main(*sys.argv[1:3])
