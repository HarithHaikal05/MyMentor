import re

from vaderSentiment.vaderSentiment import SentimentIntensityAnalyzer


_analyzer = SentimentIntensityAnalyzer()

# Domain-specific academic stress lexicon merged once at startup so VADER
# recognizes university advising distress signals alongside general English.
ACADEMIC_LEXICON = {
    'burnout': -2.6,
    'dropout': -2.8,
    'giving_up': -2.7,
    'insomnia': -2.0,
    'overwhelm': -2.2,
    'overwhelmed': -2.2,
    'behind': -1.2,
    'struggle': -1.8,
    'struggling': -1.8,
    'cope': 0.9,
    'coping': 0.9,
    'not_bad': 1.5,
}
_analyzer.lexicon.update(ACADEMIC_LEXICON)
_LEXICON = _analyzer.lexicon

# Normalize common informal contractions, academic distress idioms, and
# Malaysian student (Manglish) short forms before tokenization.
_NORMALIZATION_RULES = [
    (re.compile(r"\bcant\b", re.IGNORECASE), "can't"),
    (re.compile(r"\bdont\b", re.IGNORECASE), "don't"),
    (re.compile(r"\bwont\b", re.IGNORECASE), "won't"),
    (re.compile(r"\bx\s+(okay|ok|boleh|tahu|faham|larat|coping|cope)\b", re.IGNORECASE), r"not \1"),
    (re.compile(r"\bsgt\b", re.IGNORECASE), "very"),
    (re.compile(r"\btak\s+tahu\b", re.IGNORECASE), "confused"),
    (re.compile(r"\btak\s+boleh\b", re.IGNORECASE), "cannot"),
    (re.compile(r"\bnot\s+bad\b", re.IGNORECASE), "not_bad"),
    (re.compile(r"\b(can't|cannot)\s+sleep\b", re.IGNORECASE), "insomnia"),
    (re.compile(r"\b(giving|give)\s+up\b", re.IGNORECASE), "giving_up"),
    (re.compile(r"\b(burnt|burned|burn)\s+out\b", re.IGNORECASE), "burnout"),
    (re.compile(r"\b(drop|dropping)\s+out\b", re.IGNORECASE), "dropout"),
]

# Standard English stop-words with VADER-critical negations, boosters, and contrast
# words explicitly excluded so polarity and emphasis rules remain accurate.
VADER_PROTECTED_WORDS = frozenset({
    # Negations
    'no', 'not', 'nor', 'never', 'neither', 'none', 'nothing', 'nowhere',
    'hardly', 'barely', 'scarcely', 'without', 'cannot',
    "can't", "couldn't", "didn't", "doesn't", "don't", "hadn't", "hasn't",
    "haven't", "isn't", "aren't", "wasn't", "weren't", "won't", "wouldn't",
    "shouldn't", "mustn't", "mightn't", "needn't", "shan't", "ain't",
    # Intensifiers / boosters
    'very', 'really', 'extremely', 'super', 'too', 'so', 'quite', 'most',
    'more', 'less', 'least', 'almost', 'deeply', 'totally', 'completely',
    'utterly', 'slightly', 'highly', 'hugely', 'awfully', 'terribly',
    # Contrast conjunctions used by VADER weighting
    'but', 'however', 'yet', 'although', 'though',
})

STOP_WORDS = frozenset({
    'a', 'about', 'above', 'after', 'again', 'against', 'all', 'am', 'an',
    'and', 'any', 'are', 'as', 'at', 'be', 'because', 'been', 'before',
    'being', 'below', 'between', 'both', 'by', 'could', 'did', 'do', 'does',
    'doing', 'down', 'during', 'each', 'few', 'for', 'from', 'further',
    'had', 'has', 'have', 'having', 'he', "he'd", "he'll", "he's", 'her',
    'here', "here's", 'hers', 'herself', 'him', 'himself', 'his', 'how',
    "how's", 'i', "i'd", "i'll", "i'm", "i've", 'if', 'in', 'into', 'is',
    'it', "it's", 'its', 'itself', "let's", 'me', 'my', 'myself', 'of',
    'off', 'on', 'once', 'only', 'or', 'other', 'ought', 'our', 'ours',
    'ourselves', 'out', 'over', 'own', 'same', 'she', "she'd", "she'll",
    "she's", 'should', 'some', 'such', 'than', 'that', "that's", 'the',
    'their', 'theirs', 'them', 'themselves', 'then', 'there', "there's",
    'these', 'they', "they'd", "they'll", "they're", "they've", 'this',
    'those', 'through', 'to', 'under', 'until', 'up', 'was', 'we', "we'd",
    "we'll", "we're", "we've", 'were', 'what', "what's", 'when', "when's",
    'where', "where's", 'which', 'while', 'who', "who's", 'whom', 'why',
    "why's", 'with', 'would', 'you', "you'd", "you'll", "you're", "you've",
    'your', 'yours', 'yourself', 'yourselves',
}) - VADER_PROTECTED_WORDS

IRREGULAR_LEMMAS = {
    'coping': 'cope',
    'coped': 'cope',
    'better': 'good',
    'best': 'good',
    'worse': 'bad',
    'worst': 'bad',
    'felt': 'feel',
    'feeling': 'feel',
    'feelings': 'feel',
    'lost': 'lose',
    'losing': 'lose',
    'broken': 'break',
    'breaking': 'break',
    'burnt': 'burn',
    'burned': 'burn',
    'burning': 'burn',
    'falling': 'fall',
    'fallen': 'fall',
    'fell': 'fall',
    'failing': 'fail',
    'failed': 'fail',
    'worrying': 'worry',
    'worried': 'worry',
    'worries': 'worry',
    'crying': 'cry',
    'cried': 'cry',
    'trying': 'try',
    'tried': 'try',
    'studying': 'study',
    'studied': 'study',
    'studies': 'study',
    'struggling': 'struggle',
    'struggled': 'struggle',
    'struggles': 'struggle',
    'stressed': 'stress',
    'stressing': 'stress',
    'overwhelmed': 'overwhelm',
    'overwhelming': 'overwhelm',
    'exhausted': 'exhaust',
    'exhausting': 'exhaust',
    'depressed': 'depress',
    'depressing': 'depress',
    'frustrated': 'frustrate',
    'frustrating': 'frustrate',
    'confused': 'confuse',
    'confusing': 'confuse',
    'disappointed': 'disappoint',
    'disappointing': 'disappoint',
    'motivated': 'motivate',
    'motivating': 'motivate',
    'encouraged': 'encourage',
    'encouraging': 'encourage',
    'supported': 'support',
    'supporting': 'support',
    'understood': 'understand',
    'understanding': 'understand',
    'helped': 'help',
    'helping': 'help',
    'having': 'have',
    'going': 'go',
    'went': 'go',
    'gone': 'go',
    'made': 'make',
    'making': 'make',
    'given': 'give',
    'giving': 'give',
    'taken': 'take',
    'taking': 'take',
    'caught': 'catch',
    'taught': 'teach',
    'thought': 'think',
    'thoughts': 'thought',
    'difficulties': 'difficulty',
    'classes': 'class',
    'courses': 'course',
    'assignments': 'assignment',
    'deadlines': 'deadline',
    'meetings': 'meeting',
    'sessions': 'session',
    'lecturers': 'lecturer',
    'advisors': 'advisor',
    'mentors': 'mentor',
    'students': 'student',
    'projects': 'project',
    'problems': 'problem',
    'issues': 'issue',
    'exams': 'exam',
    'grades': 'grade',
    'results': 'result',
}

_TOKEN_PATTERN = re.compile(r"[A-Za-z]+(?:['_-][A-Za-z]+)*")
_DOUBLE_CONSONANT_END = re.compile(r"([bcdfghjklmnpqrstvwxz])\1$")


def normalize_text(text):
    """Normalize informal contractions, Manglish negations, and academic idioms."""
    cleaned = (text or '').strip()
    for pattern, replacement in _NORMALIZATION_RULES:
        cleaned = pattern.sub(replacement, cleaned)
    return cleaned


def tokenize_text(text):
    """Split raw feedback into word tokens (preserving contractions and idioms)."""
    return _TOKEN_PATTERN.findall(normalize_text(text))


def remove_stopwords(tokens):
    """Remove filler stop-words while preserving VADER negations and boosters."""
    return [tok for tok in tokens if tok.lower() not in STOP_WORDS]


def lemmatize_token(token):
    """Convert an English token into its base lemma form."""
    lower = token.lower()
    if len(lower) <= 3 or "'" in lower or "_" in lower or lower in VADER_PROTECTED_WORDS:
        return lower

    if lower in IRREGULAR_LEMMAS:
        return IRREGULAR_LEMMAS[lower]

    if lower.endswith('ies') and len(lower) > 4:
        return lower[:-3] + 'y'

    if lower.endswith('ing') and len(lower) > 5:
        stem = lower[:-3]
        if _DOUBLE_CONSONANT_END.search(stem):
            return stem[:-1]
        if (stem + 'e') in _LEXICON:
            return stem + 'e'
        return stem

    if lower.endswith('ed') and len(lower) > 4:
        stem = lower[:-2]
        if _DOUBLE_CONSONANT_END.search(stem):
            return stem[:-1]
        if (stem + 'e') in _LEXICON:
            return stem + 'e'
        return stem

    if lower.endswith(('ches', 'shes', 'xes', 'zes', 'sses')) and len(lower) > 4:
        return lower[:-2]

    if lower.endswith('s') and not lower.endswith(('ss', 'us', 'is', 'ous')) and len(lower) > 3:
        return lower[:-1]

    return lower


def _vader_safe_token(original_token, lemma):
    """Keep VADER lexicon hits and ALL-CAPS emphasis intact for accurate scoring."""
    lower = original_token.lower()
    chosen = lemma

    # If the inflected word is directly in VADER's lexicon (e.g., 'stressed',
    # 'overwhelmed', 'disappointing'), keep it when the lemma isn't in the lexicon
    # so lemmatization does not drop a sentiment signal.
    if lower in _LEXICON and lemma not in _LEXICON:
        chosen = lower

    if original_token.isupper() and len(original_token) > 1:
        return chosen.upper()
    return chosen


def preprocess_text(text):
    """Run VADER-safe NLP preprocessing: tokenization, stop-word removal, lemmatization."""
    raw = (text or '').strip()
    tokens = tokenize_text(raw)
    filtered_tokens = remove_stopwords(tokens)
    lemmatized_tokens = [lemmatize_token(tok) for tok in filtered_tokens]

    vader_tokens = [
        _vader_safe_token(orig, lemma)
        for orig, lemma in zip(filtered_tokens, lemmatized_tokens)
    ]

    # Preserve up to 4 exclamation marks so VADER's punctuation intensifier still works.
    excl_count = min(raw.count('!'), 4)
    processed_text = ' '.join(vader_tokens)
    if processed_text and excl_count > 0:
        processed_text = f"{processed_text}{'!' * excl_count}"

    return {
        'tokens': tokens,
        'filtered_tokens': filtered_tokens,
        'lemmatized_tokens': lemmatized_tokens,
        'processed_text': processed_text,
    }


def categorize_compound_score(compound):
    """Map VADER compound polarity (-1.0 to +1.0) to proposal categories."""
    if compound >= 0.05:
        return 'Positive'
    if compound <= -0.05:
        return 'Concerning'
    return 'Neutral'


def analyze_sentiment(text):
    """Preprocess feedback and compute VADER sentiment scores and risk label."""
    preprocessing = preprocess_text(text)
    scoring_input = preprocessing['processed_text'] or (text or '').strip()
    scores = _analyzer.polarity_scores(scoring_input)
    compound = round(float(scores['compound']), 4)
    label = categorize_compound_score(compound)

    return {
        'label': label,
        'score': compound,
        'is_at_risk': label == 'Concerning',
        'scores': {
            'positive': round(float(scores['pos']), 4),
            'neutral': round(float(scores['neu']), 4),
            'negative': round(float(scores['neg']), 4),
        },
        'preprocessing': preprocessing,
    }


def analyze_consultation_record(record, analyzed_by=None):
    """Run VADER sentiment analysis on a consultation record's feedback and persist it."""
    feedback_text = (record.student_feedback or '').strip()
    if not feedback_text:
        return None, None

    from .models import SentimentAnalysisResult

    result = analyze_sentiment(feedback_text)
    preprocessing = result['preprocessing']
    sentiment_obj, _ = SentimentAnalysisResult.objects.update_or_create(
        consultation=record,
        defaults={
            'analyzed_text': feedback_text,
            'processed_text': preprocessing['processed_text'],
            'lemmatized_tokens': preprocessing['lemmatized_tokens'],
            'compound_score': result['score'],
            'positive_score': result['scores']['positive'],
            'neutral_score': result['scores']['neutral'],
            'negative_score': result['scores']['negative'],
            'label': result['label'],
            'is_at_risk': result['is_at_risk'],
            'analyzed_by': analyzed_by,
        },
    )
    return sentiment_obj, result
