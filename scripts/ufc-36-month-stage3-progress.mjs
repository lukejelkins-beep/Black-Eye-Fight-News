#!/usr/bin/env node
/** Offline, read-only, cache-grounded Stage 3 career/round coverage audit. */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=file=>JSON.parse(fs.readFileSync(path.join(root,file),'utf8'));
const arr=x=>Array.isArray(x)?x:[];
const numId=x=>/^[1-9][0-9]{0,11}$/.test(String(x??''))?String(x):null;
const date=x=>/^\d{4}-\d{2}-\d{2}$/.test(String(x??''))?x:null;
const normal=x=>String(x??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const key=(day,a,b)=>day&&normal(a)&&normal(b)&&normal(a)!==normal(b)?
  day+':'+[normal(a),normal(b)].sort().join(':'):null;
const ratio=(n,d)=>d?Number((100*n/d).toFixed(1)):null;
const sorted=(set)=>[...set].sort();
const givenKnownCount=entry=>Array.isArray(entry?.bouts)?entry.bouts.length:0;
const isFeederTitle=title=>/(?:contender\s+series|road\s+to\s+ufc|\bdwcs\b)/i.test(String(title||''));
const isFinaleTitle=title=>/(?:the\s+ultimate\s+fighter|\btuf\s*\d+).*finale/i.test(String(title||''));
const isUfc=row=>String(row?.promotion||row?.org||'').toLowerCase()==='ufc'&&
  ['win','loss','draw','no_contest','w','l','d','nc'].includes(
    String(row?.result||row?.outcome||row?.status||'').toLowerCase());


const normalizedOutcome=value=>({
 win:'win',w:'win',loss:'loss',l:'loss',draw:'draw',d:'draw',
 nc:'no_contest',no_contest:'no_contest'
})[String(value||'').toLowerCase()]||null;

/** Only individually official-UFC-confirmed showcase bouts on an otherwise feeder-labelled card.
 * Data alone never certifies a career: native ID, both corners, result and rounds still must pass.
 */
export const isAttestedOfficialUfcShowcase=(entry,row)=>{
 const id=numId(row?.nativeBoutId??row?.boutId),when=date(row?.date);
 if(!id||!when)return false;
 return arr(entry?.officialShowcaseBouts).some(x=>
   x?.independentlyOfficial===true&&numId(x.nativeBoutId)===id&&
   date(x.date)&&Math.abs((Date.parse(x.date+'T00:00:00Z')-
    Date.parse(when+'T00:00:00Z'))/86400000)<=1&&
   normal(x.opponent)===normal(row.opponent)&&
   /^https:\/\/www\.ufc\.com\/news\//i.test(String(x.officialUfcSourceUrl||''))&&
   /^https:\/\/ufcstats\.com\/fight-details\/[a-f0-9]{16}$/i.test(String(x.fightUrl||''))&&
   (!row.fightUrl||row.fightUrl===x.fightUrl));
};

/** Independently attested official UFC career, using semantic bout identity.
 * The approved UFCalendar-first standard does not require original numeric
 * UFC bout/corner IDs, fight-detail URLs or non-missing per-round metrics.
 */

/** Owner-approved 2026-11-17: a proof may list a no-contest or draw that official
 * sources show but saved UFCalendar history lacks. Only when it is explicitly flagged,
 * is a no_contest/draw, cites ufc.com or UFCStats, and truly has no saved counterpart.
 * Wins and losses missing from saved history are never accepted here, with ONE exception:
 * owner-approved 2026-11-24 (reopening the 23 Nov ruling that a Road to UFC tournament
 * final counts as a UFC career bout): a Road to UFC tournament final flagged
 * roadToUfcFinal, won or lost, cited to a ufc.com page with the quoted result line.
 * It is result-only: no native ID, corners or rounds are claimed or invented. */
const isRoadToUfcFinalGap=bout=>
  bout?.roadToUfcFinal===true&&['win','loss'].includes(normalizedOutcome(bout?.result))&&
  /^https:\/\/www\.ufc\.com\//i.test(String(bout?.officialUfcSourceUrl||''))&&
  typeof bout?.officialUfcSourceQuote==='string'&&bout.officialUfcSourceQuote.length>10&&!bout?.nativeBoutId;
const isApprovedSavedGap=(bout,saved)=>
  bout?.savedHistoryGap===true&&
  (['no_contest','draw'].includes(normalizedOutcome(bout?.result))||isRoadToUfcFinalGap(bout))&&
  /^https:\/\/(www\.ufc\.com|ufcstats\.com)\//i.test(String(bout?.officialUfcSourceUrl||bout?.fightUrl||''))&&
  date(bout?.date)&&tokens(bout?.opponent)&&
  !arr(saved).some(row=>date(row?.date)&&nearSourceDay(date(bout.date),date(row.date))&&
    sameAthleteName(bout.opponent,row.opponent));

export function matchesRevisedOfficialCareer(profile,history,evidence,asOf,cutoff){
 const saved=arr(history),allOfficial=arr(evidence?.bouts);
 const gaps=allOfficial.filter(b=>isApprovedSavedGap(b,saved));
 if(allOfficial.some(b=>b?.savedHistoryGap===true&&!gaps.includes(b)))return false;
 const official=allOfficial.filter(b=>!gaps.includes(b));
 const url=String(evidence?.officialFighterUrl||evidence?.fighterUrl||'');
 if(evidence?.sourceCoverageAttested!==true||
    evidence?.verificationMethod!=='full_official_ufc_fight_listing_crosscheck'||
    !date(asOf)||!date(cutoff)||cutoff>asOf||
    !date(evidence?.verifiedAt)||evidence.verifiedAt<cutoff||
    !/^https:\/\/www\.ufc\.com\/athlete\/[a-z0-9-]+\/?$/i.test(url)||
    !sameAthleteName(profile?.name,evidence?.fighterName)||
    !saved.length||saved.length!==official.length)return false;
 const used=new Set(),seen=new Set();
 for(const item of official){
   const when=date(item?.date),who=tokens(item?.opponent),
     result=normalizedOutcome(item?.result),fingerprint=when+'|'+who;
   // The approved roster is frozen at cutoff (not the later verification
   // date): post-cutoff contests cannot silently expand the cohort proof.
   if(!when||when>cutoff||!who||!result||seen.has(fingerprint)||
      (item.officialUfcSourceUrl&&
       !/^https:\/\/www\.ufc\.com\//i.test(String(item.officialUfcSourceUrl))))return false;
   seen.add(fingerprint);
   const index=saved.findIndex((row,i)=>!used.has(i)&&
     date(row?.date)&&nearSourceDay(when,date(row.date))&&
     normalizedOutcome(row.result)===result&&
     (sameAthleteName(item.opponent,row.opponent)||
      arr(item.sourceVerifiedNativeOpponentAliases).some(alias=>
       sameAthleteName(alias,row.opponent)))&&
     (!item.event||!row.event||tokens(item.event)===tokens(row.event)));
   if(index<0)return false;
   const matched=saved[index];
   // An attested official chronology cannot silently certify feeder,
   // cancelled or non-UFC provider rows as UFC contests.
   const feeder=isFeederTitle(matched.event)||isFeederTitle(item.event);
   const explicitlyOfficialShowcase=item.independentlyOfficial===true&&
     /^https:\/\/www\.ufc\.com\//i.test(String(item.officialUfcSourceUrl||''));
   if(!isUfc(matched)||(feeder&&!explicitlyOfficialShowcase)||
      /cancelled|canceled|scheduled|upcoming/i.test(String(matched.status||'')))return false;
   used.add(index);
 }
 return used.size===saved.length;
}

/** Full-career proof must be independently grounded, not inferred from index coverage. */
export function evaluateCareerEvidence(profile,history,rosterLatest,asOf,independentEntry,indexedBouts=null,independentAsOf=asOf){
 const timeline=profile?.ufcTimeline||{};
 const rows=arr(history);
 const latest=date(rosterLatest),snapshot=date(asOf);
 // Source proof belongs to the approved cohort; provider freshness remains rolling.
 const evidenceCutoff=date(independentAsOf);
 // Roster activity dates use the event-local calendar day. UFCalendar's
 // historical timestamps can roll into the next UTC day (or vice versa).
 // A one-day difference for the MOST RECENT saved fight is not evidence
 // of a missing fight. Larger gaps remain unresolved, never auto-closed.
 const newestSaved=[...rows].map(r=>date(r.date)).filter(Boolean).sort().at(-1)||null;
 const dayDelta=(a,b)=>date(a)&&date(b)?
   (Date.parse(a+'T00:00:00Z')-Date.parse(b+'T00:00:00Z'))/86400000:null;
 const difference=dayDelta(latest,newestSaved);
 const utcDateShift=(difference===1||difference===-1);
 // The roster's last-fight date is a discovery snapshot, not an upper
 // bound on historical evidence. When subsequent *verified* UFC bouts are
 // saved, the roster date must still be present but need not be the newest.
 const rosterLatestPresent=!!latest&&rows.some(r=>{
   const gap=dayDelta(latest,date(r.date));
   return gap!==null&&Math.abs(gap)<=1;
 });
 const rosterSnapshotStale=rosterLatestPresent&&difference!==null&&difference< -1;
 const providerFlag=timeline.providerTruncatedFlag===false;
 const providerLatestMismatch=!!timeline.missingRosterLastUfcFight&&!rosterLatestPresent;
 const unresolvedIdentityConflicts=Boolean(
   Number(timeline.conflictingNativeFightIds)>0||
   arr(profile?.ufcHistoryIdConflicts).length>0);
 const providerDiscrepancy=Boolean(providerLatestMismatch||
   timeline.savedHistoryHasAdditionalUfcBouts===true||
   unresolvedIdentityConflicts);
 const legacyClaim=timeline.complete===true&&!providerFlag;
 const providerCertified=Boolean(timeline.complete===true&&providerFlag&&
   snapshot&&date(timeline.observedOn)>=snapshot&&
   Number.isInteger(timeline.settledCount)&&timeline.settledCount>0&&
   rosterLatestPresent&&!providerDiscrepancy);
 // A manually checked independent UFCStats fighter-history listing must
 // cover exactly the same complete bout identities, not a partial sample.
 const ext=independentEntry||{};
 const savedGaps=arr(ext.bouts).filter(b=>isApprovedSavedGap(b,rows));
 const given=arr(ext.bouts).filter(b=>!savedGaps.includes(b));
 const savedKeys=rows.map(r=>[date(r.date),normal(r.opponent),
   normalizedOutcome(r.result)].join('|'));
 const givenKeys=given.map(r=>[date(r.date),normal(r.opponent),
   normalizedOutcome(r.result)].join('|'));
 // A directly identified source-to-native mapping is stronger than comparing
 // display names and UTC dates as raw strings. It is only accepted when every
 // cited UFCStats bout URL maps one-to-one to a saved native fight, both native
 // corners, the officially dated event and the correct final result. This also
 // permits documented one-day UTC shifts and name-token-order variations,
 // WITHOUT silently deduplicating, rewriting or dropping any cached rows.
 // A source bout may carry two separate historical/current native IDs when
 // a provider changed the underlying fighter identities. The exact additional
 // representation must be explicitly named and fully corroborated; it never
 // becomes a sixth official contest or permits silent cache-row deletion.
 const representations=given.flatMap(r=>[
   {...r,isAlternateNativeRepresentation:false},
   ...arr(r.alternateNativeRepresentations).map(alias=>({
     ...r,nativeBoutId:alias?.nativeBoutId,nativeFighterId:alias?.nativeFighterId,
     isAlternateNativeRepresentation:true
   }))
 ]);
 const nativeMapped=representations.length>0&&representations.every(r=>
   numId(r?.nativeBoutId)&&numId(r?.nativeFighterId));
 const nativeIdentitySet=new Set(arr(ext.verifiedNumericFighterIds).map(numId).filter(Boolean));
 const ufcStatsFighterId=String(ext.fighterUrl||'').match(/\/fighter-details\/([a-f0-9]+)$/i)?.[1]?.toLowerCase()||null;
 const reviewedStatsId=String(ext.disambiguation?.verifiedUfcStatsFighterId||
   ext.disambiguation?.ufcStatsFlyweightId||'').toLowerCase();
 // Source-verified aliases must retain the attested UFCStats identity:
 // Bruno Bulldog is not Bruno Blindado; Park Hyun-sung is HyunSung Park.
 const sourceFighterIdentitySafe=(
   !arr(ext.sourceVerifiedNativeNameAliases).length||
   (reviewedStatsId===ufcStatsFighterId&&
    ext.disambiguation?.excludedUfcStatsMiddleweightId?.toLowerCase()!==ufcStatsFighterId)
 );
 const reviewedNativeNames=new Set([ext.fighterName,...arr(ext.sourceVerifiedNativeNameAliases)]
   .map(normal).filter(Boolean));
 const nativeIds=representations.map(r=>String(r.nativeBoutId));
 const sourceIds=given.map(r=>String(r.fightUrl));
 const savedNativeIds=rows.map(r=>String(r.boutId||''));
 // Exact own-name aliases must be separately source-pinned to this UFCStats ID.
 const reviewedAthleteName=normal(ext.fighterName)===normal(profile?.name)||
   (sourceFighterIdentitySafe&&arr(ext.sourceVerifiedNativeNameAliases).some(alias=>
    normal(alias)===normal(profile?.name)));
 const nativeMatches=nativeMapped&&indexedBouts&&sourceFighterIdentitySafe&&
   reviewedAthleteName&&
   /^https:\/\/www\.ufc\.com\/athlete\//i.test(String(ext.officialFighterUrl||''))&&
   nativeIdentitySet.size>0&&
   ext.sourceSnapshot?.fightResultsBlobSha?.match(/^[a-f0-9]{40}$/i)&&
   ext.sourceSnapshot?.fighterDetailsBlobSha?.match(/^[a-f0-9]{40}$/i)&&
   new Set(sourceIds).size===given.length&&
   new Set(nativeIds).size===representations.length&&
   representations.length===rows.length&&
   [...nativeIds].sort().every((id,i)=>id===[...savedNativeIds].sort()[i])&&
   given.every(r=>{
     const primary=indexedBouts[String(r.nativeBoutId)];
     if(!primary)return false;
     return arr(r.alternateNativeRepresentations).every(alt=>{
       const b=indexedBouts[String(alt.nativeBoutId)];
       return b&&b.org==='ufc'&&primary.org==='ufc'&&
         b.eventId===primary.eventId&&b.eventDate===primary.eventDate&&
         b.event===primary.event&&b.status===primary.status&&
         b.result?.method===primary.result?.method&&
         b.result?.round===primary.result?.round&&
         b.result?.time===primary.result?.time;
     });
   })&&
   representations.every(r=>{
     const id=String(r.nativeBoutId);
     const matches=rows.filter(h=>String(h.boutId||'')===id&&h.source==='native');
     if(matches.length!==1)return false;
     const h=matches[0],b=indexedBouts[id];
     const delta=(a,c)=>date(a)&&date(c)?
       Math.abs((Date.parse(a+'T00:00:00Z')-Date.parse(c+'T00:00:00Z'))/86400000):999;
     if(!b||b.org!=='ufc'||(isFeederTitle(b.event)&&!isAttestedOfficialUfcShowcase(ext,r))||
        !['completed','draw','no_contest'].includes(b.status)||
        delta(r.date,h.date)>1||delta(r.date,b.eventDate)>1||
        normalizedOutcome(r.result)!==normalizedOutcome(h.result))return false;
     const opponentMatched=other=>
       sameAthleteName(other.name,r.opponent)||
       (arr(r.sourceVerifiedNativeOpponentAliases).some(alias=>
         sameAthleteName(other.name,alias))&&
        arr(r.verifiedOpponentNativeFighterIds).map(String).includes(String(other.id)));
     const corners=[[b.a,b.b],[b.b,b.a]].filter(([own,other])=>
       own&&other&&String(own.id)===String(r.nativeFighterId)&&
       nativeIdentitySet.has(String(own.id))&&
       reviewedNativeNames.has(normal(own.name))&&opponentMatched(other));
     if(corners.length!==1)return false;
     const [own,other]=corners[0];
     // A draw may be persisted as status=completed with a native method=draw.
     // Require an actual native draw method AND no winner; do not infer from a null winner alone.
     const nativeDrawWithoutWinner=!b.result?.winnerId&&
       String(b.result?.method||'').toLowerCase()==='draw';
     const outcome=b.status==='no_contest'?'no_contest':
       b.status==='draw'||nativeDrawWithoutWinner?'draw':
       String(b.result?.winnerId)===String(own.id)?'win':
       String(b.result?.winnerId)===String(other.id)?'loss':null;
     return outcome===normalizedOutcome(r.result);
   });
 const exactMatches=savedKeys.length===givenKeys.length&&
   new Set(givenKeys).size===givenKeys.length&&
   givenKeys.slice().sort().every((v,i)=>v===savedKeys.slice().sort()[i]);
 const checked=ext.sourceCoverageAttested===true&&
   ext.verificationMethod==='full_official_ufc_fight_listing_crosscheck'&&
   snapshot&&evidenceCutoff&&evidenceCutoff<=snapshot&&
   date(ext.verifiedAt)>=evidenceCutoff&&
   /^https:\/\/ufcstats\.com\/fighter-details\/[a-f0-9]+$/i.test(String(ext.fighterUrl||''))&&
   given.length>0&&given.every(r=>date(r?.date)&&normal(r?.opponent)&&
     normalizedOutcome(r?.result)&&
     /^https:\/\/ufcstats\.com\/fight-details\/[a-f0-9]+$/i.test(String(r?.fightUrl||'')))&&
   (nativeMapped?Boolean(nativeMatches):exactMatches);
 // Incomplete /fighters/{id}/history is a *provider* contradiction,
 // not a contradiction of an independently checked complete UFC fight list.
 // A separately reconciled, exact full UFCStats chronology can certify even
 // after richer cached UFC evidence invalidated the provider's old response.
 // Native identity collisions remain a hard block for both pathways.
 // Existing numeric source proofs are retained. A separately attested
 // official UFC athlete chronology may also pass without native identity
 // crosswalks, third-party URL matches, or optional round measurements.
 // Preserve older original-native attestations and their mutation defenses.
 // Newly attested UFCalendar-first careers opt in explicitly, or have no
 // complete native mapping in their source proof.
 const semanticCertified=(!nativeMapped||
   ext.certificationStandard==='ufcalendar_first')&&
   matchesRevisedOfficialCareer(profile,rows,ext,snapshot,evidenceCutoff);
 const independentlyVerified=Boolean(rosterLatestPresent&&
   !unresolvedIdentityConflicts&&(checked||semanticCertified));
 return {providerCertified,independentlyVerified,legacyClaim,
   explicitUntruncated:providerFlag,providerDiscrepancy,
   unresolvedIdentityConflicts,rosterLatestPresent,
   rosterSnapshotStale,utcDateShift,providerLatestMismatch,
   newestSavedUfcFight:newestSaved,independentCheckAttempted:given.length>0};
}


const tokens=value=>String(value??'').replace(/([a-z])([A-Z])/g,'$1 $2')
 .normalize('NFKD').replace(/[\u0300-\u036f]/g,'')
 .toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).sort().join(':');
const sameAthleteName=(a,b)=>normal(a)===normal(b)||Boolean(tokens(a)&&tokens(a)===tokens(b));
const nearSourceDay=(a,b)=>date(a)&&date(b)&&
 Math.abs(Date.parse(a+'T00:00:00Z')-Date.parse(b+'T00:00:00Z'))<=86400000;

/** Flag all frozen identities sharing a single official UFC athlete URL.
 * Owner-resolved duplicates (2026-11-24): an entry marked ownerConfirmedDuplicateOf another
 * approved slug with the SAME official URL is the alias. The alias is always flagged (it can
 * never certify) and no longer blocks its canonical slug. Anything else sharing a URL stays blocked. */
export function sharedOfficialUfcIdentitySlugs(approved,registry){
 const officialUrlOwners=new Map(),conflicts=new Set();
 const urlOf=row=>String(row?.officialFighterUrl||row?.officialUfcFighterUrl||'')
   .trim().toLowerCase().replace(/\/$/,'');
 const resolvedAlias=slug=>{
   const row=registry?.[slug],canonical=row?.ownerConfirmedDuplicateOf;
   return typeof canonical==='string'&&canonical!==slug&&approved.includes(canonical)&&
     urlOf(registry?.[canonical])===urlOf(row)&&!registry?.[canonical]?.ownerConfirmedDuplicateOf;
 };
 for(const slug of approved){
   if(registry?.[slug]?.ownerConfirmedDuplicateOf!=null){
     conflicts.add(slug);
     if(resolvedAlias(slug))continue;   // only a well-formed alias stops counting against its canonical's URL
   }
   const row=registry?.[slug];
   const url=String(row?.officialFighterUrl||row?.officialUfcFighterUrl||'')
     .trim().toLowerCase().replace(/\/$/,'');
   if(!/^https:\/\/www\.ufc\.com\/athlete\//.test(url))continue;
   if(!officialUrlOwners.has(url))officialUrlOwners.set(url,[]);
   officialUrlOwners.get(url).push(slug);
 }
 for(const owners of officialUrlOwners.values())
   if(owners.length>1)owners.forEach(slug=>conflicts.add(slug));
 return conflicts;
}

/** Independent UFC source inventory is a depth-gap detector, never a certificate. */
export function auditOfficialCareerInventory(inventory,approved,census,profiles,bouts){
 const result={cases:[],conflicts:[],totalSourceBouts:0,matchedSaved:0,
   sourceMissingSaved:0,sourceNewerThanRoster:0,
   cacheCandidatesWithVerifiedNumericIdentity:0,
   cacheCandidatesWithConflictingNumericIdentity:0,
   cacheCandidatesWithoutUniqueNumericAnchor:0,
   cacheCandidatesWithVerifiedMatchingOutcome:0};
 if(inventory?.schema!==1||inventory?.scope!=='ufc-official-career-bout-inventory'||
    inventory?.rosterAsOf!==census?.asOf||!Array.isArray(approved))return result;
 for(const [slug,evidence] of Object.entries(inventory.fighters||{})){
   if(!approved.includes(slug)||!evidence||!String(evidence.sourceUrl||'').startsWith('https://www.ufc.com/athlete/'))
     continue;
   const profile=profiles[slug]||{};
   const official=Array.isArray(evidence.bouts)?evidence.bouts:[];
   const seen=new Set();
   const history=arr(profile.recentHistory).filter(isUfc);
   // Anchor a canonical numeric fighter identity only through a PREVIOUSLY
   // SAVED native UFC fight and its matching opponent/date. A name alone is
   // unsafe for common names and provider-disambiguated slugs.
   const anchoredIds=new Set();
   for(const h of history){
     const nativeId=h.source==='native'?numId(h.boutId):null;
     const saved=nativeId?bouts[nativeId]:null;
     if(saved?.org!=='ufc'||isFeederTitle(saved.event)||
        !nearSourceDay(date(h.date),date(saved.eventDate)))continue;
     for(const [own,other] of [[saved.a,saved.b],[saved.b,saved.a]]){
       if(!own||!other||!numId(own.id)||
          !sameAthleteName(other.name,h.opponent))continue;
       if(own.slug===slug||sameAthleteName(own.name,profile.name)||
          sameAthleteName(own.name,evidence.fighterName))
         anchoredIds.add(numId(own.id));
     }
   }
   const roster=census.fighters?.find(f=>f.slug===slug);
   for(const row of official){
     const day=date(row.date),opponent=String(row.opponent||''),outcome=normalizedOutcome(row.result);
     const fingerprint=[day,tokens(opponent),outcome].join('|');
     if(!day||!tokens(opponent)||!outcome||day>census.asOf||seen.has(fingerprint))continue;
     seen.add(fingerprint);
     result.totalSourceBouts++;
     const candidates=history.filter(h=>nearSourceDay(day,date(h.date))&&
       sameAthleteName(opponent,h.opponent));
     const agreed=candidates.find(h=>normalizedOutcome(h.result)===outcome);
     if(agreed){result.matchedSaved++;continue;}
     const record={slug,fighterName:evidence.fighterName||profile.name||slug,
       officialDate:day,officialOpponent:opponent,officialOutcome:outcome,
       primarySourceUrl:evidence.sourceUrl,
       rosterLastUfcFight:date(roster?.lastUfcFight),
       sourceLaterThanRoster:!!date(roster?.lastUfcFight)&&day>roster.lastUfcFight,
       cachedFightCandidates:[],
       verifiedSavedNumericFighterIds:[...anchoredIds].sort(),
       cachedNativeCandidateDetails:[]};
     // A different outcome for the same source athlete/date/opponent is a
     // genuine contradiction, not proof an official fight is missing.
     if(candidates.length){
       record.savedOutcomes=candidates.map(h=>({date:h.date,
         outcome:normalizedOutcome(h.result),nativeId:numId(h.boutId)}));
       result.conflicts.push(record);continue;
     }
     for(const [id,b] of Object.entries(bouts||{})){
       if(b?.org!=='ufc'||isFeederTitle(b.event)||!nearSourceDay(day,date(b.eventDate)))continue;
       const a=b.a||{},c=b.b||{};
       const match=(a.slug===slug&&sameAthleteName(c.name,opponent))||
                   (c.slug===slug&&sameAthleteName(a.name,opponent))||
                   (sameAthleteName(a.name,evidence.fighterName)&&sameAthleteName(c.name,opponent))||
                   (sameAthleteName(c.name,evidence.fighterName)&&sameAthleteName(a.name,opponent));
       if(match){
         record.cachedFightCandidates.push(numId(id));
         const sides=[[a,c],[c,a]].filter(([own,other])=>
           sameAthleteName(other.name,opponent)&&
           (own.slug===slug||sameAthleteName(own.name,evidence.fighterName)||
            sameAthleteName(own.name,profile.name)));
         if(sides.length!==1){
           record.cachedNativeCandidateDetails.push({id:numId(id),
             identityStatus:'ambiguous_fighter_corner',
             nativeFighterId:null,cachedOutcome:null,sourceOutcomeMatches:false});
           result.cacheCandidatesWithoutUniqueNumericAnchor++;
           continue;
         }
         const [own,other]=sides[0];
         const sourceId=numId(own.id);
         const status=b.status;
         const winner=numId(b.result?.winnerId);
         const ownId=numId(own.id),otherId=numId(other.id);
         const cachedOutcome=status==='no_contest'?'no_contest':
           status==='draw'?'draw':
           status==='completed'&&winner&&winner===ownId?'win':
           status==='completed'&&winner&&winner===otherId?'loss':null;
         const identityStatus=anchoredIds.size!==1||!sourceId?
           'no_unique_saved_numeric_anchor':
           anchoredIds.has(sourceId)?'same_verified_numeric_id':
           'conflicts_with_saved_numeric_id';
         if(identityStatus==='same_verified_numeric_id'){
           result.cacheCandidatesWithVerifiedNumericIdentity++;
           if(cachedOutcome===outcome)
             result.cacheCandidatesWithVerifiedMatchingOutcome++;
         }else if(identityStatus==='conflicts_with_saved_numeric_id')
           result.cacheCandidatesWithConflictingNumericIdentity++;
         else result.cacheCandidatesWithoutUniqueNumericAnchor++;
         record.cachedNativeCandidateDetails.push({
           id:numId(id),nativeFighterId:sourceId,
           identityStatus,cachedOutcome,
           sourceOutcomeMatches:cachedOutcome===outcome
         });
       }
     }
     if(record.sourceLaterThanRoster)result.sourceNewerThanRoster++;
     result.cases.push(record);
     result.sourceMissingSaved++;
   }
 }
 return result;
}

export function auditApprovedStage3(approval,census,progress,research,archive={},feederEvidence={},finaleEvidence={},legacyEvidence={},independentEvidence={},officialInventory={},approvedSnapshot={}){
  if(approval?.status!=='approved'||approval?.approvedBy!=='user'||approval?.schema!==1||
     approval?.scope!=='ufc-36-month-roster')throw Error('Stage 3 roster not approved');
  const approved=arr(approval.approvedFighters);
  if(approved.length!==783||new Set(approved).size!==783||
    approved.some(s=>typeof s!=='string'||!s))throw Error('Invalid immutable 783-fighter cohort');
  if(census?.indexCompleteness!=='36_month_event_scan_complete'||
    census?.scope!=='ufc'||census?.activityMonths!==36)throw Error('Invalid cached UFC census');
  if(!date(approval.rosterAsOf)||!date(census.asOf)||approval.rosterAsOf>census.asOf)
    throw Error('Invalid approved cohort date');
  const current=new Map(arr(census.fighters).map(f=>[f.slug,f]));
  // Rolling eligibility can omit approved fighters without invalidating the
  // original owner's immutable research cohort and source-confirmed histories.
  // A missing current row receives only its original pinned last-fight date;
  // its eligibility and all source/native/corner/round gates remain separate.
  let frozenRosterAnchorFallbacks=0;
  if(approvedSnapshot?.schema===1){
    if(approvedSnapshot.scope!=='ufc-approved-cohort-frozen-census-snapshot'||
       approvedSnapshot.rosterAsOf!==approval.rosterAsOf||
       approvedSnapshot.approvedRosterSha256!==approval.approvedRosterSha256||
       Object.keys(approvedSnapshot.fighters||{}).length!==783||
       approved.some(slug=>{
         const row=approvedSnapshot.fighters?.[slug];
         return row?.slug!==slug||!date(row?.lastUfcFight)||
           row?.eligibilityStatus!=='latest_observed_mma_ufc';
       }))throw Error('Invalid original approved UFC cohort date snapshot');
    for(const slug of approved){
      if(current.has(slug))continue;
      current.set(slug,{...approvedSnapshot.fighters[slug],frozenApprovedCohortAnchor:true});
      frozenRosterAnchorFallbacks++;
    }
  }
  const currentEligible=new Set(arr(census.fighters).filter(f=>
    f?.eligibilityStatus==='latest_observed_mma_ufc').map(f=>f.slug));
  const bouts=progress?.bouts||{},roundDone=progress?.roundDone||{},
    fights=archive?.fights||{},profiles=research?.profiles||{};
  // The source inventory is pinned to the immutable approved cohort date.
  // The rolling 36-month census may advance after that day; using its date
  // would silently discard ALL approved official missing-bout evidence.
  // Preserve the fully validated frozen snapshot identities and dates; the
  // ordinary current census and strict full-career certificate gate stay intact.
  const sourceCensus={...census,asOf:approval.rosterAsOf,
    fighters:approvedSnapshot?.schema===1
      ? Object.values(approvedSnapshot.fighters) : census.fighters};
  const officialSourceInventory=auditOfficialCareerInventory(
    officialInventory,approved,sourceCensus,profiles,bouts);
  const officialSourceWinnerLedger=progress?.ufcOfficialSourceDateChecks||{};
  const officialSourceWinnerPages=progress?.ufcOfficialSourceDatePages||{};
  const officialSourceNonWinnerLedger=progress?.ufcOfficialSourceNonWinnerChecks||{};
  const sourceRows=(obj,type)=>Object.entries(obj).filter(([k,v])=>
    typeof k==='string'&&v&&typeof v==='object').map(([k,v])=>({
      key:k,type,status:v.status||'unrecorded',checkedAt:v.checkedAt||null,
      nativeId:numId(v.nativeId),reason:v.reason||null,
      retryAfter:v.retryAfter||null
    }));
  const officialSourceRecoveryReview=[
    ...sourceRows(officialSourceWinnerLedger,'winner_date_search'),
    ...sourceRows(officialSourceNonWinnerLedger,'nonwinner_event_card')];
  const statusCount=(rows,status)=>rows.filter(r=>r.status===status).length;
  const titlesByDate=new Map();
  for(const bout of Object.values(bouts)){
    if(bout?.org!=='ufc'||!date(bout.eventDate)||!bout.event)continue;
    if(!titlesByDate.has(bout.eventDate))titlesByDate.set(bout.eventDate,new Set());
    titlesByDate.get(bout.eventDate).add(bout.event);
  }
  // Only dated event titles already in the cache may exclude a fight;
  // a Tuesday or missing native ID alone is never evidence of a feeder.
  const feederDates=new Set([...titlesByDate].filter(([,names])=>
    names.size&&[...names].every(isFeederTitle)).map(([d])=>d));
  const officialFinaleDates=new Set([...titlesByDate].filter(([,names])=>
    names.size&&[...names].every(t=>!isFeederTitle(t))&&
    [...names].some(isFinaleTitle)).map(([d])=>d));
  const excludedFeederFightIds=new Set();
  let excludedFeederHistoryRows=0,sourceVerifiedFeederHistoryRows=0;
  const curated=arr(feederEvidence?.schema===1?feederEvidence.bouts:[]);
  const sourceVerified=(slug,row)=>curated.some(item=>
    item?.boutId===numId(row?.boutId)&&item?.fighterSlug===slug&&
    item?.date===date(row?.date)&&normal(item?.opponent)===normal(row?.opponent)&&
    String(item?.sourceUrl||'').startsWith('https://www.ufc.com/'));
  let profilesWithHistory=0,fullyCertified=0,historyRows=0,nativeLinks=0,
    legacyCompleteClaims=0,independentCertified=0,providerTimelineConflicts=0,
    sourceConfirmedIncompleteCareers=0,sourceConfirmedMinimumMissingUfcBouts=0,
    rosterUtcDayAdjustments=0,providerFlagsExplainedByUtcDayShift=0,
    approvedRosterLatestDatesSuperseded=0,
    fightersWithFive=0,fightersWithTen=0,withMeasuredRecent=0,
    fullFiveMeasured=0,fullTenMeasured=0,unlinkedCareerRows=0,
    allKnownIndexed=0,allKnownMeasured=0,certifiedAndIndexed=0;
  const missingIndex=new Set(),allKnownNativeIds=new Set(),indexedNative=new Set(),
    linkedRounds=new Set(),linkedMetrics=new Set(),missingRounds=new Set(),
    missingHistory=[],blockedByEligibility=[],certified=[];
  const idCheckEntries=Object.entries(progress?.ufcFullCareerHistoryChecks||{})
    .filter(([s,r])=>approved.includes(s)&&r&&typeof r==='object');
  const completeFightSearchLedger=progress?.ufcApprovedFullFightSearchChecks||{};
  const searchedApproved=approved.map(slug=>({
    slug,...(completeFightSearchLedger[slug]||{})
  }));
  const searchStatus=status=>searchedApproved.filter(row=>row.status===status).length;
  const sourceReasonTotal=(column,reason)=>searchedApproved.reduce((n,row)=>{
    const val=row?.[column]?.[reason];
    return n+(Number.isInteger(val)&&val>=0?val:0);
  },0);
  const searchCallsRecorded=searchedApproved.filter(row=>typeof row.status==='string').length;
  const fightSearchUnattempted=approved.length-searchCallsRecorded;
  const fightSearchSourceDeficits=arr(independentEvidence?.schema===1&&
    independentEvidence?.scope==='ufc-independent-full-career-verification'?
      Object.entries(independentEvidence.fighters||{}):[]).filter(([slug,row])=>
      approved.includes(slug)&&row?.scope==='minimum_count_evidence_only'&&
      Number.isInteger(row?.minimumOfficialUfcBouts));
  const identityChecksCompleted=idCheckEntries.filter(([,r])=>r.status==='checked');
  const identityChecksRetry=idCheckEntries.filter(([,r])=>r.status==='retry');
  const identityCheckDiscoveredUfcBouts=identityChecksCompleted.reduce((n,[,r])=>
    n+(Number.isInteger(r.newUfcBoutsRecovered)?Math.max(0,r.newUfcBoutsRecovered):0),0);
  const missingTier=new Map(),missingReferences=new Map();
  // Both corners must have an actual measured value for a metric to support
  // fighter-versus-opponent comparison. A missing value is never assumed zero.
  const coreMetrics=['sigLanded','controlSec','knockdowns','subAttempts','takedowns'];
  const pairedMetricFights=Object.fromEntries(coreMetrics.map(metric=>[metric,new Set()]));
  const allPairedCoreFights=new Set();
  const cohorts=[],careerVerificationDecisions=[],rosterLastBoutSourceGaps=[];
  const careerVerificationStatusCounts={
    independently_verified_full_career:0,provider_certified_full_career:0,
    official_source_confirms_missing_historical_bouts:0,
    known_fight_coverage_gap:0,provider_history_discrepancy:0,
    legacy_completeness_flag_unsubstantiated:0,
    all_known_fights_complete_historical_unverified:0
  };
  const independentRegistry=independentEvidence?.schema===1&&
    independentEvidence?.scope==='ufc-independent-full-career-verification'&&
    independentEvidence?.rosterAsOf===approval.rosterAsOf?
      independentEvidence?.fighters||{}:{};

  // Distinct frozen roster entries cannot both inherit the same official UFC
  // athlete page. Preserve all roster entries and source proofs for review,
  // but fail closed on certification until their identities are disambiguated.
  const sharedOfficialIdentity=sharedOfficialUfcIdentitySlugs(approved,independentRegistry);

  // One offline pass through indexed official UFC fights, keyed by stable
  // numeric fighter ID. This can expose older bouts omitted by shortened
  // /fighters/history responses without spending another API call.
  const byNumericFighterId=new Map(),anchoredFighterIds=new Map();
  const sourceExcludedFightIds=new Set(curated.filter(x=>
    String(x?.sourceUrl||'').startsWith('https://www.ufc.com/'))
    .map(x=>numId(x?.boutId)).filter(Boolean));
  const officialEventTitle=t=>!isFeederTitle(t)&&
    (/\bufc\b/i.test(String(t||''))||isFinaleTitle(t));
  for(const [indexedId,b] of Object.entries(bouts)){
    const bid=numId(indexedId);
    if(!bid||b?.org!=='ufc'||sourceExcludedFightIds.has(bid)||
       !date(b.eventDate)||b.eventDate>census.asOf||
       !officialEventTitle(b.event)||
       !['completed','no_contest','draw'].includes(b.status))continue;
    for(const [side,other] of [['a','b'],['b','a']]){
      const num=numId(b[side]?.id);
      if(!num||!b[side]?.name||!b[other]?.name)continue;
      if(!byNumericFighterId.has(num))byNumericFighterId.set(num,[]);
      byNumericFighterId.get(num).push({
        id:bid,date:b.eventDate,opponent:b[other].name,
        name:b[side].name,slug:b[side].slug||null,
        event:b.event||null,status:b.status});
    }
  }
  const providerTimelineMetadata={
    explicitUntruncated:0,explicitTruncated:0,flagUnavailable:0,
    previouslySavedWithoutMetadata:0,noTimelineEvidence:0,
    savedHistoryContradictions:0,conflictingNativeIds:0,
    missingRosterLatestBout:0
  };
  for(const slug of approved){
    const eligible=currentEligible.has(slug);
    if(!eligible)blockedByEligibility.push(slug);
    const profile=profiles[slug]||{};
    const timeline=profile.ufcTimeline;
    if(!timeline||typeof timeline!=='object'){
      providerTimelineMetadata.noTimelineEvidence++;
    }else{
      if(timeline.providerTruncatedFlag===false)providerTimelineMetadata.explicitUntruncated++;
      else if(timeline.providerTruncatedFlag===true)providerTimelineMetadata.explicitTruncated++;
      else if(Object.hasOwn(timeline,'providerTruncatedFlag'))
        providerTimelineMetadata.flagUnavailable++;
      else providerTimelineMetadata.previouslySavedWithoutMetadata++;
      if(timeline.savedHistoryHasAdditionalUfcBouts===true)
        providerTimelineMetadata.savedHistoryContradictions++;
      if(Number(timeline.conflictingNativeFightIds)>0)
        providerTimelineMetadata.conflictingNativeIds++;
      if(timeline.missingRosterLastUfcFight)
        providerTimelineMetadata.missingRosterLatestBout++;
    }
    const allHistory=arr(profile.recentHistory).filter(isUfc).filter(r=>!date(r.date)||r.date<=census.asOf);
    const officialShowcase=(row)=>isAttestedOfficialUfcShowcase(independentRegistry[slug],row);
    for(const row of allHistory.filter(r=>
      (feederDates.has(date(r.date))&&!officialShowcase(r))||sourceVerified(slug,r))){
      excludedFeederHistoryRows++;
      if(sourceVerified(slug,row)&&!feederDates.has(date(row.date)))sourceVerifiedFeederHistoryRows++;
      const native=row.source==='native'?numId(row.boutId):null;
      if(native)excludedFeederFightIds.add(native);
    }
    const history=allHistory.filter(r=>
      (!feederDates.has(date(r.date))||officialShowcase(r))&&!sourceVerified(slug,r));
    if(history.length)profilesWithHistory++;
    // Legacy complete=true is not a certification without retained source evidence.
    historyRows+=history.length;
    const nativeForFighter=new Set();
    const observed=[];
    const recordIds=new Set(),recordText=new Set();
    for(const row of history){
      const bid=row.source==='native'?numId(row.boutId):null;
      const semantic=date(row.date)+'|'+normal(row.opponent);
      if(bid?recordIds.has(bid):recordText.has(semantic))continue;
      if(bid)recordIds.add(bid);else recordText.add(semantic);
      if(bid){
        nativeForFighter.add(bid);allKnownNativeIds.add(bid);
        if(bouts[bid]?.org==='ufc')indexedNative.add(bid);
        else {
          missingIndex.add(bid);
          if(!missingReferences.has(bid))missingReferences.set(bid,[]);
          const refs=missingReferences.get(bid);
          if(!refs.some(r=>r.fighterSlug===slug))
            refs.push({fighterSlug:slug,date:date(row.date),opponent:row.opponent||null});
        }
      }else unlinkedCareerRows++;
      observed.push({id:bid,date:row.date,opponent:row.opponent});
    }
    nativeLinks+=nativeForFighter.size;
    const anchorIds=new Set();
    for(const knownId of nativeForFighter){
      const linked=bouts[knownId];
      if(!linked||linked.org!=='ufc')continue;
      for(const c of ['a','b']){
        if(linked[c]?.slug===slug||
           (profile.name&&normal(linked[c]?.name)===normal(profile.name))){
          const n=numId(linked[c]?.id);
          if(n)anchorIds.add(n);
        }
      }
    }
    anchoredFighterIds.set(slug,{ids:[...anchorIds],knownIds:nativeForFighter,
      history,profileName:profile.name||null});
    observed.sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')));
    const samples=observed.map((r,position)=>{
      if(!r.id||bouts[r.id]?.org!=='ufc'){
        if(r.id){
          const tier=position<5?6:position<10?5:3;
          missingTier.set(r.id,Math.max(missingTier.get(r.id)||0,tier));
        }
        return {indexed:false,measured:false};
      }
      const fight=bouts[r.id];
      const eventDate=date(fight.eventDate),a=fight.a?.name,b=fight.b?.name;
      const entry=fights[key(eventDate,a,b)]||null;
      const rounds=arr(entry?.rounds);
      const measured=rounds.some(row=>row&&['a','b'].some(c=>
        row[c]&&Object.keys(row[c]).some(m=>m!=='sourceByMetric'&&Number.isFinite(row[c][m]))));
      if(rounds.length){
        linkedRounds.add(r.id);
        if(measured)linkedMetrics.add(r.id);
      }
      for(const metric of coreMetrics){
        // Require both corners in the same measured round; values from
        // unrelated rounds cannot be combined into a false comparison.
        const paired=rounds.some(round=>
          Number.isFinite(round?.a?.[metric])&&
          Number.isFinite(round?.b?.[metric]));
        if(paired)pairedMetricFights[metric].add(r.id);
      }
      if(coreMetrics.every(metric=>pairedMetricFights[metric].has(r.id)))
        allPairedCoreFights.add(r.id);
      if(!measured)missingRounds.add(r.id);
      return {indexed:true,measured};
    });
    const knownIndexed=observed.length>0&&samples.every(r=>r.indexed);
    const knownMeasured=observed.length>0&&samples.every(r=>r.measured);
    if(knownIndexed)allKnownIndexed++;
    if(knownMeasured)allKnownMeasured++;
    // Certification is scoped to the immutable owner-approved cohort date, NOT
    // the rolling audit/report date. Native source/bout exact-match gates below
    // still block any new saved UFC fights not covered by the independent proof.
    const proof=evaluateCareerEvidence(profile,history,
      current.get(slug)?.lastUfcFight,census.asOf,independentRegistry[slug],bouts,approval.rosterAsOf);
    // The same proof judged only on fights up to the approved cutoff. It does not certify anyone here: the rolling
    // certification audit uses it as the base a rolled-forward career starts from, because a fighter who has fought
    // since the cutoff is (rightly) no longer certified above, while that newer fight is the roll-forward's job.
    const cutoffHistory=history.filter(r=>date(r.date)&&date(r.date)<=approval.rosterAsOf);
    const cutoffLatest=cutoffHistory.map(r=>date(r.date)).sort().at(-1)||null;
    const proofAtCutoff=independentRegistry[slug]&&cutoffLatest?evaluateCareerEvidence(profile,cutoffHistory,cutoffLatest,
      approval.rosterAsOf,independentRegistry[slug],bouts,approval.rosterAsOf):null;
    // Round statistics affect metric completeness but never full-career status.
    // Reject duplicate dates/opponents and malformed official history instead.
    const uniqueRows=new Set();
    const malformedHistory=history.some(row=>{
      const fingerprint=date(row.date)+'|'+tokens(row.opponent);
      if(!date(row.date)||!tokens(row.opponent)||
         !normalizedOutcome(row.result)||uniqueRows.has(fingerprint))return true;
      uniqueRows.add(fingerprint);return false;
    });
    const officialInventoryDispute=officialSourceInventory.cases.some(r=>r.slug===slug)||
      officialSourceInventory.conflicts.some(r=>r.slug===slug);
    const independentFullCareer=!sharedOfficialIdentity.has(slug)&&
      !malformedHistory&&!officialInventoryDispute&&proof.independentlyVerified;
    const providerFullCareer=!sharedOfficialIdentity.has(slug)&&
      !malformedHistory&&!officialInventoryDispute&&proof.providerCertified;
    const providerHistoryDiscrepancy=proof.providerDiscrepancy||!proof.rosterLatestPresent;
    const independentRow=independentRegistry[slug]||{};
    const minVerified=independentRow.scope==='minimum_count_evidence_only'&&
      independentRow.sourceCoverageAttested===false&&
      date(independentRow.verifiedAt)>=date(census.asOf)&&
      String(independentRow.fighterUrl||'').startsWith(
        'https://www.ufc.com/athlete/')&&
      Number.isSafeInteger(independentRow.minimumOfficialUfcBouts)&&
      independentRow.minimumOfficialUfcBouts>0;
    const sourceMinimum=minVerified?independentRow.minimumOfficialUfcBouts:null;
    const confirmedMissing=minVerified?
      Math.max(0,sourceMinimum-observed.length):0;
    if(confirmedMissing>0){
      sourceConfirmedIncompleteCareers++;
      sourceConfirmedMinimumMissingUfcBouts+=confirmedMissing;
    }
    if(proof.legacyClaim)legacyCompleteClaims++;
    if(providerHistoryDiscrepancy)providerTimelineConflicts++;
    if(proof.utcDateShift)rosterUtcDayAdjustments++;
    if(proof.rosterSnapshotStale)approvedRosterLatestDatesSuperseded++;
    if(proof.utcDateShift&&profile.ufcTimeline?.missingRosterLastUfcFight)
      providerFlagsExplainedByUtcDayShift++;
    if(!proof.rosterLatestPresent&&date(current.get(slug)?.lastUfcFight)){
      const latest=date(current.get(slug).lastUfcFight);
      const identityName=normal(profile.name||slug.replace(/-/g,' '));
      const candidateBouts=Object.values(bouts).filter(b=>{
        if(b?.org!=='ufc'||isFeederTitle(b.event)||!date(b.eventDate)||
           !['completed','draw','no_contest'].includes(b.status))return false;
        const shift=Math.abs((Date.parse(b.eventDate+'T00:00:00Z')-
          Date.parse(latest+'T00:00:00Z'))/86400000);
        if(shift>1)return false;
        return b.a?.slug===slug||b.b?.slug===slug||
          normal(b.a?.name)===identityName||normal(b.b?.name)===identityName;
      }).map(b=>({id:numId(b.id),eventDate:b.eventDate,event:b.event||null,
        fighterA:b.a?.name||null,fighterB:b.b?.name||null,
        status:b.status})).sort((a,b)=>a.eventDate.localeCompare(b.eventDate));
      rosterLastBoutSourceGaps.push({slug,rosterLastUfcFight:latest,
        newestSavedUfcFight:proof.newestSavedUfcFight,
        cachedOfficialBoutCandidates:candidateBouts});
    }
    if(independentFullCareer)independentCertified++;
    if(providerFullCareer){fullyCertified++;certifiedAndIndexed++;certified.push(slug);}
    const completenessStatus=(confirmedMissing>0||officialInventoryDispute)?
      'official_source_confirms_missing_historical_bouts':
      independentFullCareer?'independently_verified_full_career':
      providerFullCareer?'provider_certified_full_career':
      malformedHistory||!knownIndexed?'known_fight_coverage_gap':
      providerHistoryDiscrepancy?'provider_history_discrepancy':
      proof.legacyClaim?'legacy_completeness_flag_unsubstantiated':
      'all_known_fights_complete_historical_unverified';
    careerVerificationStatusCounts[completenessStatus]++;
    careerVerificationDecisions.push({
      slug,status:completenessStatus,
      allKnownFightsIndexed:knownIndexed,allKnownFightsMeasured:knownMeasured,
      knownOfficialUfcFightCount:independentFullCareer?givenKnownCount(independentRow):observed.length,
      savedNativeUfcHistoryRepresentations:observed.length,
      sourceVerifiedMinimumOfficialUfcBouts:sourceMinimum,
      minimumConfirmedMissingHistoricalUfcBouts:confirmedMissing,
      independentlyVerifiedFullCareer:independentFullCareer,
      providerCertifiedFullCareer:providerFullCareer,
      oldCompleteFlagWithoutProviderEvidence:proof.legacyClaim,
      explicitProviderUntruncated:proof.explicitUntruncated,
      providerHistoryDiscrepancy:proof.providerDiscrepancy,
      rosterLatestUtcDateShift:proof.utcDateShift,
      approvedRosterLastFightSuperseded:proof.rosterSnapshotStale,
      providerLatestFightMismatch:proof.providerLatestMismatch,
      numericIdHistoryChecked:progress?.ufcFullCareerHistoryChecks?.[slug]?.status==='checked',
      providerTimelineObservedOn:date(profile.ufcTimeline?.observedOn),
      rosterLastUfcFight:date(current.get(slug)?.lastUfcFight),
      newestSavedUfcFight:proof.newestSavedUfcFight,
      verifiedAtEvidenceCutoff:Boolean(proofAtCutoff?.independentlyVerified),
      verifiedAtEvidenceCutoffBouts:proofAtCutoff?.independentlyVerified?arr(independentRegistry[slug]?.bouts).length:null
    });
    const latestFive=samples.slice(0,5),latestTen=samples.slice(0,10);
    if(observed.length>=5)fightersWithFive++;
    if(observed.length>=10)fightersWithTen++;
    if(latestFive.some(r=>r.measured))withMeasuredRecent++;
    if(observed.length>=5&&latestFive.every(r=>r.measured))fullFiveMeasured++;
    if(observed.length>=10&&latestTen.every(r=>r.measured))fullTenMeasured++;
    if(!history.length)missingHistory.push(slug);
    cohorts.push({slug,eligible,lastUfcFight:current.get(slug)?.lastUfcFight||null,
      historyRows:history.length,uniqueObserved:observed.length,
      nativeFightIds:nativeForFighter.size,
      indexedNativeIds:observed.filter(r=>r.id&&bouts[r.id]?.org==='ufc').length,
      lastFiveMeasured:latestFive.filter(r=>r.measured).length,
      lastTenMeasured:latestTen.filter(r=>r.measured).length,
      missingMeasuredFightIds:observed.filter((r,i)=>!samples[i]?.measured).map(r=>r.id),
      timelineCertified:providerFullCareer,
      independentFullCareerVerified:independentFullCareer,
      legacyCompleteFlagUnverified:proof.legacyClaim,
      careerVerificationStatus:completenessStatus});
  }
  const numericIdOwners=new Map();
  for(const [slug,x] of anchoredFighterIds){
    if(x.ids.length!==1)continue;
    const id=x.ids[0];
    if(!numericIdOwners.has(id))numericIdOwners.set(id,new Set());
    numericIdOwners.get(id).add(slug);
  }
  const cachedCareerHistoryCandidates=[];
  const profilesWithAmbiguousNumericIdentity=[];
  for(const [slug,x] of anchoredFighterIds){
    if(x.ids.length!==1){
      profilesWithAmbiguousNumericIdentity.push({slug,knownNumericIds:x.ids});
      continue;
    }
    const id=x.ids[0];
    if(numericIdOwners.get(id)?.size!==1){
      profilesWithAmbiguousNumericIdentity.push({
        slug,knownNumericIds:x.ids,reason:'shared_numeric_fighter_identity'});
      continue;
    }
    const missing=[],conflictingHistory=[];
    const knownSemantics=new Set(x.history.map(r=>
      date(r.date)+'|'+normal(r.opponent)));
    for(const b of byNumericFighterId.get(id)||[]){
      if(x.knownIds.has(b.id))continue;
      const semantic=b.date+'|'+normal(b.opponent);
      if(knownSemantics.has(semantic)){
        conflictingHistory.push({id:b.id,date:b.date,opponent:b.opponent});
        continue;
      }
      missing.push({id:b.id,date:b.date,opponent:b.opponent,
        event:b.event,status:b.status});
    }
    if(missing.length||conflictingHistory.length){
      cachedCareerHistoryCandidates.push({slug,numericFighterId:id,
        missingIndexedOfficialUfcFights:missing,
        historicalIdentityConflicts:conflictingHistory});
    }
  }
  const cacheRecoverableHistoryRows=cachedCareerHistoryCandidates.reduce((n,x)=>
    n+x.missingIndexedOfficialUfcFights.length,0);
  const withUnindexed=cohorts.filter(c=>c.nativeFightIds>c.indexedNativeIds).length;
  const officialFinaleGaps=[];
  for(const slug of approved){
    for(const r of arr(profiles[slug]?.recentHistory)){
      const id=r?.source==='native'?numId(r.boutId):null;
      if(id&&missingIndex.has(id)&&officialFinaleDates.has(date(r.date)))
        officialFinaleGaps.push(id);
    }
  }
  const allIndexedMissingRounds=sorted(missingRounds);
  const checks=progress?.ufcCareerBoutChecks||{};
  const verifiedFinales=arr(finaleEvidence?.schema===1&&
    finaleEvidence?.scope==='ufc-official-finale-recovery'?finaleEvidence.bouts:[]);
  const finaleProof=(id,refs)=>verifiedFinales.some(item=>
    numId(item?.fightId)===id&&
    String(item?.sourceUrl||'').startsWith('https://www.ufc.com/')&&
    refs.some(r=>r.fighterSlug===item.fighterSlug&&
      r.date===date(item.date)&&normal(r.opponent)===normal(item.opponent)));
  const legacySearchChecks=progress?.ufcLegacyDateSearchChecks||{};
  const verifiedLegacy=arr(legacyEvidence?.schema===1&&
    legacyEvidence?.scope==='ufc-official-legacy-evidence'?legacyEvidence.bouts:[]);
  const legacyProof=(id,refs)=>verifiedLegacy.some(item=>
    numId(item?.fightId)===id&&
    String(item?.sourceUrl||'').startsWith('https://www.ufc.com/')&&
    refs.some(r=>r.fighterSlug===item.fighterSlug&&
      r.date===date(item.date)&&normal(r.opponent)===normal(item.opponent)));
  // Only audit native IDs referenced by the approved roster. A saved
  // retry date is data, not permission to assume a failed lookup succeeded.
  const missingDiagnostics=[...missingIndex].map(id=>{
    const check=checks[id]||{};
    const retryAfter=date(check.retryAfter);
    const manual=check.status==='requires_manual_review';
    const cooling=!!retryAfter&&retryAfter>census.asOf;
    const action=manual?'manual_review':cooling?'cooldown':
      (check.checkedAt?'retry_eligible':'not_yet_attempted');
    const references=missingReferences.get(id)||[];
    return {id,priorityTier:missingTier.get(id)||0,action,
      retryAfter:retryAfter||null,
      savedReviewReason:typeof check.reason==='string'?check.reason.slice(0,120):null,
      sourceVerifiedOfficialFinale:finaleProof(id,references),
      sourceVerifiedOfficialLegacy:legacyProof(id,references),
      legacyProviderSearchStatus:legacyProof(id,references)?
        (legacySearchChecks[id]?.status||'not_attempted'):null,
      legacyProviderAlternativeId:legacyProof(id,references)?
        numId(legacySearchChecks[id]?.candidateId):null,
      references};
  }).sort((a,b)=>(b.priorityTier-a.priorityTier)||
    (a.action==='not_yet_attempted'?-1:0)-(b.action==='not_yet_attempted'?-1:0)||
    a.id.localeCompare(b.id));
  // Read-only evidence crosswalk. An event/date/opponent match may identify a
  // stale native ID, but it is never proof that the *requested* fight ID was
  // successfully hydrated or that all rounds were recorded.
  const sameMatch=(a,b,expected,opponent)=>
    (normal(a)===normal(expected)&&normal(b)===normal(opponent))||
    (normal(b)===normal(expected)&&normal(a)===normal(opponent));
  const neighbourDays=(day)=>{
    if(!date(day))return [];
    const dayMs=Date.parse(day+'T00:00:00Z');
    return [-1,0,1].map(offset=>new Date(dayMs+offset*86400000).toISOString().slice(0,10));
  };
  const legacyCacheCandidates=missingDiagnostics
    .filter(x=>x.sourceVerifiedOfficialLegacy)
    .map(item=>{
      const cachedBouts=[],archivedRounds=[];
      for(const ref of item.references){
        const fighter=profiles[ref.fighterSlug]?.name||ref.fighterSlug.replace(/-/g,' ');
        const days=neighbourDays(ref.date);
        for(const [foundId,bout] of Object.entries(bouts)){
          if(foundId===item.id||bout?.org!=='ufc'||isFeederTitle(bout.event)||
             !days.includes(date(bout.eventDate)))continue;
          if(!sameMatch(bout.a?.name,bout.b?.name,fighter,ref.opponent))continue;
          if(!cachedBouts.some(row=>row.nativeId===foundId)){
            cachedBouts.push({nativeId:foundId,date:bout.eventDate,
              event:bout.event||null,identityMatch:'same_names_within_one_utc_day'});
          }
        }
        for(const day of days){
          const k=key(day,fighter,ref.opponent),rounds=arr(fights[k]?.rounds);
          if(!k||!fights[k]||archivedRounds.some(row=>row.key===k))continue;
          archivedRounds.push({key:k,date:day,roundRows:rounds.length,
            pairedCoreRoundRows:rounds.filter(r=>
              ['a','b'].every(c=>Number.isFinite(r?.[c]?.sigLanded)&&
                Number.isFinite(r?.[c]?.controlSec))).length});
        }
      }
      return {id:item.id,references:item.references,cachedBouts,archivedRounds};
    });
  const legacyProviderSearchReview=verifiedLegacy.map(item=>{
    const id=numId(item?.fightId),r=id?legacySearchChecks[id]||{}:{};
    return {id,fighterSlug:item?.fighterSlug||null,
      status:typeof r.status==='string'?r.status:'not_attempted',
      matchedAlternativeNativeId:numId(r.candidateId)&&numId(r.candidateId)!==id?
        numId(r.candidateId):null,
      sourceVerifiedOfficialLegacy:!!id&&legacyProof(id,[
        {fighterSlug:item.fighterSlug,date:date(item.date),opponent:item.opponent}]),
      originalNativeIndexed:!!id&&bouts[id]?.org==='ufc'};
  });
  const legacySearchCount=status=>legacyProviderSearchReview.filter(x=>
    x.sourceVerifiedOfficialLegacy&&x.status===status).length;
  const blockedCount=type=>missingDiagnostics.filter(x=>x.action===type).length;
  const readyCount=tier=>missingDiagnostics.filter(x=>
    (tier===null||x.priorityTier===tier)&&
    (x.action==='not_yet_attempted'||x.action==='retry_eligible')).length;
  const summary={
    asOf:census.asOf,approvedSnapshotAsOf:approval.rosterAsOf,
    certificationEvidenceCutoff:approval.rosterAsOf,
    liveCensusFighterRows:arr(census.fighters).length,
    frozenApprovedCohortAnchorFallbacks:frozenRosterAnchorFallbacks,
    approvalHash:approval.approvedRosterSha256||null,
    approvedFighters:approved.length,
    stillEligibleApproved:approved.filter(x=>currentEligible.has(x)).length,
    approvedNotCurrentlyEligible:blockedByEligibility.length,
    newlyEligibleNotInApproval:sorted(new Set([...currentEligible].filter(x=>!approved.includes(x)))).length,
    profilesWithSavedUfcHistory:profilesWithHistory,
    profilesWithoutSavedUfcHistory:missingHistory.length,
    fullyProviderCertifiedTimelines:fullyCertified,
    legacyTimelineCompleteClaimsWithoutRetainedProof:legacyCompleteClaims,
    sourceInventoryOfficialUfcBouts:officialSourceInventory.totalSourceBouts,
    sourceInventoryMatchedSavedUfcBouts:officialSourceInventory.matchedSaved,
    sourceInventoryMissingSavedUfcBouts:officialSourceInventory.sourceMissingSaved,
    sourceInventoryCachedCandidateNumericIdentitiesMatched:
      officialSourceInventory.cacheCandidatesWithVerifiedNumericIdentity,
    sourceInventoryCachedCandidateNumericIdentitiesConflicting:
      officialSourceInventory.cacheCandidatesWithConflictingNumericIdentity,
    sourceInventoryCachedCandidateNumericIdentitiesUnanchored:
      officialSourceInventory.cacheCandidatesWithoutUniqueNumericAnchor,
    sourceInventoryCachedCandidateIdsAndOutcomesMatched:
      officialSourceInventory.cacheCandidatesWithVerifiedMatchingOutcome,
    sourceInventorySavedResultContradictions:officialSourceInventory.conflicts.length,
    sourceInventoryMissingBoutsLaterThanRosterLatest:officialSourceInventory.sourceNewerThanRoster,
    sourceWinnerDateSearchLinked:statusCount(officialSourceRecoveryReview.filter(r=>r.type==='winner_date_search'),'linked'),
    sourceWinnerDateSearchNotFound:statusCount(officialSourceRecoveryReview.filter(r=>r.type==='winner_date_search'),'not_found'),
    sourceWinnerDateSearchManualReview:statusCount(officialSourceRecoveryReview.filter(r=>r.type==='winner_date_search'),'manual_review'),
    sourceWinnerDateSearchNonWinnerExcluded:statusCount(officialSourceRecoveryReview.filter(r=>r.type==='winner_date_search'),'non_winner_api_not_applicable'),
    sourceWinnerDateSearchRetry:statusCount(officialSourceRecoveryReview.filter(r=>r.type==='winner_date_search'),'retry'),
    sourceWinnerDateSearchDateWindowsExhausted:Object.values(officialSourceWinnerPages).filter(x=>x?.status==='done').length,
    sourceWinnerDateSearchDateWindowsPartial:Object.values(officialSourceWinnerPages).filter(x=>x?.status==='partial').length,
    sourceNonWinnerEventCardsLinked:statusCount(officialSourceRecoveryReview.filter(r=>r.type==='nonwinner_event_card'),'linked'),
    sourceNonWinnerEventCardsNotFound:statusCount(officialSourceRecoveryReview.filter(r=>r.type==='nonwinner_event_card'),'not_found'),
    sourceNonWinnerEventCardsManualReview:statusCount(officialSourceRecoveryReview.filter(r=>r.type==='nonwinner_event_card'),'manual_review'),
    sourceNonWinnerEventCardsRetry:statusCount(officialSourceRecoveryReview.filter(r=>r.type==='nonwinner_event_card'),'retry'),
    sourceConfirmedIncompleteCareerHistories:sourceConfirmedIncompleteCareers,
    sourceConfirmedMinimumMissingHistoricalUfcBouts:sourceConfirmedMinimumMissingUfcBouts,
    independentlyVerifiedFullCareerTimelines:independentCertified,
    approvedCareersWithoutIndependentFullCareerCertification:approved.length-independentCertified,
    providerHistoryDiscrepancyCases:providerTimelineConflicts,
    rosterLatestFightOneDayUtcDateShifts:rosterUtcDayAdjustments,
    approvedRosterLatestDatesSuperseded,
    priorProviderLatestMismatchFlagsExplainedByDayShift:providerFlagsExplainedByUtcDayShift,
    careerVerificationStatusCounts,
    providerMetadataExplicitlyUntruncated:providerTimelineMetadata.explicitUntruncated,
    providerMetadataExplicitlyTruncated:providerTimelineMetadata.explicitTruncated,
    providerMetadataFlagUnavailable:providerTimelineMetadata.flagUnavailable,
    providerMetadataLegacyNotRecorded:providerTimelineMetadata.previouslySavedWithoutMetadata,
    profilesWithoutTimelineEvidence:providerTimelineMetadata.noTimelineEvidence,
    providerTimelinesWithSavedHistoryContradictions:providerTimelineMetadata.savedHistoryContradictions,
    providerTimelinesWithNativeIdConflicts:providerTimelineMetadata.conflictingNativeIds,
    providerTimelinesMissingLatestRosterBout:providerTimelineMetadata.missingRosterLatestBout,
    savedUfcHistoryRows:historyRows,uniqueNativeFightIds:allKnownNativeIds.size,
    nativeLinksAcrossFighters:nativeLinks,
    uniquelyIndexedNativeFightIds:indexedNative.size,
    uniqueNativeFightIdsAwaitingIndex:missingIndex.size,
    fightersWithNativeIndexGaps:withUnindexed,
    unlinkedCareerHistoryRows:unlinkedCareerRows,
    excludedFeederHistoryRowsWithCachedEventEvidence:excludedFeederHistoryRows,
    excludedDistinctFeederNativeFightIds:excludedFeederFightIds.size,
    additionalSourceVerifiedFeederHistoryRows:sourceVerifiedFeederHistoryRows,
    manualReviewOfficialFinaleFightIds:new Set(officialFinaleGaps).size,
    sourceVerifiedOfficialFinaleFightIdsAwaitingIndex:
      missingDiagnostics.filter(x=>x.sourceVerifiedOfficialFinale).length,
    sourceVerifiedOfficialLegacyFightIdsAwaitingIndex:
      missingDiagnostics.filter(x=>x.sourceVerifiedOfficialLegacy).length,
    sourceVerifiedLegacyWithMatchingCachedBout:
      legacyCacheCandidates.filter(x=>x.cachedBouts.length>0).length,
    sourceVerifiedLegacyWithMatchingArchivedRounds:
      legacyCacheCandidates.filter(x=>x.archivedRounds.some(r=>r.roundRows>0)).length,
    sourceVerifiedLegacyProviderSearchNotAttempted:legacySearchCount('not_attempted'),
    sourceVerifiedLegacyProviderSearchNoMatch:legacySearchCount('no_match'),
    sourceVerifiedLegacyProviderSearchAlternativeIds:legacySearchCount('alternative_id_manual_review'),
    sourceVerifiedLegacyProviderSearchExactIds:legacySearchCount('indexed_exact_native_id'),
    sourceVerifiedLegacyProviderSearchAmbiguous:legacySearchCount('ambiguous'),
    sourceVerifiedLegacyProviderSearchOnRetry:legacySearchCount('retry'),
    indexedFightsWithArchivedRounds:linkedRounds.size,
    indexedFightsWithMeasuredRoundMetrics:linkedMetrics.size,
    indexedNativeFightsWithoutConfirmedMeasuredRounds:indexedNative.size-linkedMetrics.size,
    profilesWithKnownFightRoundGaps:cohorts.filter(c=>c.missingMeasuredFightIds.length>0).length,
    profilesWithAllKnownUfcBoutsIndexed:allKnownIndexed,
    fightersWithAdditionalIndexedOfficialUfcFightsMissingFromSavedHistory:
      cachedCareerHistoryCandidates.filter(x=>x.missingIndexedOfficialUfcFights.length>0).length,
    additionalOfficialUfcFightsRecoverableFromExistingCache:cacheRecoverableHistoryRows,
    fightersWithoutUniqueNumericFighterIdAnchor:profilesWithAmbiguousNumericIdentity.length,
    profilesWithAllKnownUfcBoutsMeasured:allKnownMeasured,
    providerCertifiedProfilesWithAllKnownBoutsIndexed:certifiedAndIndexed,
    missingKnownFightIdsInRecentFive:[...missingTier.values()].filter(v=>v===6).length,
    missingKnownFightIdsInFightsSixToTen:[...missingTier.values()].filter(v=>v===5).length,
    missingKnownFightIdsBeyondTen:[...missingTier.values()].filter(v=>v===3).length,
    missingKnownNativeIdsNotYetAttempted:blockedCount('not_yet_attempted'),
    missingKnownNativeIdsOnRetryCooldown:blockedCount('cooldown'),
    missingKnownNativeIdsFlaggedManualReview:blockedCount('manual_review'),
    missingKnownNativeIdsRetryEligible:blockedCount('retry_eligible'),
    missingKnownNativeIdsReadyForLookup:readyCount(null),
    recentFiveMissingIdsReadyForLookup:readyCount(6),
    sixToTenMissingIdsReadyForLookup:readyCount(5),
    distinctIndexedFightsWithPairedSignificantStrikes:pairedMetricFights.sigLanded.size,
    distinctIndexedFightsWithPairedControlTime:pairedMetricFights.controlSec.size,
    distinctIndexedFightsWithPairedKnockdowns:pairedMetricFights.knockdowns.size,
    distinctIndexedFightsWithPairedSubmissionAttempts:pairedMetricFights.subAttempts.size,
    distinctIndexedFightsWithPairedTakedowns:pairedMetricFights.takedowns.size,
    distinctIndexedFightsWithAllFivePairedCoreMetrics:allPairedCoreFights.size,
    fightersWithAtLeastFiveObservedUfcFights:fightersWithFive,
    fightersWithAtLeastTenObservedUfcFights:fightersWithTen,
    fightersWithAnyMeasuredRecentFight:withMeasuredRecent,
    fightersWithMeasuredFiveOfFive:fullFiveMeasured,
    fightersWithMeasuredTenOfTen:fullTenMeasured,
    proportionIndexedNativeFightIds:ratio(indexedNative.size,allKnownNativeIds.size),
    fullFightIndexSearchFightersChecked:searchStatus('checked'),
    fullFightIndexSearchFightersPartial:searchStatus('partial'),
    fullFightIndexSearchFightersRetry:searchStatus('retry'),
    fullFightIndexSearchFightersManualReview:searchStatus('manual_review'),
    fullFightIndexSearchDocumentedFeederRowsSkipped:
      sourceReasonTotal('excludedByReason','documented_ufc_feeder_event'),
    fullFightIndexSearchNonWinnerRowsSkipped:
      sourceReasonTotal('excludedByReason','non_winner_or_unfinished_bout'),
    fullFightIndexSearchNumericIdentityConflicts:
      sourceReasonTotal('rejectedByReason','numeric_fighter_identity_disagreement'),
    fullFightIndexSearchOlderManualCasesWithoutReason:
      searchedApproved.filter(row=>row.status==='manual_review'&&
        (!row.rejectedByReason||Object.keys(row.rejectedByReason).length===0)).length,
    fullFightIndexSearchFightersBlockedBySourceMinimum:searchStatus('source_depth_gap'),
    fullFightIndexSearchFightersNotAttempted:fightSearchUnattempted,
    fullFightIndexSearchFightersWithAnyLedger:searchCallsRecorded,
    fullFightIndexSearchProviderRowsScanned:searchedApproved.reduce((n,row)=>
      n+(Number.isInteger(row.scannedRows)?Math.max(0,row.scannedRows):0),0),
    sourceConfirmedHistoricalDeficitsUnderIndexSearch:fightSearchSourceDeficits.length,
    approvedFullCareerIdentityChecksCompleted:identityChecksCompleted.length,
    approvedFullCareerIdentityChecksOnRetry:identityChecksRetry.length,
    approvedFullCareerIdentityChecksRecoveredUfcBouts:identityCheckDiscoveredUfcBouts,
    providerCallsLastRun:progress.lastCalls??null,
    providerStatus:progress.status||null,
    providerUsedAtStart:progress?.provider?.usedAtStart??null,
    lastCollectorRun:progress.lastRun||null
  };
  return {
    schema:1,scope:'ufc-36-month-stage3-progress',summary,
    topGaps:cohorts.filter(c=>c.eligible&&c.nativeFightIds>c.indexedNativeIds)
      .sort((a,b)=>(b.nativeFightIds-b.indexedNativeIds)-(a.nativeFightIds-a.indexedNativeIds))
      .slice(0,30),
    savedKnownIdsAwaitingIndex:sorted(missingIndex).slice(0,30),
    priorityMissingIdDiagnostics:missingDiagnostics.slice(0,40),
    manualReviewCases:missingDiagnostics.filter(x=>x.action==='manual_review'),
    legacyCacheCandidates,legacyProviderSearchReview,
    readyForLookupCases:missingDiagnostics.filter(x=>
      x.action==='not_yet_attempted'||x.action==='retry_eligible'),
    unmeasuredIndexedIds:allIndexedMissingRounds.slice(0,30),
    unmeasuredIndexedEvidence:allIndexedMissingRounds.map(id=>{
      const bout=bouts[id]||{},retry=progress?.roundRetry?.[id]||{};
      const refs=cohorts.filter(c=>c.missingMeasuredFightIds.includes(id)).map(c=>c.slug);
      return {id,event:bout.event||null,date:bout.eventDate||null,
        fighterA:bout.a?.name||null,fighterB:bout.b?.name||null,
        expectedRounds:bout.result?.round??null,
        observedRoundRows:progress?.roundDone?.[id]??null,
        retryAttempts:retry.attempts??null,retryAfter:retry.retryAfter||null,
        approvedFighterSlugs:refs};
    }),
    profilesWithKnownRoundGaps:cohorts.filter(c=>c.missingMeasuredFightIds.length>0),
    careerVerificationDecisions,rosterLastBoutSourceGaps,officialSourceInventory,
    officialSourceRecoveryReview,
    fullFightIndexSearchReview:searchedApproved.filter(row=>row.status&&
      row.status!=='checked').map(row=>({
        slug:row.slug,status:row.status,scannedRows:row.scannedRows||0,
        invalidRows:row.invalidRows||0,checkedAt:row.checkedAt||null,
        rejectedByReason:row.rejectedByReason||{},
        excludedByReason:row.excludedByReason||{},
        retryAfter:row.retryAfter||null,
        sourceConfirmedMinimumUfcBouts:row.officialMinimumUfcBouts||null,
        missingSourceConfirmedUfcBouts:row.missingOfficialMinimumUfcBouts||0
      })),
    cachedCareerHistoryCandidates,profilesWithAmbiguousNumericIdentity,
    approvedMissingHistory:missingHistory.slice(0,30),
    approvedNoLongerEligible:blockedByEligibility.slice(0,30),
    note:'Known-fight indexing and measured-round coverage are not full historical-career certification. Legacy complete flags without explicit saved provider metadata remain unverified. Independent certification requires a full external official fight listing crosschecked bout-by-bout. No additional API calls or missing-value imputation are performed.'
  };
}
export function markdownReport(report){
 const s=report.summary;
 const labels={
   approvedFighters:'Approved fighters',stillEligibleApproved:'Approved and currently eligible',
   approvedNotCurrentlyEligible:'Approved roster members now excluded by current evidence',
   newlyEligibleNotInApproval:'Newly eligible fighters outside original approval',
   profilesWithSavedUfcHistory:'Profiles with saved UFC history',
   profilesWithoutSavedUfcHistory:'Profiles without saved UFC history',
   fullyProviderCertifiedTimelines:'Full UFC timelines with strict explicit provider completeness evidence',
   legacyTimelineCompleteClaimsWithoutRetainedProof:'Historic complete flags lacking retained provider proof (not certified)',
   sourceInventoryOfficialUfcBouts:'Official UFC athlete-site bout identities independently listed for targeted historical recovery',
   sourceInventoryMatchedSavedUfcBouts:'Officially listed bout identities already matched to saved UFC fighter histories',
   sourceInventoryMissingSavedUfcBouts:'Official UFC bouts missing from saved fighter history, regardless of current native fight-ID coverage',
   sourceInventoryCachedCandidateNumericIdentitiesMatched:'Cached source-bout candidates with matching authenticated numeric UFC fighter IDs',
   sourceInventoryCachedCandidateNumericIdentitiesConflicting:'Cached source-bout candidates with conflicting numeric fighter IDs (not auto-linkable)',
   sourceInventoryCachedCandidateNumericIdentitiesUnanchored:'Cached source-bout candidates without one verified numeric fighter-ID anchor',
   sourceInventoryCachedCandidateIdsAndOutcomesMatched:'Cached source-bout candidates matching both verified numeric fighter identity and official result',
   sourceInventorySavedResultContradictions:'Saved UFC result disagrees with independent official fighter history',
   sourceInventoryMissingBoutsLaterThanRosterLatest:'Official UFC fights later than the last-UFC activity date in the approved snapshot',
   sourceWinnerDateSearchLinked:'Official biography win/loss fights recovered using bounded UFC event-date searches',
   sourceWinnerDateSearchNotFound:'Official biography win/loss fights not found in exhausted provider event-date searches',
   sourceWinnerDateSearchManualReview:'Official biography win/loss date-search results blocked by identity/manual review',
   sourceWinnerDateSearchNonWinnerExcluded:'Official biography draws/NCs correctly excluded from winner-only search',
   sourceWinnerDateSearchRetry:'Official biography win/loss searches in provider retry cooldown',
   sourceWinnerDateSearchDateWindowsExhausted:'Official-bio UFC event-date search windows exhausted and permanently cached',
   sourceWinnerDateSearchDateWindowsPartial:'Official-bio UFC date searches with saved next-page cursor',
   sourceNonWinnerEventCardsLinked:'Official biography UFC no-contest/draw fights recovered by event-card lookup',
   sourceNonWinnerEventCardsNotFound:'Official biography UFC NC/draw not found in historic UFC event cards',
   sourceNonWinnerEventCardsManualReview:'UFC source NC/draw identity/outcome mismatches awaiting review',
   sourceNonWinnerEventCardsRetry:'UFC source NC/draw event-card queries waiting on provider retry',
   sourceConfirmedIncompleteCareerHistories:'Independent UFC source confirms missing saved historical fights',
   sourceConfirmedMinimumMissingHistoricalUfcBouts:'Minimum confirmed historical UFC fights still absent from saved approved careers',
   independentlyVerifiedFullCareerTimelines:'UFC careers independently reconciled against complete external official records',
   approvedCareersWithoutIndependentFullCareerCertification:'Approved UFC careers still awaiting independent historical completeness verification',
   providerHistoryDiscrepancyCases:'Provider history and roster chronology discrepancies requiring review',
   rosterLatestFightOneDayUtcDateShifts:'Roster latest-fight dates aligned with saved histories after one-day UTC/local normalization',
   approvedRosterLatestDatesSuperseded:'Roster last-fight dates superseded by newer saved official UFC bouts (not a missing-history claim)',
   priorProviderLatestMismatchFlagsExplainedByDayShift:'Previous provider latest-fight mismatch flags explained by UTC calendar-day normalization',
   providerMetadataExplicitlyUntruncated:'Provider timeline responses explicitly marked untruncated (not necessarily career-certified)',
   providerMetadataExplicitlyTruncated:'Provider timeline responses explicitly marked truncated',
   providerMetadataFlagUnavailable:'Provider timeline responses observed without explicit truncation flag',
   providerMetadataLegacyNotRecorded:'Earlier saved timelines without retained truncation metadata',
   profilesWithoutTimelineEvidence:'Approved fighters with no stored provider timeline evidence',
   providerTimelinesWithSavedHistoryContradictions:'Provider histories missing UFC bouts already present in saved evidence',
   providerTimelinesWithNativeIdConflicts:'Provider histories with conflicting saved UFC bout identities',
   providerTimelinesMissingLatestRosterBout:'Provider histories missing the roster-confirmed latest UFC bout',
   savedUfcHistoryRows:'Saved UFC history rows',
   uniqueNativeFightIds:'Distinct native fight IDs referenced by approved fighters',
   uniquelyIndexedNativeFightIds:'Distinct native fight IDs indexed as official UFC',
   uniqueNativeFightIdsAwaitingIndex:'Native fight IDs awaiting indexing',
   unlinkedCareerHistoryRows:'UFC history rows without native fight IDs',
   excludedFeederHistoryRowsWithCachedEventEvidence:'History rows excluded from UFC-only views on corroborated DWCS/feeder dates',
   excludedDistinctFeederNativeFightIds:'Distinct feeder fight IDs excluded from official UFC statistics',
   additionalSourceVerifiedFeederHistoryRows:'Additional feeder history entries excluded using exact UFC official-source evidence',
   manualReviewOfficialFinaleFightIds:'Missing UFC fight IDs with independently cached Finale event dates',
   sourceVerifiedOfficialFinaleFightIdsAwaitingIndex:'Missing official UFC Finale fight IDs independently confirmed from exact UFC-source evidence',
   sourceVerifiedOfficialLegacyFightIdsAwaitingIndex:'Missing older UFC fight identities corroborated by official source, but provider-native indexing remains unresolved',
   sourceVerifiedLegacyWithMatchingCachedBout:'Legacy official UFC identities with alternative cached native bout candidates (not verified indexed)',
   sourceVerifiedLegacyWithMatchingArchivedRounds:'Legacy official UFC identities with archived matching round rows (not verified native identity)',
   sourceVerifiedLegacyProviderSearchNotAttempted:'Verified legacy bouts awaiting targeted UFCalendar search',
   sourceVerifiedLegacyProviderSearchNoMatch:'Verified legacy bouts without matching provider date-search result',
   sourceVerifiedLegacyProviderSearchAlternativeIds:'Legacy bouts with contradictory provider native IDs requiring review',
   sourceVerifiedLegacyProviderSearchExactIds:'Verified legacy bouts with exact native IDs indexed via date search',
   sourceVerifiedLegacyProviderSearchAmbiguous:'Legacy bouts with ambiguous source search matches',
   sourceVerifiedLegacyProviderSearchOnRetry:'Legacy bouts waiting on provider retry after transient error',
   profilesWithAllKnownUfcBoutsIndexed:'Profiles with every currently known UFC bout indexed (not career-certified)',
   fightersWithAdditionalIndexedOfficialUfcFightsMissingFromSavedHistory:'Approved fighters with older UFC bouts already cached but absent from their career timeline',
   additionalOfficialUfcFightsRecoverableFromExistingCache:'Source-verified UFC fight IDs already cached but missing from approved fighter histories',
   fightersWithoutUniqueNumericFighterIdAnchor:'Approved fighters without unique cached numeric athlete identity (requires verification)',
   profilesWithAllKnownUfcBoutsMeasured:'Profiles with measured rounds for every currently known UFC bout',
   providerCertifiedProfilesWithAllKnownBoutsIndexed:'Provider-certified careers with all known bouts indexed',
   missingKnownFightIdsInRecentFive:'Unindexed native fight IDs in approved fighters’ latest five',
   missingKnownFightIdsInFightsSixToTen:'Unindexed native fight IDs in positions six to ten',
   missingKnownFightIdsBeyondTen:'Unindexed native fight IDs beyond the latest ten',
   missingKnownNativeIdsNotYetAttempted:'Known UFC native fight IDs never looked up individually',
   missingKnownNativeIdsOnRetryCooldown:'Known UFC native fight IDs waiting for safe retry date',
   missingKnownNativeIdsFlaggedManualReview:'Known UFC fight IDs flagged for identity/manual review',
   missingKnownNativeIdsRetryEligible:'Known UFC native fight IDs eligible for retry',
   missingKnownNativeIdsReadyForLookup:'Known UFC native fight IDs ready for a safe lookup',
   recentFiveMissingIdsReadyForLookup:'Latest-five missing UFC IDs currently ready to look up',
   sixToTenMissingIdsReadyForLookup:'Fights six-to-ten UFC IDs currently ready to look up',
   indexedFightsWithMeasuredRoundMetrics:'Indexed fights with independently matched round metrics',
   distinctIndexedFightsWithPairedSignificantStrikes:'Fights with both fighters’ significant strikes measured',
   distinctIndexedFightsWithPairedControlTime:'Fights with both fighters’ control time measured',
   distinctIndexedFightsWithPairedKnockdowns:'Fights with both fighters’ knockdowns measured',
   distinctIndexedFightsWithPairedSubmissionAttempts:'Fights with both fighters’ submission attempts measured',
   distinctIndexedFightsWithPairedTakedowns:'Fights with both fighters’ takedowns measured',
   distinctIndexedFightsWithAllFivePairedCoreMetrics:'Fights with all five two-sided core metrics measured',
   indexedNativeFightsWithoutConfirmedMeasuredRounds:'Indexed native fights without confirmed measured round values',
   profilesWithKnownFightRoundGaps:'Profiles with at least one known official fight lacking measured rounds',
   fightersWithAtLeastFiveObservedUfcFights:'Fighters with ≥5 observed UFC fights',
   fightersWithMeasuredFiveOfFive:'Fighters with measured statistics for all 5 most recent',
   fightersWithAtLeastTenObservedUfcFights:'Fighters with ≥10 observed UFC fights',
   fightersWithMeasuredTenOfTen:'Fighters with measured statistics for all 10 most recent',
   fullFightIndexSearchFightersChecked:'Approved UFC fighters fully scanned through paginated native winner-fight search (NC/draw completeness excluded)',
   fullFightIndexSearchFightersPartial:'Approved UFC fighter winner-fight search awaiting further cursor pages',
   fullFightIndexSearchFightersRetry:'Approved UFC fighter winner-fight searches awaiting retry after provider error',
   fullFightIndexSearchFightersManualReview:'Approved UFC fighter winner-fight search results needing manual identity review',
   fullFightIndexSearchDocumentedFeederRowsSkipped:'Provider numeric-history rows excluded as independently recognized DWCS or feeder events (not identity errors)',
   fullFightIndexSearchNonWinnerRowsSkipped:'Provider numeric-history rows excluded as draws, no contests or unfinished bouts (checked separately)',
   fullFightIndexSearchNumericIdentityConflicts:'Provider numeric-history rows rejected for wrong numeric fighter identity',
   fullFightIndexSearchOlderManualCasesWithoutReason:'Earlier manual-review entries without retained reason details; still need separate review',
   fullFightIndexSearchFightersBlockedBySourceMinimum:'Approved winner-fight searches exhausted despite source-confirmed missing UFC career depth',
   fullFightIndexSearchFightersNotAttempted:'Approved UFC fighters not yet searched through the full numeric fight-index',
   fullFightIndexSearchFightersWithAnyLedger:'Approved UFC fighters with persisted full fight-index search state',
   fullFightIndexSearchProviderRowsScanned:'Saved native UFC winner-fight rows scanned across approved fighters (includes repeat IDs by fighter)',
   sourceConfirmedHistoricalDeficitsUnderIndexSearch:'Independently sourced minimum-history cases prioritised by the full index search',
   approvedFullCareerIdentityChecksCompleted:'Approved full-career numeric-ID crosschecks completed',
   approvedFullCareerIdentityChecksOnRetry:'Numeric-ID crosschecks in provider retry cooldown',
   approvedFullCareerIdentityChecksRecoveredUfcBouts:'Previously missing UFC history bouts recovered by numeric-ID crosschecks',
   providerCallsLastRun:'Provider requests in last collector run',
   lastCollectorRun:'Last saved collector run'
 };
 return ['## BEFN Stage 3 — approved UFC career collection (offline)',
   'Snapshot as of '+s.asOf+', user approval as of '+s.approvedSnapshotAsOf+'.',
   '| Metric | Saved evidence |','|---|---:|',
   ...Object.entries(labels).map(([k,label])=>'| '+label+' | '+String(s[k]??'unknown')+' |'),
   '', 'Data only counts confirmed archived values; a blank/missing statistic is not zero.',
   'This audit makes no UFCalendar API requests and does not publish profiles.'
 ].join('\n')+'\n';
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const r=auditApprovedStage3(
   read('data/ufc-36-month-roster-approval.json'),
   read('data/ufc-36-month-candidates.json'),
   read('data/ufcalendar-rich-progress.json'),
   read('data/ufcalendar-fighter-research.json'),
   read('data/ufc-research-archive.json'),
   read('data/ufc-feeder-bout-evidence.json'),
   read('data/ufc-official-finale-recovery.json'),
   read('data/ufc-official-legacy-evidence.json'),
   read('data/ufc-independent-full-career-verification.json'),
   read('data/ufc-official-career-bout-inventory.json'),
   read('data/ufc-approved-cohort-frozen-census-20261114.json'));
 const qa=path.join(root,'qa');fs.mkdirSync(qa,{recursive:true});
 fs.writeFileSync(path.join(qa,'ufc-36-month-stage3-progress.json'),JSON.stringify(r,null,2)+'\n');
 fs.writeFileSync(path.join(qa,'ufc-36-month-stage3-progress.md'),markdownReport(r));
 if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,markdownReport(r));
 console.log('BEFN_STAGE3_PROGRESS='+JSON.stringify(r.summary));
}
