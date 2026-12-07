import datetime as dt
import importlib.util
import json
import pathlib
import unittest

p=pathlib.Path(__file__).parents[1]/'scripts/refresh-fight-film.py'
spec=importlib.util.spec_from_file_location('fight_film',p)
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

class FilmTests(unittest.TestCase):
 def test_shorts_are_marked_from_youtubes_own_answer(self):
  import io,urllib.error
  class Opener:
   def __init__(self,answer):self.answer=answer
   def open(self,req,timeout=10):
    if self.answer==200:
     class R:
      status=200
      def __enter__(s):return s
      def __exit__(s,*a):return False
     return R()
    raise urllib.error.HTTPError(req.full_url,self.answer,'x',{'Location':self.loc},io.BytesIO())
  o=Opener(200);self.assertIs(m.is_youtube_short('mUKBT9jY--w',o),True)
  o=Opener(303);o.loc='https://www.youtube.com/watch?v=08tvCDKpPRo';self.assertIs(m.is_youtube_short('08tvCDKpPRo',o),False)
  o=Opener(303);o.loc='https://consent.youtube.com/';self.assertIsNone(m.is_youtube_short('08tvCDKpPRo',o))
  o=Opener(429);o.loc='';self.assertIsNone(m.is_youtube_short('08tvCDKpPRo',o))
  self.assertIsNone(m.is_youtube_short('bad id'))
 def test_mark_shorts_only_sets_known_answers_and_respects_the_limit(self):
  vids=[{'id':'yt-AAAAAAAAAAA'},{'id':'yt-BBBBBBBBBBB'},{'id':'yt-CCCCCCCCCCC','isShort':False},{'id':'ufc-1'},{'id':'yt-DDDDDDDDDDD'}]
  answers={'AAAAAAAAAAA':True,'BBBBBBBBBBB':None,'DDDDDDDDDDD':False}
  n=m.mark_shorts(vids,check=lambda i:answers[i],limit=2)
  self.assertEqual(n,2)
  self.assertIs(vids[0]['isShort'],True);self.assertNotIn('isShort',vids[1]);self.assertNotIn('isShort',vids[4])
 def test_curated_upload_filter(self):
  self.assertTrue(m.qualifies('HUGE KO! Smith vs Brown | UFC 2026 Highlights','MMA'))
  self.assertTrue(m.qualifies('Every Submission From IBJJF No-Gi Pans','BJJ / Grappling'))
  self.assertTrue(m.qualifies('RAF wrestling pin highlights','Wrestling / RAF'))
  self.assertFalse(m.qualifies('Smith vs Brown Press Conference','MMA'))
  self.assertFalse(m.qualifies('How To Finish An Armbar | Tutorial','BJJ / Grappling'))
  self.assertFalse(m.qualifies('Preview: Smith vs Brown KO Predictions','MMA'))
 def test_parse_youtube_atom(self):
  xml='''<feed xmlns="http://www.w3.org/2005/Atom" xmlns:yt="http://www.youtube.com/xml/schemas/2015">
  <entry><yt:videoId>AbCdEf12345</yt:videoId><title>KO | Smith vs Brown UFC Highlights</title><published>2026-11-07T11:00:00Z</published></entry>
  <entry><yt:videoId>AbCdEf12346</yt:videoId><title>Press conference | Smith vs Brown</title><published>2026-11-07T09:00:00Z</published></entry></feed>'''
  result=m.parse_feed(xml,'UFC','combat','MMA',dt.date(2026,11,8))
  self.assertEqual(len(result),1)
  self.assertEqual(result[0]['url'],'https://www.youtube.com/watch?v=AbCdEf12345')
 def test_au_player_requires_explicit_country_and_real_thumbnail(self):
  video_id='AbCdEf12345'
  def player(countries,status='OK',thumbnail=True):
   obj={'playabilityStatus':{'status':status},
    'videoDetails':{'videoId':video_id,'thumbnail':{'thumbnails':([
      {'url':'https://i.ytimg.com/vi/'+video_id+'/mqdefault.jpg','width':320,'height':180}
     ] if thumbnail else [])}},
    'microformat':{'playerMicroformatRenderer':{'availableCountries':countries}}}
   return 'var ytInitialPlayerResponse = '+json.dumps(obj)+';'
  valid=m.parse_australian_player(player(['AU','NZ','US']),video_id)
  self.assertTrue(valid['auAvailable'])
  self.assertEqual(valid['auVerification'],'youtube-country-metadata')
  self.assertIn(video_id,valid['thumbnail'])
  self.assertIsNone(m.parse_australian_player(player(['US','NZ']),video_id))
  self.assertIsNone(m.parse_australian_player(player(['AU'],status='LOGIN_REQUIRED'),video_id))
  self.assertIsNone(m.parse_australian_player(player(['AU'],thumbnail=False),video_id))
  self.assertIsNone(m.parse_australian_player('ytInitialPlayerResponse = {};',video_id))
  self.assertIsNone(m.parse_australian_player('Not a YouTube video',video_id))
 def test_official_region_restrictions(self):
  vid='AbCdEf12345'
  payload={'items':[{'id':vid,'status':{'privacyStatus':'public'},
    'snippet':{'thumbnails':{'medium':{'url':'https://i.ytimg.com/vi/'+vid+'/mqdefault.jpg'}}},
    'contentDetails':{'regionRestriction':{'allowed':['AU','NZ']}}}]}
  accepted=m.parse_youtube_data_api(payload,vid)
  self.assertTrue(accepted['auAvailable'])
  self.assertEqual(accepted['auVerification'],'youtube-api-region-restriction')
  self.assertIn(vid,accepted['thumbnail'])
  payload['items'][0]['contentDetails']['regionRestriction']={'allowed':['US']}
  self.assertIsNone(m.parse_youtube_data_api(payload,vid))
  payload['items'][0]['contentDetails']['regionRestriction']={'blocked':['AU']}
  self.assertIsNone(m.parse_youtube_data_api(payload,vid))
  payload['items'][0]['contentDetails']['regionRestriction']={}
  self.assertTrue(m.parse_youtube_data_api(payload,vid)['auAvailable'])
  payload['items'][0]['status']['privacyStatus']='private'
  self.assertIsNone(m.parse_youtube_data_api(payload,vid))
 def test_region_filter_never_promotes_unchecked_clip(self):
  film={'videos':[{'url':'https://example.com/clip','category':'boxing','verified':True,'thumbnail':''}]}
  results={'results':[{'sport':'MMA','status':'completed','date':'2026-11-07',
     'fighters':[{'name':'Davey Grant'},{'name':'Elijah Smith'}]}]}
  unverified={'id':'yt-AbCdEf12345','category':'combat','title':'Grant vs Smith UFC KO Highlights',
     'date':'2026-11-08','url':'https://www.youtube.com/watch?v=AbCdEf12345',
     'publisher':'UFC','thumbnail':'https://i.ytimg.com/vi/AbCdEf12345/mqdefault.jpg','isFinish':True}
  self.assertEqual(m.merge_video(film,results,[unverified]),(0,0))
  self.assertEqual(film['videos'],[])
  self.assertNotIn('highlights',results['results'][0])
 def test_preserves_official_public_clip_without_fake_au_approval(self):
  today=dt.datetime.now(dt.timezone.utc).date().isoformat()
  clip={'id':'ufc-vegas-test','sourceType':'publisher-video-page','verified':True,
        'category':'combat','isFinish':True,'eventId':'ufc-example',
        'date':today,'url':'https://www.ufc.com/video/161728',
        'thumbnail':'https://a.espncdn.com/i/headshots/mma/players/full/5120304.png'}
  self.assertTrue(m.curated_official_video(clip))
  film={'videos':[clip]}
  results={'results':[]}
  self.assertEqual(m.merge_video(film,results,[]),(0,0))
  self.assertEqual(len(film['videos']),1)
  self.assertNotIn('auAvailable',film['videos'][0])
  self.assertFalse(m.curated_official_video({**clip,'url':'https://fake.example.com/video/161728'}))
  self.assertFalse(m.curated_official_video({**clip,'verified':False}))
 def test_only_exact_bout_matches(self):
  bout={'sport':'MMA','status':'completed','date':'2026-11-07','fighters':[{'name':'Elijah Smith'},{'name':'Davey Grant'}]}
  v={'category':'combat','date':'2026-11-08','title':'Elijah Smith vs Davey Grant | UFC KO Highlights'}
  self.assertTrue(m.exact_bout_video(v,bout))
  self.assertFalse(m.exact_bout_video({**v,'title':'Elijah Smith vs Someone Else'},bout))
  self.assertFalse(m.exact_bout_video({**v,'date':'2026-10-03'},bout))
  self.assertFalse(m.exact_bout_video(v,{**bout,'status':'pending'}))
 def test_results_link_only_when_both_names_match(self):
  entry={'id':'yt-AbCdEf12345','category':'combat','discipline':'MMA','title':'Grant vs Smith | UFC KO Highlights',
   'date':'2026-11-08','url':'https://www.youtube.com/watch?v=AbCdEf12345','publisher':'UFC',
   'isFinish':True,'source':'Verified publisher YouTube upload feed',
   'auAvailable':True,'auVerification':'youtube-country-metadata',
   'auVerifiedAt':'2026-11-08T02:00:00Z',
   'thumbnail':'https://i.ytimg.com/vi/AbCdEf12345/mqdefault.jpg'}
  film={'videos':[]}
  results={'results':[{'sport':'MMA','status':'completed','date':'2026-11-07',
   'fighters':[{'name':'Davey Grant'},{'name':'Elijah Smith'}]}]}
  self.assertEqual(m.merge_video(film,results,[entry]),(1,1))
  self.assertEqual(m.merge_video(film,results,[entry]),(0,0))
  self.assertEqual(results['results'][0]['highlights']['publisher'],'UFC')

class FinishClipTests(unittest.TestCase):
 NOW=dt.datetime(2026,11,25,12,tzinfo=dt.timezone.utc)
 def data(self,**extra):
  return {'schema':1,'clips':[dict({'videoId':'abcdefghijk','fighter':'A','opponent':'B','date':'2025-01-01'},**extra)]}
 def test_confirmed_clip_gets_au_stamp_and_thumbnail(self):
  d=self.data()
  n=m.refresh_finish_clips(d,now=self.NOW,batch=lambda ids:{i:{'thumbnail':'https://i.ytimg.com/vi/'+i+'/hqdefault.jpg','auAvailable':True,'auVerification':'youtube-api-region-restriction'} for i in ids})
  c=d['clips'][0]
  self.assertEqual(n,1);self.assertTrue(c['auAvailable']);self.assertEqual(c['auVerifiedAt'],'2026-11-25T12:00:00Z')
 def test_refused_clip_keeps_old_stamp_so_it_expires(self):
  d=self.data(auAvailable=True,auVerification='youtube-api-region-restriction',auVerifiedAt='2026-11-23T00:00:00Z',thumbnail='https://i.ytimg.com/vi/x/a.jpg')
  n=m.refresh_finish_clips(d,now=self.NOW,batch=lambda ids:{i:None for i in ids})
  self.assertEqual(n,0);self.assertEqual(d['clips'][0]['auVerifiedAt'],'2026-11-23T00:00:00Z')
 def test_recent_clip_is_not_rechecked(self):
  d=self.data(auVerifiedAt='2026-11-25T02:00:00Z')
  calls=[]
  m.refresh_finish_clips(d,now=self.NOW,batch=lambda ids:calls.append(ids) or {})
  self.assertEqual(calls,[])
 def test_without_api_key_falls_back_to_player_page_with_limit(self):
  d={'clips':[{'videoId':'abcdefghij'+str(i)} for i in range(5)]}
  seen=[]
  m.refresh_finish_clips(d,now=self.NOW,batch=lambda ids:None,verify=lambda v:seen.append(v['id']) or None,page_limit=2)
  self.assertEqual(seen,['yt-abcdefghij0','yt-abcdefghij1'])
 def test_bad_thumbnail_is_not_accepted(self):
  d=self.data()
  n=m.refresh_finish_clips(d,now=self.NOW,batch=lambda ids:{i:{'thumbnail':'https://evil.example/x.jpg','auAvailable':True,'auVerification':'youtube-api-region-restriction'} for i in ids})
  self.assertEqual(n,0);self.assertNotIn('auAvailable',d['clips'][0])


class VideoDisciplineScopeTests(unittest.TestCase):
 def test_official_mma_and_grappling_are_separated(self):
  self.assertEqual(m.video_sport({'publisher':'UFC','title':'UFC BJJ 14 submission highlights','category':'combat','discipline':'MMA'}),'grappling')
  self.assertEqual(m.video_sport({'publisher':'UFC','title':'UFC 334 KO highlights','category':'combat','discipline':'MMA'}),'mma')
  self.assertEqual(m.video_sport({'publisher':'PFL','title':'PFL knockout highlights','category':'combat','discipline':'MMA'}),'mma')
  self.assertEqual(m.video_sport({'publisher':'ONE Championship','title':'ONE MMA world title fight highlights','category':'combat','discipline':'MMA / Grappling'}),'mma')
  self.assertEqual(m.video_sport({'publisher':'ONE Championship','title':'ONE BJJ submission grappling highlights','category':'combat','discipline':'MMA / Grappling'}),'grappling')
 def test_striking_only_one_uploads_are_excluded(self):
  self.assertIsNone(m.video_sport({'publisher':'ONE Championship','title':'ONE Muay Thai knockouts highlights','category':'combat','discipline':'MMA / Grappling'}))
  self.assertIsNone(m.video_sport({'publisher':'ONE Championship','title':'ONE Fight Night 49 Highlights','category':'combat','discipline':'MMA / Grappling'}))
 def test_rizin_kickboxing_not_mislabeled_mma(self):
  self.assertIsNone(m.video_sport({'publisher':'RIZIN Fighting Federation','title':'RIZIN kickboxing fight highlights','category':'combat','discipline':'MMA'}))
 def test_wrestling_rights_holder_and_bjj(self):
  self.assertEqual(m.video_sport({'publisher':'United World Wrestling','title':'Greco-Roman wrestling finals highlights','category':'combat','discipline':'Wrestling / RAF'}),'grappling')
  self.assertEqual(m.video_sport({'publisher':'FloGrappling','title':'ADCC finals submission highlights','category':'combat','discipline':'BJJ / Grappling'}),'grappling')

 def test_knocks_out_titles_count_as_finishes(self):
  self.assertTrue(m.qualifies('Navajo Stirling knocks out Jiri Prochazka','MMA'))
  self.assertEqual(m.video_kind('Stirling knocked out Prochazka in round 2'),'KO / TKO')
 def test_finish_searches_cover_recent_stoppages_only(self):
  today=dt.date(2026,11,25)
  row=lambda d,ev,sp,winner,method:{'sport':sp,'date':d,'event':ev,'winner':0,'method':method,'fighters':[{'name':winner},{'name':'Loser'}]}
  res={'results':[row('2026-11-21','UFC Fight Night: A vs B','MMA','Navajo Stirling','KO/TKO (punch)'),
   row('2026-11-21','UFC Fight Night: A vs B','MMA','Decision Guy','Decision (unanimous)'),
   row('2026-11-18','Matchroom','Boxing','Ky Hodgson','TKO'),
   row('2026-10-01','UFC 999','MMA','Old Winner','KO'),
   row('2026-11-14','Unknown Promotion','MMA','Nobody','KO')]}
  out=m.finish_searches(res,today)
  self.assertEqual([(c[0],q) for c,q in out],[('UFC','Navajo Stirling knockout'),('ESPN MMA','Navajo Stirling knockout'),('MMA Junkie','Navajo Stirling knockout'),('Sherdog','Navajo Stirling knockout'),
   ('DAZN Boxing','Ky Hodgson knockout'),('Top Rank Boxing','Ky Hodgson knockout'),('Sky Sports Boxing','Ky Hodgson knockout'),('Matchroom Boxing','Ky Hodgson knockout')])
  self.assertLessEqual(len(m.finish_searches({'results':[row('2026-11-21','UFC X','MMA','W%d'%i,'KO') for i in range(60)]},today)),m.MAX_SEARCHES)
 def test_refresh_searches_and_rechecks_recent_clips(self):
  today=dt.date(2026,11,25)
  seen={'search':[],'verified':[]}
  def search(ch,q):
   seen['search'].append((ch,q));return ''
  def verify(v):
   seen['verified'].append(v['id']);return dict(v,auAvailable=True,auVerification='youtube-api-region-restriction',auVerifiedAt='2026-11-25T00:00:00Z')
  old={'id':'yt-DSGCMCD7cEM','category':'combat','discipline':'MMA','title':'BEAUTIFUL KNEE KNOCKOUT #ufcqatar','url':'https://www.youtube.com/watch?v=DSGCMCD7cEM','thumbnail':'https://i.ytimg.com/vi/DSGCMCD7cEM/hq.jpg','publisher':'UFC','date':'2026-11-21','verified':True,'kind':'KO / TKO','isFinish':True,'sport':'mma','auAvailable':True,'auVerification':'youtube-api-region-restriction','auVerifiedAt':'2026-11-21T15:47:41Z'}
  stale={'id':'yt-OLDOLDOLD00','url':'https://www.youtube.com/watch?v=OLDOLDOLD00','date':'2026-09-01','title':'old','thumbnail':'x'}
  film={'videos':[old,stale]}
  res={'results':[{'sport':'MMA','date':'2026-11-21','event':'UFC Fight Night: A vs B','winner':0,'method':'KO/TKO (knee)','fighters':[{'name':'John Mitchell'},{'name':'Loser'}]}]}
  def fetch(channel):raise ValueError('offline')
  m.refresh(film,res,fetch=fetch,today=today,verify=verify,check_shorts=False,search=search)
  self.assertIn('yt-DSGCMCD7cEM',seen['verified'],'a recent clip is re-verified even when it left the channel list')
  self.assertNotIn('yt-OLDOLDOLD00',seen['verified'],'clips older than 21 days are not')
  self.assertEqual([q for _,q in seen['search']],['John Mitchell knockout']*4)
  self.assertEqual([v for v in film['videos'] if v['id']=='yt-DSGCMCD7cEM'][0]['auVerifiedAt'],'2026-11-25T00:00:00Z')

 def test_ufc_finishes_from_postfight_metrics_lead_the_searches(self):
  # UFC Saudi Arabia (5 Dec 2026) was not in results.json, so Mairon Santos's head-kick KO was never searched for.
  today=dt.date(2026,12,6)
  metrics={'fighters':{'mairon-santos':{'name':'Mairon Santos','recentBouts':[{'date':'2026-12-05','event':'UFC Fight Night: Adesanya vs Kopylov','opponent':'Akbar Abdullaev','outcome':'W','finishMethod':'ko_tko'}]},
   'jafel-filho':{'name':'Jafel Filho','recentBouts':[{'date':'2026-12-05','event':'UFC Fight Night: Adesanya vs Kopylov','opponent':'Bruno Silva','outcome':'W','finishMethod':'submission'}]},
   'pavel':{'name':'Pavel Andrusca','recentBouts':[{'date':'2026-12-05','event':'UFC Fight Night: Adesanya vs Kopylov','opponent':'X','outcome':'W','finishMethod':'decision_split'}]}}}
  extra=m.ufc_finish_rows(metrics)
  self.assertEqual(sorted(r['fighters'][0]['name'] for r in extra),['Jafel Filho','Mairon Santos'])
  boxing={'results':[{'sport':'Boxing','date':'2026-12-05','event':'Benavidez vs Cieslak','winner':0,'method':'KO','fighters':[{'name':'B%d'%i},{'name':'L'}]} for i in range(20)]}
  out=m.finish_searches(boxing,today,extra=extra)
  self.assertEqual(out[0],(m.SEARCH_CHANNELS['UFC'][0],'Mairon Santos knockout') if out[0][1].startswith('Mairon') else (m.SEARCH_CHANNELS['UFC'][0],'Jafel Filho submission'))
  self.assertEqual({q for c,q in out[:8]},{'Mairon Santos knockout','Jafel Filho submission'},'UFC searches come before the boxing ones use up the cap')
 def test_finish_search_takes_a_short_that_names_the_winner(self):
  self.assertTrue(m.names_winner('SANTOS WITH THE HEAD KICK 🦵 #ufcsaudiarabia','Mairon Santos'))
  self.assertFalse(m.names_winner('Mairon Santos put him away','Mairon Santos'),'only #ufc card Shorts')
  self.assertFalse(m.names_winner('"THERE IS NO PRESSURE FOR ME" David Benavidez vs. Michał Cieślak | FINAL WORDS','David Benavidez'))
  self.assertTrue(m.names_winner('Mairon Santos puts him away #UFCSaudiArabia','Mairon Santos'))
  stray={'source':'Public publisher channel videos page','discipline':'Boxing','title':'David Benavidez puts these fighters in a tier list 👀'}
  self.assertTrue(m.stray_search_result(stray))
  self.assertFalse(m.stray_search_result(dict(stray,title='Will Crolla Stops Billy Stanbury Early To Win English Title | Matchroom Boxing')))
  self.assertFalse(m.stray_search_result(dict(stray,source='Verified publisher YouTube upload feed')))
  self.assertFalse(m.names_winner('Thiago Santos career highlights','Mairon Santos'))
  html='var ytInitialData = '+__import__('json').dumps({'contents':[{'videoRenderer':{'videoId':'AbCdEfGhIjK','title':{'runs':[{'text':'SANTOS WITH THE HEAD KICK 🦵 #ufcsaudiarabia'}]},'publishedTimeText':{'simpleText':'1 day ago'}}}]})+';'
  got=m.parse_channel_videos(html,'UFC','combat','MMA',dt.date(2026,12,6),winner='Mairon Santos',result_kind='KO / TKO')
  self.assertEqual([(v['id'],v['kind'],v['isFinish']) for v in got],[('yt-AbCdEfGhIjK','KO / TKO',True)])
  self.assertEqual(m.parse_channel_videos(html,'UFC','combat','MMA',dt.date(2026,12,6)),[],'without a finish search the keyword rule still applies')
 def test_finish_search_takes_undated_shorts_dated_by_the_au_check(self):
  import json as _j
  short={'shortsLockupViewModel':{'entityId':'shorts-shelf-item-ShOrTiD0001','accessibilityText':'SANTOS HEAD KICK #ufcsaudiarabia, 2M views - play Short',
   'onTap':{'innertubeCommand':{'reelWatchEndpoint':{'videoId':'ShOrTiD0001'}}},'overlayMetadata':{'primaryText':{'content':'SANTOS HEAD KICK 🦵 #ufcsaudiarabia'}}}}
  other={'shortsLockupViewModel':{'onTap':{'innertubeCommand':{'reelWatchEndpoint':{'videoId':'ShOrTiD0002'}}},'overlayMetadata':{'primaryText':{'content':'Fight week vibes #ufcsaudiarabia'}}}}
  html='var ytInitialData = '+_j.dumps({'contents':[short,other]})+';'
  today=dt.date(2026,12,7)
  got=m.parse_channel_videos(html,'UFC','combat','MMA',today,winner='Mairon Santos',result_kind='KO / TKO')
  self.assertEqual([(v['id'],v['needsDate'],v['isFinish']) for v in got],[('yt-ShOrTiD0001',True,True)])
  self.assertEqual(m.parse_channel_videos(html,'UFC','combat','MMA',today),[],'undated Shorts only through a finish search')
  self.assertEqual(m.date_from_check(dict(got[0],publishedAt='2026-12-05'),today)['date'],'2026-12-05')
  self.assertNotIn('needsDate',m.date_from_check(dict(got[0],publishedAt='2026-12-05'),today))
  self.assertIsNone(m.date_from_check(dict(got[0],publishedAt='2025-12-07'),today),'an old Santos Short is not this card')
  self.assertIsNone(m.date_from_check(got[0],today),'no date from the AU check, no entry')
 def test_owner_pinned_clip_goes_through_the_au_check(self):
  import json as _j
  pinned=_j.loads((m.ROOT/'data/fight-film-pinned.json').read_text())
  today=dt.date(2026,12,7)
  got=m.pinned_videos(pinned,today)
  self.assertEqual([v['id'] for v in got],['yt-2YSGIg1bh8U'])
  self.assertEqual(m.pinned_videos(pinned,dt.date(2026,12,30)),[],'a pin lasts 21 days after the fight')
  self.assertIsNone(m.publisher_from_check(got[0]),'no channel from the AU check, no entry')
  self.assertEqual(m.publisher_from_check(dict(got[0],channel='UFC'))['publisher'],'UFC')
  film={'videos':[]}
  def verify(v):return dict(v,auAvailable=True,auVerification='youtube-country-metadata',auVerifiedAt='2026-12-07T03:40:00Z',channel='UFC',thumbnail='https://i.ytimg.com/vi/2YSGIg1bh8U/hqdefault.jpg')
  def fetch(channel):raise ValueError('offline')
  m.refresh(film,{'results':[]},fetch=fetch,today=today,verify=verify,check_shorts=False,searches=False,pinned=pinned)
  v=[x for x in film['videos'] if x['id']=='yt-2YSGIg1bh8U'][0]
  self.assertEqual((v['publisher'],v['date'],v['isFinish'],v['sport']),('UFC','2026-12-05',True,'mma'))
  m.refresh(film,{'results':[]},fetch=fetch,today=today,verify=lambda v:None,check_shorts=False,searches=False,pinned=pinned)
  self.assertFalse([x for x in film['videos'] if x['id']=='yt-2YSGIg1bh8U' and x.get('auVerifiedAt')!='2026-12-07T03:40:00Z'])
 def test_channel_searches_only_when_due(self):
  # Searches run when the last search run is 25+ minutes old, whatever minute GitHub starts the job (it ran hourly at :25).
  utc=dt.timezone.utc
  self.assertTrue(m.searches_due(dt.datetime(2026,12,6,21,25,tzinfo=utc),None))
  self.assertTrue(m.searches_due(dt.datetime(2026,12,6,21,25,tzinfo=utc),'2026-12-06T20:24:52Z'))
  self.assertFalse(m.searches_due(dt.datetime(2026,12,6,21,25,tzinfo=utc),'2026-12-06T21:05:00Z'))
  self.assertTrue(m.searches_due(dt.datetime(2026,12,6,21,25,tzinfo=utc),'not a time'))
  seen=[]
  res={'results':[{'sport':'MMA','date':'2026-11-21','event':'UFC Fight Night: A vs B','winner':0,'method':'KO/TKO (knee)','fighters':[{'name':'John Mitchell'},{'name':'Loser'}]}]}
  def fetch(channel):raise ValueError('offline')
  m.refresh({'videos':[]},res,fetch=fetch,today=dt.date(2026,11,25),verify=lambda v:None,check_shorts=False,search=lambda c,q:seen.append(q) or '',searches=False)
  self.assertEqual(seen,[])

if __name__=='__main__': unittest.main()
