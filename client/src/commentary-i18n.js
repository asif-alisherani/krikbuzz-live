/** Translate only exact, fixed commentary templates; preserve unrecognised/legacy text. */
export function localizeCommentary(text,language){
 if(language!=='hi'||typeof text!=='string')return text;
 // The server appends names and the committed score after AI chooses the wording.
 const score=/ Score: (\d+)\/(\d+) after (\d+\.\d) overs\.$/.exec(text);
 const core=score?text.slice(0,-score[0].length):text;
 const participants=/^([^:|\r\n]+) to ([^:|\r\n]+): (.+)$/.exec(core);
 if(score||participants){const phrase=participants?participants[3]:core;const translated=localizeCommentary(phrase,language);if(translated===phrase)return text;return (participants?`${participants[1]} की गेंद, ${participants[2]}: `:'')+translated+(score?` स्कोर: ${score[1]}/${score[2]}, ${score[3]} ओवर के बाद।`:'');}
 const leads=[['Here is the delivery: ','यह रही गेंद: '],['The call: ','फ़ैसला: '],['From that ball: ','उस गेंद का परिणाम: '],['The outcome: ','परिणाम: '],['Here is what happened: ','यह हुआ: ']];
 const ends=[[' That is the result.',' यह परिणाम है।'],[' That is the call.',' यही फ़ैसला है।'],[' That is the outcome of the delivery.',' यह गेंद का परिणाम है।']];
 let source=text,lead='',ending='';const l=leads.find(([en])=>source.startsWith(en));if(l){lead=l[1];source=source.slice(l[0].length)}const e=ends.find(([en])=>source.endsWith(en));if(e){ending=e[1];source=source.slice(0,-e[0].length)}
 const fixed={'Wicket! The batter is dismissed.':'विकेट! बल्लेबाज़ आउट हुआ।','A wicket falls on this delivery.':'इस गेंद पर विकेट गिरा।','Dot ball: no runs scored.':'डॉट गेंद: कोई रन नहीं बना।','No runs from that delivery.':'उस गेंद पर कोई रन नहीं बना।','Wicket.':'विकेट।','Dot ball.':'डॉट गेंद।'};
 Object.assign(fixed,{"Dot ball! Nothing added to the total.":"डॉट गेंद! स्कोर में कोई बदलाव नहीं।","No run! The bowler keeps the score unchanged.":"कोई रन नहीं! गेंदबाज़ ने स्कोर नहीं बढ़ने दिया।","A single! One run added off the bat.":"एक रन! बल्ले से एक रन जुड़ा।","One run to the batter.":"बल्लेबाज़ को एक रन।","Two runs! The batting total moves on.":"दो रन! बल्लेबाज़ी का स्कोर आगे बढ़ा।","A couple of runs off the bat.":"बल्ले से दो रन।","Three runs added off the bat.":"बल्ले से तीन रन जुड़े।","The batter picks up three runs.":"बल्लेबाज़ ने तीन रन बनाए।","Four runs! A valuable addition to the total.":"चार रन! स्कोर में अहम इज़ाफ़ा।","Four off the bat! The score moves on.":"बल्ले से चार रन! स्कोर आगे बढ़ा।","Six runs! A big addition to the total.":"छह रन! स्कोर में बड़ी बढ़त।","Six off the bat! The batting side adds six.":"बल्ले से छह रन! बल्लेबाज़ी पक्ष को छह रन।","Bowled! The batter is out.":"बोल्ड! बल्लेबाज़ आउट है।","Wicket! Bowled! The bowling side strikes.":"विकेट! बोल्ड! गेंदबाज़ी पक्ष को सफलता।","Caught! The batter is out.":"कैच आउट! बल्लेबाज़ आउट है।","Wicket! Caught! The bowling side strikes.":"विकेट! कैच आउट! गेंदबाज़ी पक्ष को सफलता।","LBW! The batter is out.":"एलबीडब्ल्यू! बल्लेबाज़ आउट है।","Wicket! LBW! The bowling side strikes.":"विकेट! एलबीडब्ल्यू! गेंदबाज़ी पक्ष को सफलता।","Stumped! The batter is out.":"स्टंप आउट! बल्लेबाज़ आउट है।","Wicket! Stumped! The bowling side strikes.":"विकेट! स्टंप आउट! गेंदबाज़ी पक्ष को सफलता।"});
 let body=Object.hasOwn(fixed,source)?fixed[source]:null,m;
 if(!body&&(m=/^Wide ball! (\d+) extra runs? added\.$/.exec(source)))body=`वाइड गेंद! ${m[1]} अतिरिक्त रन जुड़े।`;
 if(!body&&(m=/^The bowling side gives away (\d+) wides?\.$/.exec(source)))body=`गेंदबाज़ी पक्ष ने ${m[1]} वाइड दिए।`;
 if(!body&&(m=/^No-ball! (\d+) extra runs? plus (\d+) off the bat\.$/.exec(source)))body=`नो-बॉल! ${m[1]} अतिरिक्त रन और बल्ले से ${m[2]} रन।`;
 if(!body&&(m=/^An illegal delivery: (\d+) off the bat and (\d+) no-ball extras?\.$/.exec(source)))body=`अवैध गेंद: बल्ले से ${m[1]} रन और ${m[2]} नो-बॉल अतिरिक्त रन।`;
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
