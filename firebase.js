import {
    initializeApp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";

import {
    getAuth,
    signInAnonymously
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

import {
    getDatabase,
    ref,
    set,
    get,
    onValue,
    runTransaction,
    push,
    query,
    limitToLast,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";

const firebaseConfig = {
    apiKey: "AIzaSyDt0LbwbsaF6b7b1A-9JKtcyHEsObGI9qU",
    authDomain: "minegame-ca365.firebaseapp.com",
    databaseURL: "https://minegame-ca365-default-rtdb.asia-southeast1.firebasedatabase.app",
    projectId: "minegame-ca365",
    storageBucket: "minegame-ca365.firebasestorage.app",
    messagingSenderId: "472584270933",
    appId: "1:472584270933:web:dc2d316157beabecb2d0dc"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);

async function connectFirebase() {
    await auth.authStateReady();

    if (!auth.currentUser) {
        await signInAnonymously(auth);
    }

    return auth.currentUser.uid;
}

export {
    app,
    auth,
    db,
    ref,
    set,
    get,
    onValue,
    runTransaction,
    push,
    query,
    limitToLast,
    serverTimestamp,
    connectFirebase
};