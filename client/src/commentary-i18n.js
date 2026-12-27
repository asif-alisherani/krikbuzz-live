/** Translate only exact, fixed commentary templates; preserve unrecognised/legacy text. */
export function localizeCommentary(text,language){
 if(language!=='hi'||typeof text!=='string')return text;
 const leads=[['Here is the delivery: ','यह रही गेंद: '],['The call: ','फ़ैसला: '],['From that ball: ','उस गेंद का परिणाम: '],['The outcome: ','परिणाम: '],['Here is what happened: ','यह हुआ: ']];
 const ends=[[' That is the result.',' यह परिणाम है।'],[' That is the call.',' यही फ़ैसला है।'],[' That is the outcome of the delivery.',' यह गेंद का परिणाम है।']];
 let source=text,lead='',ending='';const l=leads.find(([en])=>source.startsWith(en));if(l){lead=l[1];source=source.slice(l[0].length)}const e=ends.find(([en])=>source.endsWith(en));if(e){ending=e[1];source=source.slice(0,-e[0].length)}
 const fixed={'Wicket! The batter is dismissed.':'विकेट! बल्लेबाज़ आउट हुआ।','A wicket falls on this delivery.':'इस गेंद पर विकेट गिरा।','Dot ball: no runs scored.':'डॉट गेंद: कोई रन नहीं बना।','No runs from that delivery.':'उस गेंद पर कोई रन नहीं बना।','Wicket.':'विकेट।','Dot ball.':'डॉट गेंद।'};
 let body=Object.hasOwn(fixed,source)?fixed[source]:null,m;
 if(!body&&(m=/^Wide: (\d+) extra runs?\.$/.exec(source)))body=`वाइड: ${m[1]} अतिरिक्त रन।`;
 if(!body&&(m=/^The bowling side concedes (\d+) wides?\.$/.exec(source)))body=`गेंदबाज़ी पक्ष ने ${m[1]} वाइड दिए।`;
 if(!body&&(m=/^No-ball: (\d+) extra runs? and (\d+) off the bat\.$/.exec(source)))body=`नो-बॉल: ${m[1]} अतिरिक्त रन और बल्ले से ${m[2]} रन।`;
 if(!body&&(m=/^(\d+) off the bat, plus (\d+) no-ball extras?\.$/.exec(source)))body=`बल्ले से ${m[1]} रन और नो-बॉल पर ${m[2]} अतिरिक्त रन।`;
 if(!body&&(m=/^(\d+) runs? scored off the bat\.$/.exec(source)))body=`बल्ले से ${m[1]} रन बने।`;
 if(!body&&(m=/^The batter scores (\d+) runs?\.$/.exec(source)))body=`बल्लेबाज़ ने ${m[1]} रन बनाए।`;
 if(!body&&(m=/^Wide, (\d+) extra runs?\.$/.exec(source)))body=`वाइड, ${m[1]} अतिरिक्त रन।`;
 if(!body&&(m=/^No-ball, (\d+) total runs?\.$/.exec(source)))body=`नो-बॉल, कुल ${m[1]} रन।`;
 if(!body&&(m=/^(\d+) runs?\.$/.exec(source)))body=`${m[1]} रन।`;
 return body?lead+body+ending:text;
}
