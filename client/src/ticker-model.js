/** Presentation of the already received demo snapshot; never extrapolate a score. */
export function tickerModel(match,connection,offlineSnapshot,status,language='en'){
 if(!match)return {label:status==='loading'?'Loading match': 'Match unavailable',score:null,teams:null};
 const teams=`${match.teamA?.shortName||match.teamA?.short_name||match.teamA?.name||(language==='hi'?'टीम A':'Team A')} ${language==='hi'?'बनाम':'vs'} ${match.teamB?.shortName||match.teamB?.short_name||match.teamB?.name||(language==='hi'?'टीम B':'Team B')}`;
 const label=offlineSnapshot?'Saved snapshot':connection==='reconnecting'?'Reconnecting':connection!=='live'?'Connection unavailable':match.transitioning?'Updating innings':match.status==='LIVE'?'Live simulation':(match.status||'Match').toLowerCase();
 const s=match.score,valid=s&&Number.isSafeInteger(s.runs)&&s.runs>=0&&Number.isSafeInteger(s.wickets)&&s.wickets>=0&&Number.isSafeInteger(s.legal_balls)&&s.legal_balls>=0;
 const score=match.transitioning?null:valid?`${s.runs}/${s.wickets} · ${Math.floor(s.legal_balls/6)}.${s.legal_balls%6} ${language==='hi'?'ओवर':'overs'}`:null;
 return {label,teams,score};
}
