/** Translate only exact app-generated templates. Unknown text is returned unchanged. */
export function localizeDynamicMessage(text,language){
 if(language!=='hi'||typeof text!=='string')return text;
 let m=/^Prediction submitted: (0-5|6-10|11\+) runs\.$/.exec(text);
 if(m)return `अनुमान भेजा गया: ${m[1]} रन।`;
 m=/^Too many (questions|attempts|follow changes)\. Try again in (\d+) seconds\.$/.exec(text);
 if(m){const kind={questions:'सवाल',attempts:'प्रयास', 'follow changes':'फ़ॉलो बदलने के प्रयास'}[m[1]];return `बहुत अधिक ${kind}। ${m[2]} सेकंड बाद फिर प्रयास करें।`}
 return text;
}
