import { initializeApp } from
"https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";

import { getAuth, signInAnonymously } from
"https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

import {
    getDatabase, ref, set, get,
    onValue, runTransaction,
    push, query, limitToLast, serverTimestamp
} from
"https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";


// Firebase設定
const firebaseConfig = {
    apiKey: "AIzaSyAJsAQ7swgRhjhQxNx8qtVdoTqbMZ9tTQc",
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

const $ = id => document.getElementById(id);


// ゲーム用変数
let uid;
let roomId;
let gameRef;
let state;
let selectedMines = [];
let explosionTimer;
let busy = false;


// チャット用変数
let chatRef;
let stopChat;
let chatBusy = false;
let lastChatTime = 0;
let muted = false;
let chatHistory = [];


$("create").disabled = true;
$("join").disabled = true;


// 匿名ログイン
try {

    await auth.authStateReady();

    if (!auth.currentUser) {
        await signInAnonymously(auth);
    }

    uid = auth.currentUser.uid;

    $("lobbyMessage").textContent = "接続完了！";

    $("create").disabled = false;
    $("join").disabled = false;

} catch (error) {

    $("lobbyMessage").textContent = error.message;

}


// 初期ゲームデータ
function initialState(mineUid, moveUid = "", round = 1) {

    return {
        mineUid,
        moveUid,

        playerX: 3,
        playerY: 0,

        stamina: 4,
        mines: [],
        moved: false,

        turn: 1,
        round: round,

        phase: moveUid ? "mine" : "waiting",

        winner: "",

        mineVote: "",
        moveVote: "",

        voteMismatch: false,
        voteVersion: 0
    };

}


// ルーム作成
$("create").onclick = async () => {

    if (busy) return;

    busy = true;

    try {

        roomId = String(
            Math.floor(100000 + Math.random() * 900000)
        );

        await set(
            ref(db, `rooms/${roomId}/members/${uid}`),
            true
        );

        gameRef = ref(db, `rooms/${roomId}/game`);

        const result = await runTransaction(

            gameRef,

            current => {

                if (current !== null) return;

                return initialState(uid);

            },

            { applyLocally: false }

        );

        if (!result.committed) {

            throw new Error(
                "ルーム番号が重複しました。再作成してください。"
            );

        }

        startRoom();

    } catch (error) {

        $("lobbyMessage").textContent = error.message;

    } finally {

        busy = false;

    }

};


// ルーム参加
$("join").onclick = async () => {

    if (busy) return;

    roomId = $("roomInput").value.trim();

    if (!/^\d{6}$/.test(roomId)) {

        $("lobbyMessage").textContent =
            "6桁の番号を入力してください";

        return;

    }

    busy = true;

    try {

        await set(
            ref(db, `rooms/${roomId}/members/${uid}`),
            true
        );

        gameRef = ref(db, `rooms/${roomId}/game`);

        const snapshot = await get(gameRef);

        if (!snapshot.exists()) {

            throw new Error("ルームが存在しません");

        }

        const result = await runTransaction(

            gameRef,

            s => {

                if (!s) s = snapshot.val();

                if (s.mineUid === uid ||
                    s.moveUid === uid) {

                    return s;

                }

                if (s.moveUid) return;

                s.moveUid = uid;
                s.phase = "mine";

                return s;

            },

            { applyLocally: false }

        );

        if (!result.committed) {

            throw new Error("ルームは満員です");

        }

        startRoom();

    } catch (error) {

        $("lobbyMessage").textContent = error.message;

    } finally {

        busy = false;

    }

};


// ゲーム画面へ
function startRoom() {

    $("lobby").hidden = true;
    $("game").hidden = false;

    $("roomInfo").textContent =
        "ROOM : " + roomId;

    onValue(gameRef, snapshot => {

        const next = snapshot.val();

        if (!next) return;

        if (!state ||
            state.turn !== next.turn ||
            state.round !== next.round ||
            state.phase !== next.phase ||
            state.mineUid !== next.mineUid) {

            selectedMines = [];

        }

        state = next;

        render();
        handleExplosion();

        if (!chatRef) {
            startChat();
        }

    }, error => {

        $("message").textContent = error.message;

    });

}


// 自分の役割
function isMineSide() {

    return state && state.mineUid === uid;

}

function isMoveSide() {

    return state && state.moveUid === uid;

}


// 盤面描画
function render() {

    if (!state) return;

    const board = $("board");

    board.innerHTML = "";

    const mines = state.mines || [];

    $("role").textContent = isMineSide()
        ? "あなたは地雷側 💣"
        : "あなたは移動側 🏃";

    $("turn").textContent = "TURN " + state.turn;

    $("message").textContent = "";
    $("rematchMessage").textContent = "";


    for (let y = 9; y >= 0; y--) {

        for (let x = 0; x < 8; x++) {

            const cell = document.createElement("div");

            cell.className = "cell";


            // 座標表示
            const column = String.fromCharCode(65 + x);

            cell.title =
                column + (y === 0 ? "S" : y === 9 ? "G" : y);


            if (y === 0) {
                cell.classList.add("start");
            }

            if (y === 9) {
                cell.classList.add("goal");
            }


            const actualMine = mines.some(
                m => m.x === x && m.y === y
            );

            const selected = selectedMines.some(
                m => m.x === x && m.y === y
            );


            const visibleMine =

                (isMineSide() && actualMine) ||

                (isMineSide() && selected) ||

                (actualMine &&
                    state.phase === "explosion") ||

                (actualMine &&
                    state.phase === "over");


            if (visibleMine) {

                cell.classList.add("mine");
                cell.textContent = "💣";

            }


            if (actualMine &&
                state.phase === "explosion") {

                cell.classList.add("explosion");
                cell.textContent = "💥";

            }


            if (x === state.playerX &&
                y === state.playerY) {

                cell.classList.add("player");
                cell.textContent = "●";

                if (actualMine &&
                    (state.phase === "explosion" ||
                     state.phase === "over")) {

                    cell.textContent = "💥";
                    cell.classList.add("explosion");

                }

            }


            if (isMoveSide() &&
                state.phase === "move" &&
                canMove(state, x, y)) {

                cell.classList.add("movable");

            }


            cell.onclick = () => clickCell(x, y);

            board.appendChild(cell);

        }

    }


    // 地雷設置ボタン
    $("confirm").hidden =
        !isMineSide() || state.phase !== "mine";

    $("confirm").disabled =
        selectedMines.length !== 2;


    // ターン終了ボタン
    $("end").hidden =
        !isMoveSide() || state.phase !== "move";

    $("end").disabled = !state.moved;


    // 再戦ボタン
    $("restart").hidden =
        state.phase !== "over";

    $("swap").hidden =
        state.phase !== "over";


    const myVote = isMineSide()
        ? state.mineVote
        : state.moveVote;

    $("restart").disabled = Boolean(myVote);
    $("swap").disabled = Boolean(myVote);


    // 参加待ち
    if (state.phase === "waiting") {

        $("phase").textContent =
            "友達の参加待ち";

        $("status").textContent =
            "ルーム番号を友達に教えてください";

    }


    // 地雷設置
    else if (state.phase === "mine") {

        $("phase").textContent = isMineSide()
            ? "地雷を2個設置してください"
            : "相手が地雷を設置中...";

        $("status").textContent = isMineSide()
            ? selectedMines.length + " / 2"
            : "待機中";

    }


    // 移動
    else if (state.phase === "move") {

        $("phase").textContent = isMoveSide()
            ? "あなたの移動ターン"
            : "相手が移動中...";

        $("status").textContent =
            "スタミナ：" +
            (state.stamina / 2).toFixed(1);

    }


    // 爆発
    else if (state.phase === "explosion") {

        $("phase").textContent =
            "💥 地雷爆発！";

        $("status").textContent = "";

    }


    // ゲーム終了
    else if (state.phase === "over") {

        $("phase").textContent = "GAME OVER";

        $("status").textContent = "";

        $("message").textContent =
            state.winner === uid
                ? "🏆 あなたの勝利！"
                : "あなたの敗北...";

        showRematchStatus();

    }

}


// 再戦の選択状況
function showRematchStatus() {

    const myVote = isMineSide()
        ? state.mineVote
        : state.moveVote;

    const enemyVote = isMineSide()
        ? state.moveVote
        : state.mineVote;


    if (myVote) {

        const choice = myVote === "same"
            ? "もう一回"
            : "役割交代";

        $("rematchMessage").textContent =
            "あなたの選択：" + choice +
            " ／ 相手の選択待ち...";

    }

    else if (state.voteMismatch) {

        $("rematchMessage").textContent =
            "選択が一致しませんでした。もう一度選んでください。";

    }

    else if (enemyVote) {

        $("rematchMessage").textContent =
            "相手は選択済みです。選択してください。";

    }

    else {

        $("rematchMessage").textContent =
            "再戦方法を選択してください";

    }

}


// 移動判定
function canMove(s, x, y) {

    if (x < 0 || x > 7 || y < 0 || y > 9) {

        return false;

    }

    const dx = Math.abs(x - s.playerX);
    const dy = Math.abs(y - s.playerY);

    if (dx + dy !== 1) return false;

    const cost = dy === 1 ? 2 : 1;

    return s.stamina >= cost;

}


// 通信処理
async function changeGame(update) {

    if (busy) return;

    busy = true;

    try {

        await runTransaction(
            gameRef,
            update,
            { applyLocally: false }
        );

    } catch (error) {

        $("message").textContent = error.message;

    } finally {

        busy = false;

    }

}


// ターン終了処理
function finishTurn(s) {

    // 終了地点だけ地雷判定
    const hit = (s.mines || []).some(
        m => m.x === s.playerX &&
             m.y === s.playerY
    );

    if (hit) {

        s.phase = "over";
        s.winner = s.mineUid;

    } else {

        s.phase = "explosion";

    }

    return s;

}


// マスをクリック
function clickCell(x, y) {

    if (!state || busy) return;


    // 地雷側
    if (state.phase === "mine" && isMineSide()) {

        if (y === 0 || y === 9) return;

        if (x === state.playerX &&
            y === state.playerY) return;


        const index = selectedMines.findIndex(

            m => m.x === x && m.y === y

        );

        if (index !== -1) {

            selectedMines.splice(index, 1);

        }

        else if (selectedMines.length < 2) {

            selectedMines.push({ x, y });

        }

        render();

    }


    // 移動側
    else if (state.phase === "move" && isMoveSide()) {

        const expectedTurn = state.turn;
        const expectedRound = state.round;

        changeGame(s => {

            if (!s ||
                s.phase !== "move" ||
                s.moveUid !== uid ||
                s.turn !== expectedTurn ||
                s.round !== expectedRound ||
                !canMove(s, x, y)) return;


            const cost =
                y !== s.playerY ? 2 : 1;

            s.stamina -= cost;

            s.playerX = x;
            s.playerY = y;

            s.moved = true;


            // ゴール到達
            if (y === 9) {

                s.phase = "over";
                s.winner = s.moveUid;

            }


            // スタミナ切れ
            else if (s.stamina === 0) {

                return finishTurn(s);

            }

            return s;

        });

    }

}


// 地雷設置完了
$("confirm").onclick = () => {

    if (!state || selectedMines.length !== 2) return;

    const mines = selectedMines.map(
        m => ({ ...m })
    );

    const expectedTurn = state.turn;
    const expectedRound = state.round;

    changeGame(s => {

        if (!s ||
            s.mineUid !== uid ||
            s.phase !== "mine" ||
            s.turn !== expectedTurn ||
            s.round !== expectedRound) return;


        s.mines = mines;

        s.phase = "move";

        s.stamina = 4;
        s.moved = false;

        return s;

    });

};


// ターン終了ボタン
$("end").onclick = () => {

    if (!state) return;

    const expectedTurn = state.turn;
    const expectedRound = state.round;

    changeGame(s => {

        if (!s ||
            s.moveUid !== uid ||
            s.phase !== "move" ||
            s.turn !== expectedTurn ||
            s.round !== expectedRound ||
            !s.moved) return;


        return finishTurn(s);

    });

};


// 爆発後の処理
function handleExplosion() {

    clearTimeout(explosionTimer);

    if (state.phase !== "explosion") return;

    const expectedTurn = state.turn;
    const expectedRound = state.round;

    explosionTimer = setTimeout(async () => {

        try {

            await runTransaction(gameRef, s => {

                if (!s ||
                    s.phase !== "explosion" ||
                    s.turn !== expectedTurn ||
                    s.round !== expectedRound) return;


                s.mines = [];

                s.stamina = 4;
                s.moved = false;

                s.turn++;

                s.phase = "mine";

                return s;

            }, { applyLocally: false });

        } catch (error) {

            $("message").textContent =
                error.message;

        }

    }, 1500);

}


// 再戦方法を投票
function voteRematch(choice) {

    if (!state || state.phase !== "over") return;

    const expectedRound = state.round;
    const expectedVersion = state.voteVersion || 0;

    changeGame(s => {

        if (!s ||
            s.phase !== "over" ||
            s.round !== expectedRound ||
            (s.voteVersion || 0) !== expectedVersion) {

            return;

        }


        // 地雷側の投票
        if (s.mineUid === uid) {

            if (s.mineVote) return;

            s.mineVote = choice;

        }


        // 移動側の投票
        else if (s.moveUid === uid) {

            if (s.moveVote) return;

            s.moveVote = choice;

        }

        else {

            return;

        }


        s.voteMismatch = false;


        // 両方が投票
        if (s.mineVote && s.moveVote) {


            // 両方が「もう一回」
            if (s.mineVote === "same" &&
                s.moveVote === "same") {

                return initialState(
                    s.mineUid,
                    s.moveUid,
                    s.round + 1
                );

            }


            // 両方が「役割交代」
            if (s.mineVote === "swap" &&
                s.moveVote === "swap") {

                return initialState(
                    s.moveUid,
                    s.mineUid,
                    s.round + 1
                );

            }


            // 意見が一致しない場合
            s.mineVote = "";
            s.moveVote = "";

            s.voteMismatch = true;

            s.voteVersion =
                (s.voteVersion || 0) + 1;

        }

        return s;

    });

}


// もう一回ボタン
$("restart").onclick = () => {

    voteRematch("same");

};


// 役割交代ボタン
$("swap").onclick = () => {

    voteRematch("swap");

};


// ========================================
// リアルタイムチャット
// ========================================


// URL判定
function containsURL(text) {

    if (typeof text !== "string") return true;

    const normalized = text
        .normalize("NFKC")
        .toLowerCase()
        .replace(/[\u200B-\u200D\uFEFF]/g, "");

    const urlPattern =
        /(?:https?|ftp)\s*:|www\s*\.|(?:[\p{L}\p{N}-]+\.)+(?:com|net|org|jp|io|gg|xyz|info|me|co|app|dev|tv|ly|link|site|online|click|ru|cn|uk|ai)\b/iu;

    return urlPattern.test(normalized);

}


// チャット開始
function startChat() {

    if (stopChat) {
        stopChat();
    }

    chatRef = ref(db, `rooms/${roomId}/chat`);

    chatHistory = [];

    $("chatMessages").innerHTML = "";

    $("chatStatus").textContent =
        "相手と自由に会話できます";

    const chatQuery = query(
        chatRef,
        limitToLast(50)
    );

    stopChat = onValue(chatQuery, snapshot => {

        chatHistory = [];

        snapshot.forEach(child => {

            const data = child.val();

            if (data) {
                chatHistory.push(data);
            }

        });

        renderChat();

    }, error => {

        chatError(
            "チャット接続エラー：" + error.message
        );

    });

}


// チャット描画
function renderChat() {

    const chatMessages = $("chatMessages");

    chatMessages.innerHTML = "";


    // ミュート中の表示
    if (muted) {

        const notice = document.createElement("div");

        notice.className = "muted-notice";

        notice.textContent =
            "相手のチャットを非表示にしています";

        chatMessages.appendChild(notice);

    }


    chatHistory.forEach(data => {


        // 相手のメッセージを非表示
        if (muted && data.uid !== uid) return;


        // URLを含むメッセージを非表示
        if (containsURL(data.text)) return;


        const message = document.createElement("div");

        message.className = "chat-message";


        // 役割ごとの色分け
        if (data.role === "地雷側") {

            message.classList.add("mine-side");

        } else {

            message.classList.add("move-side");

        }


        // 自分のメッセージ
        if (data.uid === uid) {

            message.classList.add("my-message");

        }


        // 名前
        const name = document.createElement("div");

        name.className = "chat-name";

        name.textContent =
            data.role +
            (data.uid === uid ? "（自分）" : "");


        // メッセージ本文
        const text = document.createElement("div");

        text.className = "chat-text";

        text.textContent = data.text;


        message.appendChild(name);
        message.appendChild(text);

        chatMessages.appendChild(message);

    });


    // 最新メッセージまでスクロール
    chatMessages.scrollTop =
        chatMessages.scrollHeight;

}


// ミュート切り替え
$("muteButton").onclick = () => {

    muted = !muted;

    const button = $("muteButton");

    if (muted) {

        button.textContent = "🔇 ミュート解除";

        button.classList.add("muted");

    } else {

        button.textContent = "🔊 ミュート";

        button.classList.remove("muted");

    }

    renderChat();

};


// エラーメッセージ
function chatError(message) {

    $("chatStatus").textContent = message;

    $("chatStatus").classList.add("error");

}


// メッセージ送信
async function sendChat() {

    if (!state || !chatRef || chatBusy) return;

    if (!isMineSide() && !isMoveSide()) return;

    const input = $("chatInput");

    const text = input.value.trim();

    if (!text) return;


    // 文字数制限
    if (text.length > 100) {

        chatError(
            "100文字以内で入力してください"
        );

        return;

    }


    // URL禁止
    if (containsURL(text)) {

        chatError(
            "URLを含むメッセージは送信できません"
        );

        return;

    }


    // 連続送信制限
    if (Date.now() - lastChatTime < 1000) {

        chatError(
            "少し待ってから送信してください"
        );

        return;

    }


    chatBusy = true;

    $("chatSend").disabled = true;

    try {

        await push(chatRef, {

            uid: uid,

            role: isMineSide()
                ? "地雷側"
                : "移動側",

            text: text,

            time: serverTimestamp()

        });

        lastChatTime = Date.now();

        if (input.value.trim() === text) {

            input.value = "";

        }

        $("chatStatus").textContent = "";

        $("chatStatus").classList.remove("error");

        input.focus();

    } catch (error) {

        chatError(
            "送信失敗：" + error.message
        );

    } finally {

        chatBusy = false;

        $("chatSend").disabled = false;

    }

}


// フォームの再読み込み防止
$("chatForm").onsubmit = event => {

    event.preventDefault();

};


// 送信ボタン
$("chatSend").onclick = () => {

    sendChat();

};


// Enterキーで送信
$("chatInput").addEventListener("keydown", event => {

    if (event.key === "Enter" && !event.isComposing) {

        event.preventDefault();

        sendChat();

    }

});


// 退出
$("leave").onclick = () => {

    if (stopChat) {
        stopChat();
    }

    clearTimeout(explosionTimer);

    location.reload();

};
