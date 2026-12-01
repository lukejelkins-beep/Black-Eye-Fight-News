"""Conservative, deterministic duplicate filtering for BEFN news publishing.

Applied *before* writing news-live.json. Keep the strongest sourced version
without collapsing distinct fights, developments, or later follow-ups.
"""
from datetime import datetime, timezone
from urllib.parse import urlsplit, urlunsplit, parse_qsl, urlencode
import re
import unicodedata

TRACKING_KEYS={'fbclid','gclid','mc_cid','mc_eid','igshid','ref','ref_src','source','utm_source','utm_medium','utm_campaign','utm_term','utm_content'}
STOP={'a','an','the','to','and','or','of','in','on','at','for','from','after','before',
      'with','as','by','is','are','was','were','will','be','has','have','had','new',
      'latest','report','reports','says','said','reveals','breaking','exclusive','video'}
# A follow-up is a distinct news event, even about the same athletes.
UPDATES={'confirmed','announced','rumored','rumoured','injured','withdraws','withdrawn',
         'cancelled','postponed','wins','won','loses','lost','knockout','stopped',
         'weigh','weighin','signed','signs','suspended','returns','retired'}

def canonical_url(url):
    p=urlsplit(str(url or '').strip())
    host=(p.hostname or '').lower().removeprefix('www.')
    if p.scheme not in ('http','https') or not host: return ''
    path=re.sub(r'/+','/',p.path).rstrip('/') or '/'
    query=urlencode(sorted((k,v) for k,v in parse_qsl(p.query,keep_blank_values=True)
                           if k.lower() not in TRACKING_KEYS and not k.lower().startswith('utm_')))
    return urlunsplit(('https',host,path,query,''))

def title_terms(title):
    text=unicodedata.normalize('NFKD',str(title or '')).encode('ascii','ignore').decode().lower()
    return [w for w in re.findall(r'[a-z0-9]+',text) if w not in STOP]

def title_key(title):
    return ' '.join(title_terms(title))

def published(article):
    try:
        s=str(article.get('publishedAt','')).replace('Z','+00:00')
        result=datetime.fromisoformat(s)
        return result if result.tzinfo else result.replace(tzinfo=timezone.utc)
    except (ValueError,TypeError):return None


# High-confidence event signatures catch differently worded reports about the
# *same development*. Never merge merely because two articles mention a fighter.
EVENT_PATTERNS={
 'contract-extension':r'\b(?:extension|extends?|re-signs?|renews?|renewal)\b',
 'fight-booking':r'\b(?:booked|scheduled|set to face|to fight|fight announced)\b',
 'withdrawal':r'\b(?:withdraws?|withdrawn|pulls? out)\b',
 'cancellation':r'\b(?:cancelled|canceled|called off)\b',
 'postponement':r'\b(?:postponed|delayed)\b',
 'retirement':r'\b(?:retired|retires|retirement)\b',
 'injury':r'\b(?:injured|injury|hospitalized|hospitalised)\b',
 'suspension':r'\b(?:suspended|suspension)\b'
}
GENERIC_SUBJECT=set(('ufc mma boxing fighter fighters announcer commentator broadcaster broadcast '
 'team long term multi year contract extension signs signed extends continue continues role '
 'years year deal major news official confirmed report announces announced fight bout match '
 'championship champion world title record breaking').split())
def event_kind(title):
    name=title.lower()
    for kind,pattern in EVENT_PATTERNS.items():
        if re.search(pattern,name):return kind
    return ''

def subject_terms(title):
    return set(title_terms(title))-GENERIC_SUBJECT

def same_event(a,b):
    kind=event_kind(a.get('title',''))
    if not kind or kind!=event_kind(b.get('title','')):return False
    left,right=subject_terms(a.get('title','')),subject_terms(b.get('title',''))
    shared=left&right
    # Matching two rare subject tokens (e.g. 'jon'+'anik') plus the event type
    # is a stronger signal than generic sport/promotion overlap.
    if len(shared)<2:return False
    # Contract renewals have distinctive event semantics and should be grouped
    # even when the publishers phrase the duration differently.
    if kind=='contract-extension':
        return len(shared)>=2 and (len(shared)/min(len(left),len(right))>=.65)
    # Other incidents need a high subject overlap; protect follow-up angles.
    return len(shared)>=3 and len(shared)/min(len(left),len(right))>=.85

# High-confidence editorial rewrite matching. Keep different developments and
# different editorial formats, even when they mention the same UFC event.
BOILERPLATE=set(('ufc mma boxing pfl one rizin raf fight fights fighter fighters bout card '
 'title champion championship world heavyweight lightweight bantamweight featherweight '
 'middleweight welterweight event match vs versus news video live stream report reports '
 'official preview previews prediction predictions interview reaction recap highlights '
 'countdown conference press media day updates update coach conversation polymarket').split())

def distinctive(title):
    return set(title_terms(title))-BOILERPLATE-{w for w in title_terms(title) if w.isdigit()}

def headline_stage(title):
    t=str(title or '').lower()
    rules=[
      ('declined',r'\b(?:turns? down|declines?|rejects?)\b'),
      ('offered',r'\b(?:offered?|offer)\b'),
      ('meeting',r'\b(?:meeting|met with)\b'),
      ('withdrawal',r'\b(?:withdrawn|withdraws?|out of|pulls? out)\b'),
      ('cancelled',r'\b(?:cancelled|canceled|called off)\b'),
      ('postponed',r'\b(?:postponed|delayed)\b'),
      ('result',r'\b(?:knocked out|knockout|wins?|defeats?|stops?|submits?)\b'),
      ('unconfirmed',r'\b(?:rumou?rs?|reportedly|possible|could|may)\b')]
    return next((kind for kind,pattern in rules if re.search(pattern,t)),'')

def reworded_headline(a,b):
    left,right=distinctive(a.get('title')),distinctive(b.get('title'))
    common=len(left&right)
    if common<5 or min(len(left),len(right))<5:return False
    if headline_stage(a.get('title'))!=headline_stage(b.get('title')):return False
    return common/min(len(left),len(right))>=.78 and common/len(left|right)>=.50

def matching_booking(a,b):
    def booking(t):
        return bool(re.search(r'\b(?:booked|added to|make (?:a |his |her )?(?:boxing |mma )?debut|scheduled|set to face|fight announced)\b',str(t or ''),re.I))
    left,right=distinctive(a.get('title')),distinctive(b.get('title'))
    common=len(left&right)
    return booking(a.get('title')) and booking(b.get('title')) and common>=4 and common/min(len(left),len(right))>=.70

def matching_event_media(a,b):
    def card(t):
        m=re.search(r'\b(?:ufc|pfl|raf|rizin)\s*[- ]?\d+\b',str(t or ''),re.I)
        return re.sub(r'[- ]+','',m.group(0).lower()) if m else ''
    def kind(t):
        t=str(t or '')
        return 'press-conference' if re.search(r'press[ -]?conference',t,re.I) else 'media-day' if re.search(r'media[ -]?day',t,re.I) else ''
    x,y=a.get('title',''),b.get('title','')
    return bool(card(x) and card(x)==card(y) and kind(x) and kind(x)==kind(y) and
                re.search(r'\b(?:video|stream|watch|live)\b',x,re.I) and
                re.search(r'\b(?:video|stream|watch|live)\b',y,re.I))

# Same story, different headline (owner, 2 Dec 2026: "a LOT of duplicate articles ... so much noise"). Publishers
# rewrite the same news in their own words ("Mirko Cro Cop books MMA return" / "Legendary Cro-Cop returns"), which the
# rules above never match. Two headlines are one story when, within 36 hours, they share at least three distinctive
# words (names and the news itself, after light stemming and a few synonyms) making up 40% of the shorter one, and
# they are not at different stages of a story (offer vs turned down, rumour vs result).
STORY_HOURS=36
STORY_GENERIC=BOILERPLATE|GENERIC_SUBJECT|set(('he she his her him they them their it its this that being been not no '
 'but if so up out over into about than then just still now why how what who when where which all more most '
 'claims claim admits admit responds respond comments comment says say tells tell explains explain reacts react '
 'thinks think believes believe wants want gets get make makes made could would should may might can '
 'year years old time times day days week weeks next last first one two three plan plans big huge massive '
 'legend legendary star former ex reveal reveals opens open details detail on off back '
 'prospect prospects unbeaten undefeated rising top contender veteran'.split()))
STORY_SYNONYMS={'died':'death','dies':'death','die':'death','passes':'death','passed':'death','passing':'death',
 'returns':'return','returning':'return','comeback':'return','punished':'punish','punishing':'punish',
 'punishment':'punish','knockout':'ko','knocked':'ko','kos':'ko'}
def story_stem(w):
    w=STORY_SYNONYMS.get(w,w)
    for end in ('ing','ed','es','s'):
        if len(w)>len(end)+3 and w.endswith(end):
            w=w[:-len(end)];break
    return STORY_SYNONYMS.get(w,w)
def story_seq(title):
    text=re.sub(r'(\w)-(\w)',r'\1 \2',str(title or ''))
    out=[]
    for w in title_terms(text):
        s=story_stem(w)
        if w in STORY_GENERIC or s in STORY_GENERIC or len(s)<2:continue
        out.append(s)
    return out
def story_terms(title):
    return set(story_seq(title))
def story_runs(x,y):
    """The shared words, grouped: a run of words that sits together in both headlines (a full name, "slam
    knockout") is one group, so a name alone never makes two stories one."""
    shared=set(x)&set(y)
    pairs={(y[i],y[i+1]) for i in range(len(y)-1)}
    runs=[];prev=None
    for w in x:
        if w not in shared:prev=None;continue
        if prev is None or (prev,w) not in pairs:runs.append([])
        runs[-1].append(w);prev=w
    return runs
# Common first names are never the rare word that ties two stories together.
FIRST_NAMES=set(('michael mike john johnny james daniel dan david anthony chris christian carlos jose luis juan '
 'alex alexander ian paul jake tyson ryan sean justin brandon kevin matt matthew mark joe joseph ben robert '
 'tom thomas nick jon jack josh joshua aaron adam andre andrew charles israel islam'.split()))
def same_story(a,b,df=None):
    """df: how many headlines in the batch use each word. A run counts as rare when its rarest word is in at most
    RARE headlines; the busiest names of the week (a headliner, the event itself) are not rare."""
    if a.get('sport')!=b.get('sport'):return False
    ta,tb=published(a),published(b)
    if not ta or not tb or abs((ta-tb).total_seconds())>STORY_HOURS*3600:return False
    sa,sb=headline_stage(a.get('title')),headline_stage(b.get('title'))
    if sa and sb and sa!=sb:return False
    # Different numbered events (RAF 15 / RAF 17, UFC 335 / UFC 336) are different news.
    ea,eb=event_numbers(a.get('title')),event_numbers(b.get('title'))
    if ea and eb and not ea&eb:return False
    x,y=story_seq(a.get('title')),story_seq(b.get('title'))
    shared=set(x)&set(y)
    if len(shared)<3 or len(shared)/max(1,min(len(set(x)),len(set(y))))<.4:return False
    runs=story_runs(x,y)
    # Two results that each name someone the other does not (a different opponent) are different fights.
    won=re.compile(r'\b(?:knocks? out|knocked out|beats?|defeats?|stops?|submits?|finishes|edges?|outpoints?|crushes)\b',re.I)
    if won.search(str(a.get('title'))) and won.search(str(b.get('title'))):
        def other_name(p,q):
            left=[w if w not in q else None for w in p]
            return any(left[i] and left[i+1] for i in range(len(left)-1))
        if other_name(x,set(y)) and other_name(y,set(x)):return False
    if len(runs)>=3:return True
    df=df or {}
    rare=[r for r in runs if min(df.get(w,1) for w in r)<=RARE and not (len(r)==1 and r[0] in FIRST_NAMES)]
    return len(runs)>=2 and bool(rare)
RARE=6
def event_numbers(title):
    return {re.sub(r'[\s-]+','',m.lower()) for m in re.findall(r'\b(?:ufc|raf|pfl|rizin|one|ksw|cw|bkfc|fnc|fight night)[\s-]*\d+\b',str(title or ''),re.I)}
def story_df(articles):
    df={}
    for a in articles:
        for w in story_terms(a.get('title')):df[w]=df.get(w,0)+1
    return df

def duplicate_of(a,b,df=None):
    if canonical_url(a.get('url')) and canonical_url(a.get('url'))==canonical_url(b.get('url')):
        return True
    # A near-identical title from two publishers within three days is the same story.
    # Different sports and separated news cycles are never combined by fuzzy matching.
    if a.get('sport')!=b.get('sport'):return False
    ta,tb=published(a),published(b)
    if not ta or not tb or abs((ta-tb).total_seconds())>72*3600:return False
    x,y=title_terms(a.get('title')),title_terms(b.get('title'))
    if not x or not y:return False
    if x==y:return True
    if same_event(a,b) or reworded_headline(a,b) or matching_booking(a,b) or matching_event_media(a,b):return True
    if same_story(a,b,df):return True
    sa,sb=set(x),set(y)
    if min(len(sa),len(sb))<6:return False
    if (sa & UPDATES)!=(sb & UPDATES):return False
    overlap=len(sa & sb)
    # Exact overlapping core with minor publisher differences only;
    # never collapse articles merely because they mention the same fighter.
    return overlap/len(sa|sb)>=.88 and overlap/min(len(sa),len(sb))>=.90

def quality(a):
    return (
      bool(a.get('image') and isinstance(a['image'],dict) and a['image'].get('url')),
      min(3,len(a.get('summaryPoints',[]) if isinstance(a.get('summaryPoints'),list) else [])),
      bool(a.get('sourceMethod') is None),  # favor direct publisher originals
      int(a.get('score') or 0),
      published(a) or datetime.min.replace(tzinfo=timezone.utc)
    )

def deduplicate(articles):
    """Return (kept, rejected) with reproducible editorial selection.

    Each kept article also records how many different sources ran the same story
    (`coverage`) and which ones (`alsoCoveredBy`), so the site can find the most
    covered story. Counting never changes which article is kept.
    """
    kept=[]; rejected=[]; carried={}
    ordered=sorted(articles,key=quality,reverse=True)
    dfs={}
    for a in articles:dfs.setdefault(a.get('sport'),[]).append(a)
    dfs={k:story_df(v) for k,v in dfs.items()}
    # Stories that match one another are one group even when not every pair matches directly ("Cro Cop books
    # return" and "Cro-Cop returns, faces Moeil" both match "Cro Cop ends retirement, fights Moeil"). The best
    # copy of each group (photo, summary, direct publisher, score, time) is kept.
    parent=list(range(len(ordered)))
    def find(i):
        while parent[i]!=i:parent[i]=parent[parent[i]];i=parent[i]
        return i
    for i,a in enumerate(ordered):
        for j in range(i):
            ri,rj=find(i),find(j)
            if ri!=rj and duplicate_of(a,ordered[j],dfs.get(a.get('sport'))):
                parent[max(ri,rj)]=min(ri,rj)  # the best copy (lowest index) heads its group
    for i,a in enumerate(ordered):
        root=find(i)
        if root==i:
            kept.append(a); carried[id(a)]=set();continue
        winner=ordered[root]
        rejected.append({'url':a.get('url'),'title':a.get('title'),'source':a.get('source'),
                         'keptUrl':winner.get('url'),'keptTitle':winner.get('title'),'reason':'same story'})
        if a.get('source') and a.get('source')!=winner.get('source'):
            carried[id(winner)].add(a['source'])
    for a in kept:
        others=sorted(carried[id(a)])
        a['coverage']=1+len(others)
        if others:a['alsoCoveredBy']=others
        else:a.pop('alsoCoveredBy',None)
    return kept,rejected


def pick_leads(articles,now,fresh_hours=48):
    """Two lead stories: the newest, and the one the most sources are running.

    Only stories from the last `fresh_hours` count. A story with a photo wins ties.
    The two leads are never the same story; if the most-covered story is also the
    newest, the next most-covered one is used. Returns {'newest':url,'mostCovered':url}
    with None where no story qualifies.
    """
    def when(a):
        t=published(a)
        return t
    fresh=[a for a in articles if when(a) and (now-when(a)).total_seconds()<=fresh_hours*3600]
    has_photo=lambda a:1 if (a.get('image') or {}).get('url') else 0
    newest=max(fresh,key=lambda a:(when(a),has_photo(a)),default=None)
    pool=[a for a in fresh if newest is None or a.get('url')!=newest.get('url')]
    covered=max(pool,key=lambda a:(a.get('coverage',1),has_photo(a),when(a)),default=None)
    return {'newest':newest.get('url') if newest else None,
            'mostCovered':covered.get('url') if covered and covered.get('coverage',1)>1 else None}


def audit(articles):
    """The check run after every refresh (owner, 2 Dec 2026: "do an audit when you push news articles each time
    whether there is duplication"). Pairs of published stories that still look alike on a looser test (same sport,
    36 hours, three shared words in two separate groups, rarity ignored) are listed for review; they are not removed.
    Returns {'checked': n, 'possibleDuplicates': [{'a','b','sport'}...]} (at most 20)."""
    out=[]
    by={}
    for a in articles:by.setdefault(a.get('sport'),[]).append(a)
    for sport,group in by.items():
        for i,a in enumerate(group):
            for b in group[i+1:]:
                ta,tb=published(a),published(b)
                if not ta or not tb or abs((ta-tb).total_seconds())>STORY_HOURS*3600:continue
                x,y=story_seq(a.get('title')),story_seq(b.get('title'))
                if len(set(x)&set(y))>=3 and len(story_runs(x,y))>=2:
                    out.append({'sport':sport,'a':a.get('title'),'b':b.get('title')})
    return {'checked':len(articles),'possibleDuplicates':out[:20],'possibleDuplicateCount':len(out)}
