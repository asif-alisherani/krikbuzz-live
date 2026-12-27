/** Locale-specific native constraint-validation messages without disabling browser validation. */
export function hindiValidationMessage(el){
 const v=el.validity;if(!v)return '';
 if(v.valueMissing)return el.type==='checkbox'||el.type==='radio'?'आगे बढ़ने के लिए यह विकल्प चुनें।':'कृपया यह फ़ील्ड भरें।';
 if(v.typeMismatch)return el.type==='email'?'कृपया मान्य ईमेल पता दर्ज करें।':el.type==='url'?'कृपया मान्य URL दर्ज करें।':'कृपया मान्य जानकारी दर्ज करें।';
 if(v.tooShort)return `कम से कम ${el.minLength} अक्षर दर्ज करें।`;
 if(v.tooLong)return `अधिकतम ${el.maxLength} अक्षर दर्ज करें।`;
 if(v.rangeUnderflow)return `मान ${el.min} या उससे अधिक होना चाहिए।`;
 if(v.rangeOverflow)return `मान ${el.max} या उससे कम होना चाहिए।`;
 if(v.stepMismatch)return 'कृपया मान्य चरण में संख्या दर्ज करें।';
 if(v.badInput)return 'कृपया मान्य संख्या या तारीख दर्ज करें।';
 if(v.patternMismatch)return 'कृपया अनुरोधित प्रारूप में जानकारी दर्ज करें।';
 return '';
}
/** Restore only custom messages installed here; leave application-owned messages untouched. */
export function installHindiValidation(doc){
 const owned=new Map();
 const clear=el=>{if(owned.has(el)){if(el.validationMessage===owned.get(el))el.setCustomValidity('');owned.delete(el)}};
 const invalid=event=>{const el=event.target;if(typeof el?.setCustomValidity!=='function')return;clear(el);if(el.validity?.customError)return;const message=hindiValidationMessage(el);if(message){el.setCustomValidity(message);owned.set(el,message)}};
 const change=event=>clear(event.target);
 doc.addEventListener('invalid',invalid,true);doc.addEventListener('input',change,true);doc.addEventListener('change',change,true);
 return ()=>{doc.removeEventListener('invalid',invalid,true);doc.removeEventListener('input',change,true);doc.removeEventListener('change',change,true);for(const el of owned.keys())clear(el)};
}
