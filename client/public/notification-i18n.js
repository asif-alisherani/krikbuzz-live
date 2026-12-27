/* Shared by the service worker and its tests. Payloads are intentionally generic. */
self.krikbuzzNotificationText=function(data,language){
 data=data&&typeof data==='object'?data:{};
 const english={PUSH_WICKET_REQUESTED:['Wicket! 🏏','A wicket has fallen in the live demo match.'],PUSH_RESULT_REQUESTED:['Match complete 🏏','A simulated match has finished. Open Krikbuzz Live for the result.'],PUSH_PREDICTION_REQUESTED:['Prediction open 🏏','A prediction is open in the simulated match. Visit the app to make your pick.']};
 const hindi={PUSH_WICKET_REQUESTED:['विकेट! 🏏','लाइव डेमो मैच में एक विकेट गिरा है।'],PUSH_RESULT_REQUESTED:['मैच पूरा हुआ 🏏','एक सिम्युलेटेड मैच समाप्त हुआ। परिणाम देखने के लिए क्रिकबज़ लाइव खोलें।'],PUSH_PREDICTION_REQUESTED:['अनुमान शुरू 🏏','सिम्युलेटेड मैच में अनुमान लगाने का मौका है। अपना अनुमान लगाने के लिए ऐप खोलें।']};
 // Older queued pushes have no type. Recognize only our exact fixed titles.
 const legacy={'Wicket! 🏏':'PUSH_WICKET_REQUESTED','Match complete 🏏':'PUSH_RESULT_REQUESTED','Prediction open 🏏':'PUSH_PREDICTION_REQUESTED'};
 const type=Object.hasOwn(english,data.type)?data.type:legacy[data.title];
 const text=(language==='hi'?hindi:english)[type];
 if(text)return {title:text[0],body:text[1],lang:language==='hi'?'hi':'en'};
 return language==='hi'?{title:'क्रिकबज़ लाइव',body:'मैच की नई जानकारी उपलब्ध है।',lang:'hi'}:{title:typeof data.title==='string'?data.title:'Krikbuzz Live',body:typeof data.body==='string'?data.body:'Match update available.',lang:'en'};
};
