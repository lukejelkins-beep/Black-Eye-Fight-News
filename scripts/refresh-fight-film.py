#!/usr/bin/env python3
"""Curate fresh, original fight finishes/highlights from verified promotion feeds.

Uses YouTube's publicly exposed Atom upload feeds; no scraping of video files,
fabricated video references, API keys, or third-party rehosting. RSS can lag.
Only pair-matched bout-specific uploads receive a link in results.json.
"""
import datetime as dt
import json
import os
import concurrent.futures
import re
import sys
import unicodedata
import urllib.parse
import urllib.request
import urllib.error
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
FILM=ROOT/'data/fight-film.json'
RESULTS=ROOT/'data/results.json'
CLIPS=ROOT/'data/ufc-finish-clips.json'
METRICS=ROOT/'data/ufc-postfight-metrics.json'
PINNED=ROOT/'data/fight-film-pinned.json'
ATOM={'a':'http://www.w3.org/2005/Atom','yt':'http://www.youtube.com/xml/schemas/2015'}
CHANNELS=[
 ('DAZN Boxing','UCurvRE5fGcdUgCYWgh-BDsg','boxing','Boxing'),
 ('Top Rank Boxing','UCbzRzJNHx7ZLlJML9BjZQVQ','boxing','Boxing'),
 ('UFC','UCvgfXK4nTYKudb0rFR6noLA','combat','MMA'),
 ('RIZIN Fighting Federation','UCZZ0UGjWsRdM8_5bsqtxYaQ','combat','MMA'),
 ('Cage Warriors','c/CageWarriorsTV','combat','MMA'),
 ('PFL','UCPrONRG9hO1f-OrxW-WH-xg','combat','MMA'),
 ('ONE Championship','UCiormkBf3jm6mfb7k0yPbKA','combat','MMA / Grappling'),
 ('Real American Freestyle','UCB0zHtqhvp2fuz0kJJlUpQw','combat','Wrestling / RAF'),
 ('FloGrappling','UCeOvhU6RbmEj8GKFiIMWxKQ','combat','BJJ / Grappling'),
 ('IBJJF','UCuEclQFX1C12JpywNDNMHIg','combat','BJJ / Grappling'),
 ('United World Wrestling','@unitedworldwrestling','combat','Wrestling / RAF'),
 ('ADCC Official','@adcc-official','combat','BJJ / Grappling'),
 ('UFC BJJ','@ufcbjjofficial','combat','BJJ / Grappling'),
 ('RIZIN','UCZZ0UGjWsRdM8_5bsqtxYaQ','combat','MMA'),
 ('KSW','UCv_fwQqff6zEFDxfJh_03fg','combat','MMA'),
 ('TNT Fight Sports','UC-hWvVvE-crFl5vg5G8QbqA','combat','MMA')
]
# UFC posts a short for almost every finish and a card has 12+ fights, so the newest 6 uploads age out of re-verification
# (and out of the 48 h Australian-playback gate) within hours. Look at the whole RSS window (15) for UFC; others stay at 6.
PER_CHANNEL={'UFC':15}
KEYWORDS=re.compile(r'\b(highlights?|knockouts?|knock(?:s|ed)?\s*out|ko|tko|stoppage|stops|stopped|finish(?:es|ed)?|finishing|submission|submits?|tapout|tap out|pins?|tech fall|technical fall|best moments|fight recap|match recap|full fight|full match|first [0-9]+ matches|full bout|wrestling finals|bjj finals|world championship highlights|final moments|leg locks|chokes?|ground and pound|full fight|full match|full bout|najlepsze momenty|nokaut|poddanie|ハイライト|試合|一本)\b',re.I)
NEGATIVE=re.compile(r'\b(previews?|predictions?|interviews?|press conference|weigh[- ]?in|face[- ]?off|watchalong|podcast|training|tutorial|how to|explained|reacts?|rumours?|breakdown|breaks down|trailer|teaser|countdown|coming soon|fight week|before the fight|behind the scenes|promo(?:tional)?|presser)\b',re.I)
SPORT_WORDS={
 'Boxing':re.compile(r'\b(boxing|round|ko|tko|knock(?:s|ed)?\s*out|knockout|fight|stoppage|knockdown|highlights?)\b',re.I),
 'MMA':re.compile(r'\b(ufc|mma|pfl|rizin|ksw|cage warriors|fight|finish|submission|knock(?:s|ed)?\s*out|knockout|highlights?|tko|ko|stoppage|full fight|full bout|nokaut|poddanie)\b|試合|ハイライト',re.I),
 'MMA / Grappling':re.compile(r'\b(one championship|mma|fight|submission|knock(?:s|ed)?\s*out|knockout|highlights?|tko|ko|stoppage)\b',re.I),
 'BJJ / Grappling':re.compile(r'\b(bjj|jiu.jitsu|ibjjf|adcc|grappling|nogi|no.gi|submission|choke|leg.lock|highlights?|finals|finish)\b',re.I),
 'Wrestling / RAF':re.compile(r'\b(raf|wrestling|freestyle|pin|takedown|tech fall|highlights?|finals|match|finish)\b',re.I)
}
# Authoritative scope: classify the ruleset shown in the footage, not the promotion
# logo. ONE hosts MMA, grappling, kickboxing and Muay Thai; UFC hosts UFC BJJ.
BJJ_MATCH=re.compile(r'\b(?:ufc[\s-]*bjj|bjj|jiu[\s-]*jitsu|jujitsu|submission grappling|grappling match|adcc|ibjjf|no[\s-]*gi|nogi|greco[\s-]*roman|freestyle wrestling|wrestling|raf[\s-]*\d+)\b',re.I)
STRIKING_MATCH=re.compile(r'\b(?:muay thai|kickbox(?:ing)?|lumpinee|boxing)\b',re.I)
MMA_MATCH=re.compile(r'\b(?:mma|mixed martial arts|ufc(?!\s*-?\s*bjj)|pfl|rizin|ksw|cage warriors|octagon|ground and pound)\b',re.I)

def video_sport(video):
 title=str(video.get('title') or '')
 publisher=str(video.get('publisher') or '')
 discipline=str(video.get('discipline') or '')
 if BJJ_MATCH.search(title):return 'grappling'
 if ('BJJ' in discipline or 'Wrestling' in discipline or 'Grappling' in discipline and publisher!='ONE Championship'):return 'grappling'
 if STRIKING_MATCH.search(title) and (not MMA_MATCH.search(title) or publisher in ('RIZIN','RIZIN Fighting Federation','ONE Championship') and not re.search(r'\b(?:mma|mixed martial arts)\b',title,re.I)):
  if video.get('category')=='boxing' and re.search(r'\bboxing\b',title,re.I):return 'boxing'
  return None  # MMA publishers may also host kickboxing or Muay Thai
 if publisher=='ONE Championship':
  return 'mma' if MMA_MATCH.search(title) else None  # Unknown mixed-rules event
 if video.get('category')=='boxing':return 'boxing'
 return 'mma'

def normal(text):
 return re.sub(r'[^a-z0-9]+',' ',unicodedata.normalize('NFKD',str(text or '')).encode('ascii','ignore').decode().lower()).strip()
def video_kind(title):
 if re.search(r'\b(submission|submits|tapout|tap out|choke|leg lock)\b',title,re.I):return 'Submission'
 if re.search(r'\b(ko|tko|knock(?:s|ed)?\s*out|knockout|stoppage|stops|stopped|knockdown)\b',title,re.I):return 'KO / TKO'
 if re.search(r'\b(pin|tech fall|technical fall)\b',title,re.I):return 'Pin / Technical fall'
 return 'Highlights'
def qualifies(title,discipline):
 if NEGATIVE.search(title) or not KEYWORDS.search(title):return False
 return bool(SPORT_WORDS[discipline].search(title))
def parse_feed(xml,publisher,category,discipline,today=None):
 today=today or dt.datetime.now(dt.timezone.utc).date()
 root=ET.fromstring(xml)
 videos=[]
 for entry in root.findall('a:entry',ATOM):
  vid=(entry.findtext('yt:videoId',default='',namespaces=ATOM) or '').strip()
  title=(entry.findtext('a:title',default='',namespaces=ATOM) or '').strip()
  published=(entry.findtext('a:published',default='',namespaces=ATOM) or '')[:10]
  if not re.fullmatch(r'[a-zA-Z0-9_-]{11}',vid) or not qualifies(title,discipline):continue
  try:date=dt.date.fromisoformat(published)
  except ValueError:continue
  if not (0<=(today-date).days<=21):continue
  videos.append({
   'id':'yt-'+vid,'category':category,'discipline':discipline,
   'title':title,'url':'https://www.youtube.com/watch?v='+vid,
   'thumbnail':'https://i.ytimg.com/vi/'+vid+'/hqdefault.jpg',
   'publisher':publisher,'date':published,'verified':True,'kind':video_kind(title),
   'isFinish':bool(re.search(r'\b(ko|tko|knock(?:s|ed)?\s*out|knockout|stoppage|submission|submits|tapout|pin|tech fall|technical fall)\b',title,re.I)),
   'source':'Verified publisher YouTube upload feed'
  })
 return [dict(video,sport=sport) for video in videos if (sport:=video_sport(video))]
def fetch_feed(channel_id):
 """Prefer Atom; if unavailable, read the publisher's public videos page."""
 if channel_id.startswith('@') or channel_id.startswith('c/'):
  # Read the official publisher's current handle video listing; never invent a channel ID.
  url='https://www.youtube.com/'+channel_id+'/videos'
  request=urllib.request.Request(url,headers={'User-Agent':'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Safari/537.36','Accept-Language':'en-AU,en;q=0.9'})
  with urllib.request.urlopen(request,timeout=15) as res:return res.read(4500000).decode('utf-8','replace')
 rss='https://www.youtube.com/feeds/videos.xml?channel_id='+channel_id
 req=urllib.request.Request(rss,headers={'User-Agent':'Mozilla/5.0 (compatible; FightFilmDesk/1.0)',
                                         'Accept':'application/atom+xml, application/xml;q=0.9'})
 try:
  with urllib.request.urlopen(req,timeout=8) as res:
   xml=res.read().decode('utf-8')
  if '<entry>' in xml or '<entry ' in xml:return xml
 except Exception:
  pass
 url='https://www.youtube.com/channel/'+channel_id+'/videos?view=0&sort=dd&flow=grid'
 req=urllib.request.Request(url,headers={'User-Agent':'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Safari/537.36',
                                         'Accept-Language':'en-AU,en;q=0.9'})
 with urllib.request.urlopen(req,timeout=15) as res:
  html=res.read(4500000).decode('utf-8','replace')
 if 'ytInitialData' not in html:
  raise ValueError('YouTube channel page has no public video listing ('+str(len(html))+' bytes)')
 return html

def parse_channel_videos(html,publisher,category,discipline,today=None,winner=None,result_kind=None):
 """Read YouTube's 2026 lockupViewModel videos, with old renderer fallback.
 With winner (a finish search), a title that names the winner's surname counts even without a finish keyword:
 UFC Shorts are often titled like 'SANTOS WITH THE HEAD KICK #ufc...'. result_kind is then the known result."""
 today=today or dt.datetime.now(dt.timezone.utc).date()
 match=re.search(r'ytInitialData\s*=\s*',html)
 if not match:return []
 try:
  initial,_=json.JSONDecoder().raw_decode(html[match.end():].lstrip())
 except (ValueError,TypeError):return []
 def walk(value):
  if isinstance(value,list):
   for v in value:yield from walk(v)
  elif isinstance(value,dict):
   if isinstance(value.get('lockupViewModel'),dict):
    yield 'lockup',value['lockupViewModel']
   if isinstance(value.get('videoRenderer'),dict):
    yield 'legacy',value['videoRenderer']
   # Shorts in channel search results carry no upload date; a finish search dates them from the AU check (publishedAt).
   if isinstance(value.get('shortsLockupViewModel'),dict):
    yield 'short',value['shortsLockupViewModel']
   if isinstance(value.get('reelItemRenderer'),dict):
    yield 'reel',value['reelItemRenderer']
   for v in value.values():
    if isinstance(v,(dict,list)):yield from walk(v)
 def get_text(value):
  if not isinstance(value,dict):return ''
  return value.get('simpleText') or value.get('content') or ''.join(
   run.get('text','') for run in value.get('runs',[]) if isinstance(run,dict))
 def recent_date(value):
  published=str(value or '').lower()
  m=re.search(r'(\d+)\s+(second|minute|hour|day|week|month|year)s?\s+ago',published)
  if not m:return None
  count=int(m.group(1));unit=m.group(2)
  if unit in ('month','year'):return None
  days=count*7 if unit=='week' else count if unit=='day' else 0
  if days>21:return None
  return (today-dt.timedelta(days=days)).isoformat()
 results=[];seen=set()
 for kind,v in walk(initial):
  if kind=='lockup':
   if v.get('contentType')!='LOCKUP_CONTENT_TYPE_VIDEO':continue
   vid=v.get('contentId','')
   metadata=(v.get('metadata') or {}).get('lockupMetadataViewModel') or {}
   title=get_text(metadata.get('title'))
   # YouTube varies the placement of published-time text within the metadata rows.
   fields=[]
   def collect_text(obj):
    if isinstance(obj,list):
     for item in obj:collect_text(item)
    elif isinstance(obj,dict):
     if isinstance(obj.get('content'),str):fields.append(obj['content'])
     for key,value in obj.items():
      if key!='content' and isinstance(value,(dict,list)):collect_text(value)
   collect_text(metadata.get('metadata') or {})
   date=next((parsed for field in fields if (parsed:=recent_date(field))),None)
  elif kind=='short':
   if not winner:continue
   vid=str((((v.get('onTap') or {}).get('innertubeCommand') or {}).get('reelWatchEndpoint') or {}).get('videoId') or '')
   title=get_text((v.get('overlayMetadata') or {}).get('primaryText')) or str(v.get('accessibilityText') or '').split(',')[0]
   date=''
  elif kind=='reel':
   if not winner:continue
   vid=v.get('videoId','');title=get_text(v.get('headline'));date=''
  else:
   vid=v.get('videoId','')
   title=get_text(v.get('title'))
   date=recent_date(get_text(v.get('publishedTimeText')))
  if not re.fullmatch(r'[A-Za-z0-9_-]{11}',vid) or vid in seen:continue
  named=bool(winner) and not NEGATIVE.search(title) and names_winner(title,winner)
  if date=='' and not named:continue  # an undated Short only through a finish search that names the winner
  if date is None or not (qualifies(title,discipline) or named):continue
  seen.add(vid)
  results.append({'id':'yt-'+vid,'category':category,'discipline':discipline,
   'title':title,'url':'https://www.youtube.com/watch?v='+vid,
   'thumbnail':'https://i.ytimg.com/vi/'+vid+'/mqdefault.jpg',
   'publisher':publisher,'date':date,'verified':True,'kind':(result_kind if named and result_kind and video_kind(title)=='Highlights' else video_kind(title)),
   'isFinish':named or bool(re.search(r'\b(ko|tko|knock(?:s|ed)?\s*out|knockout|stoppage|submission|submits|tapout|pin|tech fall)\b',title,re.I)),
   'source':'Public publisher channel videos page',**({'needsDate':True} if date=='' else {})})
 return [dict(video,sport=sport) for video in results if (sport:=video_sport(video))]


def parse_youtube_data_api(payload,video_id):
 """Use documented YouTube Data API regionRestriction and published thumbnails."""
 for item in payload.get('items',[]):
  if item.get('id')!=video_id:continue
  if (item.get('status') or {}).get('privacyStatus')!='public':return None
  snippet=item.get('snippet') or {}
  content=item.get('contentDetails') or {}
  region=content.get('regionRestriction') or {}
  if 'allowed' in region and 'AU' not in region['allowed']:return None
  if 'blocked' in region and 'AU' in region['blocked']:return None
  choices=snippet.get('thumbnails') or {}
  for quality in ('maxres','standard','high','medium','default'):
   entry=choices.get(quality) or {}
   url=entry.get('url','')
   if re.match(r'^https://(?:i\.ytimg\.com|img\.youtube\.com)/vi/'+re.escape(video_id)+r'/[^?#]+',url):
    out={'thumbnail':url,'auAvailable':True,'auVerification':'youtube-api-region-restriction'}
    if snippet.get('publishedAt'):out['publishedAt']=str(snippet['publishedAt'])[:10]
    if snippet.get('channelTitle'):out['channel']=str(snippet['channelTitle'])
    return out
 return None

def fetch_data_api(video_id):
 key=os.getenv('YOUTUBE_API_KEY','').strip()
 if not key:return None
 from urllib.parse import urlencode
 url='https://www.googleapis.com/youtube/v3/videos?'+urlencode({
  'part':'contentDetails,snippet,status','id':video_id,'key':key})
 req=urllib.request.Request(url,headers={'Accept':'application/json'})
 with urllib.request.urlopen(req,timeout=12) as res:
  payload=json.loads(res.read().decode('utf-8'))
 return parse_youtube_data_api(payload,video_id)

def fetch_player_page(video_id):
 """Try public watch and embeddable-player metadata, fail closed if unavailable."""
 urls=[
  'https://www.youtube.com/watch?v='+video_id+'&hl=en-AU&gl=AU',
  'https://www.youtube-nocookie.com/embed/'+video_id+'?hl=en-AU&gl=AU',
  'https://www.youtube.com/embed/'+video_id+'?hl=en-AU&gl=AU',
 ]
 last=''
 for u in urls:
  try:
   req=urllib.request.Request(u,headers={
    'User-Agent':'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Safari/537.36',
    'Accept-Language':'en-AU,en;q=0.9','Accept':'text/html'})
   with urllib.request.urlopen(req,timeout=10) as response:
    page=response.read(2400000).decode('utf-8','replace')
   last=page
   if parse_australian_player(page,video_id):
    return page
  except Exception:
   continue
 return last

def fetch_embed_player_page(video_id):
 """Check YouTube's official privacy-enhanced public embed when watch requires login."""
 req=urllib.request.Request(
  'https://www.youtube-nocookie.com/embed/'+video_id+'?hl=en-AU&gl=AU',
  headers={'User-Agent':'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Safari/537.36',
           'Accept-Language':'en-AU,en;q=0.9',
           'Accept':'text/html'})
 with urllib.request.urlopen(req,timeout=12) as response:
  return response.read(2500000).decode('utf-8','replace')

def parse_australian_player(html,video_id):
 """Fail closed unless YouTube explicitly lists AU and reports public playback."""
 match=re.search(r'ytInitialPlayerResponse\s*=\s*',html)
 if not match:return None
 try:
  player,_=json.JSONDecoder().raw_decode(html[match.end():].lstrip())
 except (ValueError,TypeError):return None
 if player.get('playabilityStatus',{}).get('status')!='OK':return None
 details=player.get('videoDetails') or {}
 if details.get('videoId')!=video_id or details.get('isPrivate') or details.get('isLiveContent'):
  return None
 micro=(player.get('microformat') or {}).get('playerMicroformatRenderer') or {}
 countries=micro.get('availableCountries')
 if not isinstance(countries,list) or 'AU' not in countries:return None
 thumbs=(details.get('thumbnail') or {}).get('thumbnails') or []
 candidates=[thumb for thumb in thumbs if
  isinstance(thumb,dict) and
  re.match(r'^https://(?:i\.ytimg\.com|img\.youtube\.com)/vi/'+re.escape(video_id)+r'/[^/?#]+\.(?:jpg|webp)',thumb.get('url',''))]
 if not candidates:return None
 preferred=max(candidates,key=lambda t:(t.get('width',0)*t.get('height',0)))
 out={'thumbnail':preferred['url'],'auAvailable':True,'auVerification':'youtube-country-metadata'}
 published=str(micro.get('publishDate') or micro.get('uploadDate') or '')[:10]
 if re.fullmatch(r'\d{4}-\d{2}-\d{2}',published):out['publishedAt']=published
 if details.get('author'):out['channel']=str(details['author'])
 return out

class _NoRedirect(urllib.request.HTTPRedirectHandler):
 def redirect_request(self,*a,**k):return None

def is_youtube_short(video_id,opener=None):
 """YouTube serves /shorts/<id> for a Short and redirects an ordinary video to /watch.
 Returns True, False, or None when the answer is unclear (left unset, so nothing is hidden by guesswork)."""
 if not re.fullmatch(r'[A-Za-z0-9_-]{11}',video_id or ''):return None
 opener=opener or urllib.request.build_opener(_NoRedirect)
 req=urllib.request.Request('https://www.youtube.com/shorts/'+video_id,method='HEAD',headers={
  'User-Agent':'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Safari/537.36'})
 try:
  with opener.open(req,timeout=10) as res:
   return True if res.status==200 else None
 except urllib.error.HTTPError as e:
  if e.code in (301,302,303,307,308):
   return False if '/watch' in (e.headers.get('Location') or '') else None
  return None
 except Exception:
  return None

def mark_shorts(videos,check=is_youtube_short,limit=60):
 """Owner, 25 Nov 2026: a Short never leads Fight film, even when its title has no #shorts.
 Checks YouTube clips not yet marked, at most `limit` per run; returns how many were checked."""
 done=0
 for v in videos:
  if done>=limit:break
  if 'isShort' in v or not str(v.get('id','')).startswith('yt-'):continue
  answer=check(v['id'][3:]);done+=1
  if answer is not None:v['isShort']=answer
 return done

def verify_au(video,fetch_page=fetch_player_page):
 video_id=video['id'][3:] if video.get('id','').startswith('yt-') else ''
 if not re.fullmatch(r'[A-Za-z0-9_-]{11}',video_id):return None
 try:
  meta=fetch_data_api(video_id)
  page=''
  if not meta:
   page=fetch_page(video_id)
   meta=parse_australian_player(page,video_id)
  if not meta and fetch_page is fetch_player_page:
   try:
    embed=fetch_embed_player_page(video_id)
    meta=parse_australian_player(embed,video_id)
    if not meta:
     print('Australian embed metadata unavailable',video_id,'player token',embed.find('ytInitialPlayerResponse'),'page bytes',len(embed),file=sys.stderr)
   except Exception as exc:
    print('Australian embed check failed',video_id,type(exc).__name__,str(exc)[:70],file=sys.stderr)
 except Exception as exc:
  print('Unable to verify Australia availability for',video_id,type(exc).__name__,str(exc)[:75],file=sys.stderr)
  return None
 if not meta:
  match=re.search(r'ytInitialPlayerResponse\s*=\s*',page)
  if not match:
   print('AU check missing player metadata',video_id,'page bytes',len(page),file=sys.stderr)
  else:
   try:
    player,_=json.JSONDecoder().raw_decode(page[match.end():].lstrip())
    micro=(player.get('microformat') or {}).get('playerMicroformatRenderer') or {}
    countries=micro.get('availableCountries')
    details=player.get('videoDetails') or {}
    print('AU check rejected',video_id,'player',player.get('playabilityStatus',{}).get('status'),'AU listed',('AU' in countries if isinstance(countries,list) else None),'countries',(len(countries) if isinstance(countries,list) else None),'thumbs',len((details.get('thumbnail') or {}).get('thumbnails') or []),file=sys.stderr)
   except (ValueError,TypeError,AttributeError):
    print('AU check malformed player',video_id,file=sys.stderr)
  return None
 out={**video,**meta}
 out['auVerifiedAt']=dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds').replace('+00:00','Z')
 return out

def last_verified_recent(video,now):
 stamp=video.get('auVerifiedAt','')
 if not(video.get('auAvailable') is True and video.get('auVerification') in ('youtube-country-metadata','youtube-api-region-restriction') and video.get('thumbnail')):
  return False
 try:age=(now-dt.datetime.fromisoformat(stamp.replace('Z','+00:00'))).total_seconds()
 except (TypeError,ValueError):return False
 return 0<=age<6*3600

def names_winner(title,winner):
 """A UFC card Short (#ufc... hashtag) naming the winner (full name or surname). Only card Shorts: without the hashtag, a
 title naming a boxer let in previews and vlogs on 6 Dec 2026 ("FINAL WORDS", "tier list", "in camp")."""
 if not re.search(r'#ufc',str(title),re.I):return False
 t=' '+normal(title)+' ';full=normal(winner);last=surname(winner)
 return bool(full and ' '+full+' ' in t) or (len(last)>=4 and ' '+last+' ' in t)
def surname(fighter):
 terms=normal(fighter).split()
 return terms[-1] if terms else ''
def exact_bout_video(video,row):
 """Never claim a video is the finish from a bout based on one fighter alone."""
 if row.get('status')!='completed':return False
 if ('boxing' if row.get('sport')=='Boxing' else 'combat')!=video['category']:return False
 title=normal(video['title'])
 names=[surname(f['name']) for f in row['fighters']]
 if not all(len(n)>=4 and re.search(r'(?<![a-z0-9])'+re.escape(n)+r'(?![a-z0-9])',title) for n in names):return False
 try:gap=(dt.date.fromisoformat(video['date'])-dt.date.fromisoformat(row['date'])).days
 except (ValueError,KeyError):return False
 return 0<=gap<=10
def curated_official_video(video):
 """Preserve hand-checked publisher video pages without claiming AU playback verification.

 Unlike YouTube uploads, source-hosted clips are labelled external and are never
 treated as Australian-verified video or auto-attached as AU-approved result links.
 """
 from urllib.parse import urlparse
 if video.get('sourceType')!='publisher-video-page' or video.get('verified') is not True:
  return False
 if not video.get('isFinish') or video.get('category')!='combat':
  return False
 if not video.get('thumbnail') or not video.get('eventId'):
  return False
 try:
  u=urlparse(video['url'])
  valid=(u.scheme=='https' and (
   (u.hostname=='www.ufc.com' and re.fullmatch(r'/video/\d+',u.path)) or
   (u.hostname=='www.mmafighting.com' and u.path.startswith('/ufc/'))))
  date=dt.date.fromisoformat(video['date'])
  age=(dt.datetime.now(dt.timezone.utc).date()-date).days
  return valid and 0<=age<=21
 except (TypeError,ValueError,KeyError):return False

def pinned_videos(pinned,today):
 """Owner-supplied links (data/fight-film-pinned.json), as candidates for the AU check, for 21 days after the fight."""
 out=[]
 for p in (pinned or {}).get('pinned') or []:
  m=re.fullmatch(r'https://www\.youtube\.com/watch\?v=([A-Za-z0-9_-]{11})',str(p.get('url','')))
  try:age=(today-dt.date.fromisoformat(str(p.get('date','')))).days
  except ValueError:continue
  if not m or not 0<=age<=21 or not p.get('title'):continue
  kind=p.get('kind') or 'Highlights'
  out.append({'id':'yt-'+m.group(1),'category':'combat','discipline':'MMA','title':p['title'],'url':p['url'],
   'thumbnail':'https://i.ytimg.com/vi/'+m.group(1)+'/hqdefault.jpg','publisher':'','date':p['date'],'verified':True,'kind':kind,
   'isFinish':kind!='Highlights','source':'Owner-supplied link','pinned':True})
 return out
def publisher_from_check(v):
 """A pinned clip shows the channel YouTube reports for it; without one it is dropped."""
 if not v.get('pinned'):return v
 if not v.get('channel'):return None
 return {**v,'publisher':'UFC' if v['channel'] in ('UFC','UFC - Ultimate Fighting Championship') else v['channel']}
def date_from_check(v,today):
 """An undated search Short takes its date from the AU check; without one, or older than 21 days, it is dropped."""
 if not v.get('needsDate'):return v
 out={k:val for k,val in v.items() if k!='needsDate'}
 try:published=dt.date.fromisoformat(str(v.get('publishedAt',''))[:10])
 except ValueError:return None
 if not 0<=(today-published).days<=21:return None
 out['date']=published.isoformat();return out
def stray_search_result(v):
 """A channel-search clip with no finish keyword and no #ufc card hashtag (the 6 Dec 2026 boxing previews and vlogs)."""
 return v.get('source')=='Public publisher channel videos page' and not qualifies(str(v.get('title','')),v.get('discipline') or 'MMA') and not re.search(r'#ufc',str(v.get('title','')),re.I)
def merge_video(film,results,fetched):
 existing={v['url']:dict(v,sport=video_sport(v)) for v in film.get('videos',[]) if video_sport(v) and v.get('url') and v.get('thumbnail') and ((v.get('auAvailable') is True and v.get('auVerification') in ('youtube-country-metadata','youtube-api-region-restriction')) or curated_official_video(v))
  and not stray_search_result(v)}
 added=0
 for v in fetched:
  if v.get('auAvailable') is not True or not v.get('thumbnail') or not video_sport(v) or stray_search_result(v):continue
  v['sport']=video_sport(v)
  if v['url'] not in existing:
   added+=1
  existing[v['url']]=v
 matched=0
 for row in results.get('results',[]):
  if (row.get('highlights') or {}).get('auAvailable') is True:continue
  matches=[v for v in fetched if v.get('auAvailable') is True and exact_bout_video(v,row)]
  if not matches:continue
  # A verified video of both athletes from the same event is a safe link.
  best=sorted(matches,key=lambda v:(v['isFinish'],v['date']),reverse=True)[0]
  row['highlights']={'url':best['url'],'publisher':best['publisher'],'videoId':best['id'],'thumbnail':best['thumbnail'],'auAvailable':True,'auVerifiedAt':best['auVerifiedAt']}
  matched+=1
 # Only Australian-listed videos with actual publisher thumbnails are shown.
 film['videos']=sorted(existing.values(),key=lambda v:(v.get('date',''),str(v.get('id',''))),reverse=True)[:150]
 return added,matched
# Channel IDs and handles below were each read from the channel's own YouTube page (25 Nov 2026). Outlets that could not be confirmed
# (MMA Fighting, Boxing Scene, TNT Sports Boxing) are left out rather than guessed.
SEARCH_CHANNELS={'UFC':[('UFC','UCvgfXK4nTYKudb0rFR6noLA','combat','MMA'),('ESPN MMA','UCO4AcsPKEkIqDmbeiZLfd1A','combat','MMA'),
  ('MMA Junkie','UCJwzYDWMjcrm49k7gmyE1tg','combat','MMA'),('Sherdog','UCW3KTagNuyADCijmSwuaNJA','combat','MMA')],
 'PFL':[('PFL','UCPrONRG9hO1f-OrxW-WH-xg','combat','MMA')],
 'Cage Warriors':[('Cage Warriors','c/CageWarriorsTV','combat','MMA')],
 'Boxing':[('DAZN Boxing','UCurvRE5fGcdUgCYWgh-BDsg','boxing','Boxing'),('Top Rank Boxing','UCbzRzJNHx7ZLlJML9BjZQVQ','boxing','Boxing'),
  ('Sky Sports Boxing','@skysportsboxing','boxing','Boxing'),('Matchroom Boxing','UC7LReVje9aPB4B6XAsXX8WQ','boxing','Boxing')]}
MAX_SEARCHES=48
def ufc_finish_rows(metrics):
 """UFC finishes from the post-fight metrics (a winner's recentBouts), as result rows. A UFC card can reach these
 before data/results.json has it (UFC Saudi Arabia, 5 Dec 2026), and Fight film puts UFC first (owner, 6 Dec 2026)."""
 rows=[]
 for f in ((metrics or {}).get('fighters') or {}).values():
  for b in (f.get('recentBouts') or []) if isinstance(f,dict) else []:
   method={'ko_tko':'KO/TKO','submission':'Submission'}.get(b.get('finishMethod'))
   if b.get('outcome')!='W' or not method or not re.match(r'ufc',str(b.get('event','')),re.I):continue
   rows.append({'sport':'MMA','date':b.get('date',''),'event':b['event'],'winner':0,'method':method,
    'fighters':[{'name':f.get('name','')},{'name':b.get('opponent','')}]})
 return rows
def finish_searches(results,today,days=14,extra=()):
 """Channel searches for recent stoppages and submissions: one per winner and publisher channel, capped.
 UFC first (owner, 6 Dec 2026: Fight film focuses on UFC), then newest fights first.
 The channel's own upload list holds only its newest uploads, and a card has a dozen finishes."""
 out=[];seen=set()
 rows=[r for r in list((results or {}).get('results',[]))+list(extra) if isinstance(r,dict) and r.get('sport') in ('MMA','Boxing') and isinstance(r.get('winner'),int)
  and re.search(r'\b(ko|tko|submission)\b',str(r.get('method','')),re.I) and len(r.get('fighters') or [])==2]
 rows=sorted(rows,key=lambda r:r.get('date',''),reverse=True)
 for r in sorted(rows,key=lambda r:not re.match(r'ufc',str(r.get('event','')),re.I)):
  try:age=(today-dt.date.fromisoformat(r['date'])).days
  except (KeyError,ValueError):continue
  if age<0 or age>days:continue
  event=str(r.get('event',''))
  group='Boxing' if r['sport']=='Boxing' else 'UFC' if re.match(r'ufc',event,re.I) else 'PFL' if re.match(r'pfl',event,re.I) else 'Cage Warriors' if re.search(r'cage warriors',event,re.I) else None
  name=str(r['fighters'][r['winner']].get('name',''))
  if not group or not name:continue
  for channel in SEARCH_CHANNELS[group]:
   key=(channel[0],normal(name))
   if key in seen:continue
   seen.add(key);out.append((channel,name+(' submission' if re.search(r'submission',str(r.get('method','')),re.I) and not re.search(r'\b(ko|tko)\b',str(r.get('method','')),re.I) else ' knockout')))
   if len(out)>=MAX_SEARCHES:return out
 return out
def fetch_search(channel_id,query):
 """A publisher's own channel search page (its uploads only), read like its videos page."""
 base='https://www.youtube.com/'+(channel_id if channel_id.startswith(('@','c/')) else 'channel/'+channel_id)
 url=base+'/search?query='+urllib.parse.quote(query)
 request=urllib.request.Request(url,headers={'User-Agent':'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Safari/537.36','Accept-Language':'en-AU,en;q=0.9'})
 with urllib.request.urlopen(request,timeout=15) as res:return res.read(4500000).decode('utf-8','replace')

def refresh(film,results,fetch=fetch_feed,today=None,verify=verify_au,check_shorts=True,search=fetch_search,searches=True,extra=(),pinned=None):
 today=today or dt.datetime.now(dt.timezone.utc).date()
 now=dt.datetime.now(dt.timezone.utc)
 candidates=[];fail=[]
 known={v.get('id'):v for v in film.get('videos',[])}
 for publisher,channel,category,discipline in CHANNELS:
  try:
   feed=fetch(channel)
   matches=(parse_feed(feed,publisher,category,discipline,today) if feed.lstrip().startswith('<?xml') or feed.lstrip().startswith('<feed') else parse_channel_videos(feed,publisher,category,discipline,today))
   candidates.extend(matches[:PER_CHANNEL.get(publisher,6)])
  except Exception as exc:
   fail.append(publisher)
   print('Video source delayed:',publisher,type(exc).__name__,getattr(exc,'code',''),str(exc)[:90],file=sys.stderr)
 # Finish clips for recent stoppages: search the publisher's own channel for each winner (channel upload lists only hold the newest uploads).
 searched=0
 for (publisher,channel,category,discipline),query in (finish_searches(results,today,extra=extra) if searches else []):
  try:
   html=search(channel,query)
   winner,_,word=query.rpartition(' ')
   kind='Submission' if word=='submission' else 'KO / TKO'
   found=parse_channel_videos(html,publisher,category,discipline,today,winner=winner,result_kind=kind)[:3]
   candidates.extend(found);searched+=1
   shapes=' '.join(k+'='+str(html.count('"'+k+'"')) for k in ('videoRenderer','lockupViewModel','shortsLockupViewModel','reelItemRenderer'))
   print('Finish search:',publisher,'|',query,'|',len(html),'bytes',shapes,'|',' / '.join(v['title'][:60] for v in found) or 'none',file=sys.stderr)
  except Exception as exc:
   print('Finish search delayed:',publisher,type(exc).__name__,str(exc)[:80],file=sys.stderr)
 # Clips already in the feed stay playable only while their Australian check is under 48 h old, and they drop out of a channel's newest uploads within hours,
 # so re-check every YouTube clip from the last 21 days (each at most every 6 h).
 candidates.extend(pinned_videos(pinned,today))
 for v in known.values():
  try:recent=0<=(today-dt.date.fromisoformat(v.get('date',''))).days<=21
  except ValueError:recent=False
  if recent and str(v.get('url','')).startswith('https://www.youtube.com/watch?v='):candidates.append(v)
 # A public upload is not proof of AU playback: check each candidate's
 # YouTube player country list before it can enter the website data.
 unique={v['id']:v for v in candidates}
 verified=[];to_check=[]
 for vid,v in unique.items():
  existing=known.get(vid)
  if existing and last_verified_recent(existing,now):
   verified.append(existing)
  else:
   to_check.append(v)
 if to_check:
  with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
   for v in pool.map(verify,to_check):
    if v:verified.append(v)
 verified=[out for v in verified if (dated:=date_from_check(v,today)) and (out:=publisher_from_check(dated))]
 added,matched=merge_video(film,results,verified)
 if check_shorts:mark_shorts(film.get('videos',[]))
 if added or matched or any(known.get(v['id'])!=v for v in verified):
  film['updatedAt']=dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds').replace('+00:00','Z')
 film['regionPolicy']='Videos need documented YouTube API AU region permission (or verified public player country metadata) plus an original video thumbnail; unconfirmed videos are withheld.'
 print('Fight Film: '+str(len(CHANNELS)-len(fail))+'/'+str(len(CHANNELS))+' channel feeds, '
       +str(len(verified))+' AU-approved with thumbnails, '+str(added)+' new videos, '
       +str(matched)+' newly matched bouts, '+str(searched)+' finish searches')
 return added,matched


# ---- Hand-checked UFC finish clips for fighter profiles (owner, 25 Nov 2026) ----
# data/ufc-finish-clips.json lists official UFC uploads of specific finishes, each checked by hand (oEmbed author "UFC",
# title naming the bout). This job only re-checks Australian playback, with the same rules as the film feed: one
# YouTube Data API call per 50 clips when the key is set, else the public player page for a few clips per run. A clip
# that fails keeps its old stamp and drops off the site when it is 48 hours old (the profile's gate).
CLIP_RECHECK_SECONDS=20*3600
def _clip_due(clip,now):
 stamp=clip.get('auVerifiedAt','')
 try:age=(now-dt.datetime.fromisoformat(stamp.replace('Z','+00:00'))).total_seconds()
 except (TypeError,ValueError,AttributeError):return True
 return not(0<=age<CLIP_RECHECK_SECONDS)
def fetch_data_api_batch(ids):
 key=os.getenv('YOUTUBE_API_KEY','').strip()
 if not key or not ids:return None
 from urllib.parse import urlencode
 url='https://www.googleapis.com/youtube/v3/videos?'+urlencode({'part':'contentDetails,snippet,status','id':','.join(ids),'key':key})
 req=urllib.request.Request(url,headers={'Accept':'application/json'})
 with urllib.request.urlopen(req,timeout=15) as res:
  payload=json.loads(res.read().decode('utf-8'))
 return {i:parse_youtube_data_api(payload,i) for i in ids}
def refresh_finish_clips(data,now=None,batch=fetch_data_api_batch,verify=verify_au,page_limit=12):
 """Re-check AU playback of due clips. Returns how many were confirmed."""
 now=now or dt.datetime.now(dt.timezone.utc)
 stamp=now.isoformat(timespec='seconds').replace('+00:00','Z')
 due=[c for c in data.get('clips',[]) if re.fullmatch(r'[A-Za-z0-9_-]{11}',str(c.get('videoId',''))) and _clip_due(c,now)]
 ok=0
 def apply(c,meta):
  nonlocal ok
  if not meta or not re.match(r'^https://(?:i\.ytimg\.com|img\.youtube\.com)/',meta.get('thumbnail','')):return
  c.update({'thumbnail':meta['thumbnail'],'auAvailable':True,'auVerification':meta['auVerification'],'auVerifiedAt':stamp});ok+=1
 answers=None
 try:
  answers={}
  for i in range(0,len(due),50):
   got=batch([c['videoId'] for c in due[i:i+50]])
   if got is None:answers=None;break
   answers.update(got)
 except Exception as exc:
  print('Finish clips: API check failed',type(exc).__name__,str(exc)[:80],file=sys.stderr);answers=None
 if answers is not None:
  for c in due:apply(c,answers.get(c['videoId']))
 else:
  for c in due[:page_limit]:
   v=verify({'id':'yt-'+c['videoId'],'url':'https://www.youtube.com/watch?v='+c['videoId']})
   apply(c,v)
 print('Finish clips: '+str(len(due))+' due, '+str(ok)+' confirmed for Australia')
 return ok

SEARCH_EVERY=dt.timedelta(minutes=25)
def searches_due(now,last=None):
 """The job is scheduled every 10 minutes (owner, 6 Dec 2026). Channel feeds and AU checks run every time; the up-to-48 channel
 searches run when the last search run (film['searchedAt']) is 25+ minutes old, so YouTube's search pages are read about
 twice an hour. A clock-minute window did not work: GitHub ran the schedule about hourly at :25, so searches never ran."""
 try:last=dt.datetime.fromisoformat(str(last).replace('Z','+00:00')) if last else None
 except ValueError:last=None
 return last is None or now-last>=SEARCH_EVERY

if __name__=='__main__':
 film=json.loads(FILM.read_text())
 results=json.loads(RESULTS.read_text())
 before=json.dumps((film,results),sort_keys=True,ensure_ascii=False)
 try:extra=ufc_finish_rows(json.loads(METRICS.read_text()))
 except (OSError,ValueError):extra=[]
 now=dt.datetime.now(dt.timezone.utc)
 due=searches_due(now,film.get('searchedAt'))
 try:pinned=json.loads(PINNED.read_text())
 except (OSError,ValueError):pinned=None
 refresh(film,results,searches=due,extra=extra,pinned=pinned)
 if due:film['searchedAt']=now.isoformat(timespec='seconds').replace('+00:00','Z')
 if json.dumps((film,results),sort_keys=True,ensure_ascii=False)!=before:
  FILM.write_text(json.dumps(film,ensure_ascii=False,indent=2)+'\n')
  RESULTS.write_text(json.dumps(results,ensure_ascii=False,indent=2)+'\n')
 if CLIPS.exists():
  clips=json.loads(CLIPS.read_text())
  before=json.dumps(clips,sort_keys=True,ensure_ascii=False)
  refresh_finish_clips(clips)
  if json.dumps(clips,sort_keys=True,ensure_ascii=False)!=before:
   CLIPS.write_text(json.dumps(clips,ensure_ascii=False,indent=1)+'\n')
