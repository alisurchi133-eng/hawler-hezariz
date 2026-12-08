import * as appSDK from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import * as authSDK from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import * as databaseSDK from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js';
const config={apiKey:'AIzaSyCdj2s2WbMqxE9ncWm3iO3irFrErLiiG7Y',authDomain:'hawler-hezariz-ea338.firebaseapp.com',projectId:'hawler-hezariz-ea338',databaseURL:'https://hawler-hezariz-ea338-default-rtdb.europe-west1.firebasedatabase.app'};
const app=appSDK.getApps().some(a=>a.name==='[DEFAULT]')?appSDK.getApp():appSDK.initializeApp(config);
const auth=authSDK.getAuth(app);
const db=databaseSDK.getDatabase(app);
export {app,auth,db,authSDK,databaseSDK};
