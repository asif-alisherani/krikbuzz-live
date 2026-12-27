/** Translate only simulator-owned, exact result templates. Never infer an unrecorded winner or margin. */
export function localizeRecordedResult(text,language){
 if(language!=='hi'||typeof text!=='string')return text;
 if(text==='Match tied')return 'मैच बराबर रहा';
 const match=/^(.+) won by (\d+) (runs?|wickets?)$/.exec(text);
 if(!match){const winner=/^(.+) won$/.exec(text);return winner?`${winner[1]} जीती`:text;}
 return `${match[1]} ${match[2]} ${match[3].startsWith('wicket')?'विकेट':'रन'} से जीती`;
}
