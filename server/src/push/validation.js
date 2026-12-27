/** Allow only well-known browser push providers; never send to arbitrary user URLs. */
export function validPushEndpoint(value){
 if(typeof value!=='string'||value.length>2048)return false;
 try{const u=new URL(value),h=u.hostname.toLowerCase();return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.hash&&u.pathname.length>1&&(h==='fcm.googleapis.com'||h==='updates.push.services.mozilla.com'||h==='web.push.apple.com'||h.endsWith('.push.apple.com')||h.endsWith('.notify.windows.com'))}catch{return false}
}
function decode(value,length){if(typeof value!=='string'||!/^[A-Za-z0-9_-]+$/.test(value))return null;const b=Buffer.from(value,'base64url');return b.length===length&&b.toString('base64url')===value?b:null}
export function validPushSubscription(value){if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!['endpoint','keys','expirationTime'].includes(k))||!validPushEndpoint(value.endpoint))return false;const k=value.keys;if(!k||typeof k!=='object'||Object.keys(k).some(x=>!['p256dh','auth'].includes(x)))return false;const key=decode(k.p256dh,65);if(!key||key[0]!==4||!decode(k.auth,16))return false;return value.expirationTime==null||(Number.isSafeInteger(value.expirationTime)&&value.expirationTime>Date.now()&&value.expirationTime<=8640000000000000)}
