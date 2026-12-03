import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";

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

const MAX_STAMINA = 5;

let uid;
let roomId;
let gameRef;
let state;

let selectedMines = [];
let phaseTimer;
let busy = false;

let chatRef;
let stopChat;
let stopGame;

let chatBusy = false;
let lastChatTime = 0;
let muted = false;
let chatHistory = [];

// =========================
// Firebase接続
// =========================

$("create").disabled = true;
$("join").disabled = true;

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

// =========================
// 初期状態
// =========================

function initialState(
    mineUid,
    moveUid = "",
    match = 1
) {

    return {

        mineUid,
        moveUid,

        playerX: 3,
        playerY: 0,

        // 最後に安全に終了した地点
        safeY: 0,

        stamina: MAX_STAMINA,

        mines: [],

        moved: false,

        turn: 1,
        round: 1,
        match,

        phase: moveUid ? "mine" : "waiting",

        winner: "",
        roundWinner: "",

        results: {},

        mineVote: "",
        moveVote: "",

        phaseUntil: 0
    };
}

// =========================
// ルーム作成
// =========================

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

// =========================
// ルーム参加
// =========================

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

        if (
            snapshot.val().safeY === undefined
        ) {

            throw new Error(
                "古いルームです。新しいルームを作成してください。"
            );
        }

        const result = await runTransaction(

            gameRef,

            s => {

                if (!s) return;

                if (
                    s.mineUid === uid ||
                    s.moveUid === uid
                ) {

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

// =========================
// 対戦開始
// =========================

function startRoom() {

    $("lobby").hidden = true;

    $("game").hidden = false;

    $("roomInfo").textContent =
        "ROOM : " + roomId;

    if (stopGame) stopGame();

    stopGame = onValue(

        gameRef,

        snapshot => {

            const next = snapshot.val();

            if (!next) return;

            if (
                !state ||
                state.turn !== next.turn ||
                state.round !== next.round ||
                state.match !== next.match ||
                state.phase !== next.phase ||
                state.mineUid !== next.mineUid
            ) {

                selectedMines = [];
            }

            state = next;

            render();

            handlePhaseTimer();

            if (!chatRef) {

                startChat();
            }
        },

        error => {

            $("message").textContent =
                error.message;
        }
    );
}

function isMineSide() {

    return state && state.mineUid === uid;
}

function isMoveSide() {

    return state && state.moveUid === uid;
}

function opponentUid() {

    return isMineSide()
        ? state.moveUid
        : state.mineUid;
}

// =========================
// 結果表示パネル
// =========================

const resultPanel = document.createElement("div");

resultPanel.id = "resultPanel";

resultPanel.hidden = true;

resultPanel.style.cssText = `
    background: #202632;
    border: 1px solid #62505b;
    border-radius: 10px;
    padding: 15px;
    margin: 15px auto;
    max-width: 440px;
`;

$("message").before(resultPanel);

function distanceText(value) {

    if (value === undefined || value === null) {

        return "未挑戦";
    }

    if (value === 9) {

        return "GOAL";
    }

    return value + " / 9";
}

function showResults() {

    resultPanel.hidden = false;

    resultPanel.innerHTML = "";

    const results = state.results || {};

    const myDistance = results[uid];

    const enemyDistance = results[opponentUid()];

    const heading = document.createElement("h3");

    heading.style.cssText = `
        color: #edc15f;
        margin: 0 0 15px;
        letter-spacing: 2px;
    `;

    heading.textContent =
        state.phase === "over"
            ? "MATCH RESULT"
            : "ROUND RESULT";

    resultPanel.appendChild(heading);

    const scores = document.createElement("div");

    scores.style.cssText = `
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 10px;
    `;

    const players = [

        {
            name: "あなた",
            value: myDistance,
            color: "#edc15f"
        },

        {
            name: "相手",
            value: enemyDistance,
            color: "#8ed6ff"
        }
    ];

    for (const player of players) {

        const box = document.createElement("div");

        box.style.cssText = `
            background: #11151d;
            padding: 15px 8px;
            border-radius: 6px;
        `;

        const name = document.createElement("div");

        name.textContent = player.name;

        const score = document.createElement("div");

        score.textContent =
            distanceText(player.value);

        score.style.cssText = `
            color: ${player.color};
            font-size: 25px;
            font-weight: bold;
            margin-top: 8px;
        `;

        box.appendChild(name);

        box.appendChild(score);

        scores.appendChild(box);
    }

    resultPanel.appendChild(scores);
}

// =========================
// 盤面描画
// =========================

function render() {

    if (!state) return;

    const board = $("board");

    board.innerHTML = "";

    const mines = state.mines || [];

    $("role").textContent =
        isMineSide()
            ? "あなたは地雷側 💣"
            : "あなたは移動側 🏃";

    $("turn").textContent =
        "ROUND " + state.round + " / 2"
        + "　｜　TURN " + state.turn;

    $("message").textContent = "";

    $("rematchMessage").textContent = "";

    resultPanel.hidden = true;

    const revealMines = [

        "explosion",
        "roundEnd",
        "over"

    ].includes(state.phase);

    for (let y = 9; y >= 0; y--) {

        for (let x = 0; x < 8; x++) {

            const cell = document.createElement("div");

            cell.className = "cell";

            const column =
                String.fromCharCode(65 + x);

            cell.title =
                column +
                (y === 0 ? "S" : y === 9 ? "G" : y);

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

                (actualMine && revealMines);

            if (visibleMine) {

                cell.classList.add("mine");

                cell.textContent = "💣";
            }

            if (
                actualMine &&
                state.phase === "explosion"
            ) {

                cell.classList.add("explosion");

                cell.textContent = "💥";
            }

            if (
                actualMine &&
                revealMines &&
                state.roundWinner === state.mineUid
            ) {

                cell.textContent = "💥";
            }

            if (
                x === state.playerX &&
                y === state.playerY
            ) {

                cell.classList.add("player");

                cell.textContent = "●";

                if (actualMine && revealMines) {

                    cell.textContent = "💥";

                    if (state.phase !== "over") {

                        cell.classList.add("explosion");
                    }
                }
            }

            if (
                isMoveSide() &&
                state.phase === "move" &&
                canMove(state, x, y)
            ) {

                cell.classList.add("movable");
            }

            cell.onclick = () => clickCell(x, y);

            board.appendChild(cell);
        }
    }

    // 操作ボタン

    $("confirm").hidden =
        !isMineSide() ||
        state.phase !== "mine";

    $("confirm").disabled =
        selectedMines.length !== 2;

    $("end").hidden =
        !isMoveSide() ||
        state.phase !== "move";

    $("end").disabled = !state.moved;

    $("restart").hidden =
        state.phase !== "over";

    $("restart").textContent = "再戦";

    if ($("swap")) {

        $("swap").hidden = true;
    }

    const myVote =
        isMineSide()
            ? state.mineVote
            : state.moveVote;

    $("restart").disabled = Boolean(myVote);

    // 状態表示

    if (state.phase === "waiting") {

        $("phase").textContent =
            "友達の参加待ち";

        $("status").textContent =
            "ルーム番号を友達に教えてください";

    } else if (state.phase === "mine") {

        $("phase").textContent =
            isMineSide()
                ? "地雷を2個設置してください"
                : "相手が地雷を設置中...";

        $("status").textContent =
            isMineSide()
                ? selectedMines.length + " / 2"
                : "待機中";

    } else if (state.phase === "move") {

        $("phase").textContent =
            isMoveSide()
                ? "あなたの移動ターン"
                : "相手が移動中...";

        $("status").textContent =
            "スタミナ：" +
            (state.stamina / 2).toFixed(1);

    } else if (state.phase === "explosion") {

        $("phase").textContent =
            "💥 地雷爆発！";

        $("status").textContent = "";

    } else if (state.phase === "roundEnd") {

        $("phase").textContent =
            "ROUND 1 COMPLETE";

        $("status").textContent =
            "まもなく役割を交代します...";

        $("message").textContent =
            state.roundWinner === uid
                ? "ラウンド勝利！"
                : "ラウンド終了";

        showResults();

    } else if (state.phase === "over") {

        $("phase").textContent =
            "MATCH COMPLETE";

        $("status").textContent = "";

        if (!state.winner) {

            $("message").textContent =
                "引き分け！";

        } else if (state.winner === uid) {

            $("message").textContent =
                "🏆 あなたの勝利！";

        } else {

            $("message").textContent =
                "あなたの敗北...";
        }

        showResults();

        showRematchStatus();
    }
}

// =========================
// 移動可能判定
// =========================

function canMove(s, x, y) {

    if (
        x < 0 ||
        x > 7 ||
        y < 0 ||
        y > 9
    ) return false;

    const dx = Math.abs(x - s.playerX);

    const dy = Math.abs(y - s.playerY);

    if (dx + dy !== 1) return false;

    const cost = dy === 1 ? 2 : 1;

    return s.stamina >= cost;
}

// =========================
// Firebase更新
// =========================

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

        $("message").textContent =
            error.message;

    } finally {

        busy = false;
    }
}

function sameTurn(s, expected) {

    return (

        s &&

        s.match === expected.match &&

        s.round === expected.round &&

        s.turn === expected.turn
    );
}

// =========================
// ラウンド終了
// =========================

function finishRound(s, winner) {

    if (!s.results) {

        s.results = {};
    }

    // ゴール到達時は9を記録
    // 爆死時は最後に安全に終了した地点を記録

    if (s.playerY === 9) {

        s.results[s.moveUid] = 9;

    } else {

        s.results[s.moveUid] = s.safeY ?? 0;
    }

    s.roundWinner = winner;

    s.mineVote = "";

    s.moveVote = "";

    if (s.round === 1) {

        // 第1ラウンド終了
        // 3秒後に自動交代

        s.phase = "roundEnd";

        s.phaseUntil = Date.now() + 3000;

    } else {

        // 第2ラウンド終了
        // 確定到達地点で勝敗判定

        const mineScore =
            s.results[s.mineUid] ?? 0;

        const moveScore =
            s.results[s.moveUid] ?? 0;

        if (mineScore > moveScore) {

            s.winner = s.mineUid;

        } else if (moveScore > mineScore) {

            s.winner = s.moveUid;

        } else {

            s.winner = "";
        }

        s.phase = "over";

        s.phaseUntil = 0;
    }

    return s;
}

// =========================
// ターン終了
// =========================

function finishTurn(s) {

    const hit = (s.mines || []).some(

        m =>
            m.x === s.playerX &&
            m.y === s.playerY
    );

    // 地雷を踏んだ場合
    // safeYを更新せずラウンド終了

    if (hit) {

        return finishRound(s, s.mineUid);
    }

    // 安全に終了した場合のみ
    // 到達地点を確定する

    s.safeY = s.playerY;

    s.phase = "explosion";

    s.phaseUntil = Date.now() + 1500;

    return s;
}

// =========================
// マスクリック
// =========================

function clickCell(x, y) {

    if (!state || busy) return;

    // 地雷設置

    if (
        state.phase === "mine" &&
        isMineSide()
    ) {

        if (y === 0 || y === 9) return;

        if (
            x === state.playerX &&
            y === state.playerY
        ) return;

        const index = selectedMines.findIndex(

            m => m.x === x && m.y === y
        );

        if (index !== -1) {

            selectedMines.splice(index, 1);

        } else if (selectedMines.length < 2) {

            selectedMines.push({ x, y });
        }

        render();

    // プレイヤー移動

    } else if (
        state.phase === "move" &&
        isMoveSide()
    ) {

        const expected = {

            match: state.match,

            round: state.round,

            turn: state.turn
        };

        changeGame(s => {

            if (
                !sameTurn(s, expected) ||
                s.phase !== "move" ||
                s.moveUid !== uid ||
                !canMove(s, x, y)
            ) return;

            const cost =
                y !== s.playerY ? 2 : 1;

            s.stamina -= cost;

            s.playerX = x;

            s.playerY = y;

            s.moved = true;

            // ゴール到達

            if (y === 9) {

                s.safeY = 9;

                return finishRound(
                    s,
                    s.moveUid
                );
            }

            // スタミナが0

            if (s.stamina === 0) {

                return finishTurn(s);
            }

            return s;
        });
    }
}

// =========================
// 地雷設置完了
// =========================

$("confirm").onclick = () => {

    if (
        !state ||
        selectedMines.length !== 2
    ) return;

    const mines = selectedMines.map(

        m => ({ ...m })
    );

    const expected = {

        match: state.match,

        round: state.round,

        turn: state.turn
    };

    changeGame(s => {

        if (
            !sameTurn(s, expected) ||
            s.mineUid !== uid ||
            s.phase !== "mine"
        ) return;

        const invalid = mines.some(m =>

            m.x < 0 ||
            m.x > 7 ||
            m.y < 1 ||
            m.y > 8 ||

            (
                m.x === s.playerX &&
                m.y === s.playerY
            )
        );

        if (invalid) return;

        s.mines = mines;

        s.phase = "move";

        s.stamina = MAX_STAMINA;

        s.moved = false;

        return s;
    });
};

// =========================
// 手動ターン終了
// =========================

$("end").onclick = () => {

    if (!state) return;

    const expected = {

        match: state.match,

        round: state.round,

        turn: state.turn
    };

    changeGame(s => {

        if (
            !sameTurn(s, expected) ||
            s.moveUid !== uid ||
            s.phase !== "move" ||
            !s.moved
        ) return;

        return finishTurn(s);
    });
};

// =========================
// 自動進行
// =========================

function handlePhaseTimer() {

    clearTimeout(phaseTimer);

    if (
        state.phase !== "explosion" &&
        state.phase !== "roundEnd"
    ) return;

    const expected = {

        match: state.match,

        round: state.round,

        turn: state.turn,

        phase: state.phase
    };

    const delay = Math.max(

        0,

        (state.phaseUntil || Date.now()) -
        Date.now()
    );

    phaseTimer = setTimeout(async () => {

        try {

            await runTransaction(

                gameRef,

                s => {

                    if (
                        !sameTurn(s, expected) ||
                        s.phase !== expected.phase
                    ) return;

                    // 通常の爆発終了

                    if (s.phase === "explosion") {

                        s.mines = [];

                        s.stamina = MAX_STAMINA;

                        s.moved = false;

                        s.turn++;

                        s.phase = "mine";

                        s.phaseUntil = 0;

                        return s;
                    }

                    // 第2ラウンド開始

                    if (s.phase === "roundEnd") {

                        const oldMineUid =
                            s.mineUid;

                        s.mineUid = s.moveUid;

                        s.moveUid = oldMineUid;

                        s.round = 2;

                        s.turn = 1;

                        s.playerX = 3;

                        s.playerY = 0;

                        // 到達記録をリセット

                        s.safeY = 0;

                        s.stamina = MAX_STAMINA;

                        s.mines = [];

                        s.moved = false;

                        s.phase = "mine";

                        s.roundWinner = "";

                        s.phaseUntil = 0;

                        return s;
                    }
                },

                { applyLocally: false }
            );

        } catch (error) {

            $("message").textContent =
                error.message;
        }

    }, delay);
}

// =========================
// 再戦
// =========================

function showRematchStatus() {

    const myVote =
        isMineSide()
            ? state.mineVote
            : state.moveVote;

    const enemyVote =
        isMineSide()
            ? state.moveVote
            : state.mineVote;

    if (myVote) {

        $("rematchMessage").textContent =
            "相手の再戦選択を待っています...";

    } else if (enemyVote) {

        $("rematchMessage").textContent =
            "相手が再戦を希望しています";

    } else {

        $("rematchMessage").textContent =
            "再戦するか選択してください";
    }
}

$("restart").onclick = () => {

    if (
        !state ||
        state.phase !== "over"
    ) return;

    const expectedMatch = state.match;

    changeGame(s => {

        if (
            !s ||
            s.phase !== "over" ||
            s.match !== expectedMatch
        ) return;

        if (s.mineUid === uid) {

            s.mineVote = "rematch";

        } else if (s.moveUid === uid) {

            s.moveVote = "rematch";

        } else {

            return;
        }

        // 両者が再戦を選択

        if (s.mineVote && s.moveVote) {

            return initialState(

                s.mineUid,

                s.moveUid,

                s.match + 1
            );
        }

        return s;
    });
};

// =========================
// URL禁止
// =========================

function containsURL(text) {

    if (typeof text !== "string") {

        return true;
    }

    const normalized = text

        .normalize("NFKC")

        .toLowerCase()

        .replace(
            /[\u200B-\u200D\uFEFF]/g,
            ""
        );

    return /(?:https?|ftp)\s*:|www\s*\.|(?:[\p{L}\p{N}-]+\.)+(?:com|net|org|jp|io|gg|xyz|info|me|co|app|dev|tv|ly|link|site|online|click|ru|cn|uk|ai)\b/iu.test(
        normalized
    );
}

// =========================
// チャット開始
// =========================

function startChat() {

    if (stopChat) stopChat();

    chatRef = ref(

        db,

        `rooms/${roomId}/chat`
    );

    chatHistory = [];

    $("chatMessages").innerHTML = "";

    $("chatStatus").textContent =
        "相手と自由に会話できます";

    const chatQuery = query(

        chatRef,

        limitToLast(50)
    );

    stopChat = onValue(

        chatQuery,

        snapshot => {

            chatHistory = [];

            snapshot.forEach(child => {

                const data = child.val();

                if (data) {

                    chatHistory.push(data);
                }
            });

            renderChat();
        },

        error => {

            chatError(

                "チャット接続エラー：" +
                error.message
            );
        }
    );
}

// =========================
// チャット描画
// =========================

function renderChat() {

    const chatMessages = $("chatMessages");

    chatMessages.innerHTML = "";

    if (muted) {

        const notice =
            document.createElement("div");

        notice.className = "muted-notice";

        notice.textContent =
            "相手のチャットを非表示にしています";

        chatMessages.appendChild(notice);
    }

    chatHistory.forEach(data => {

        if (
            muted &&
            data.uid !== uid
        ) return;

        if (containsURL(data.text)) return;

        const message =
            document.createElement("div");

        message.className = "chat-message";

        if (data.role === "地雷側") {

            message.classList.add("mine-side");

        } else {

            message.classList.add("move-side");
        }

        if (data.uid === uid) {

            message.classList.add("my-message");
        }

        const name =
            document.createElement("div");

        name.className = "chat-name";

        name.textContent =
            data.role +
            (data.uid === uid ? "（自分）" : "");

        const text =
            document.createElement("div");

        text.className = "chat-text";

        text.textContent = data.text;

        message.appendChild(name);

        message.appendChild(text);

        chatMessages.appendChild(message);
    });

    chatMessages.scrollTop =
        chatMessages.scrollHeight;
}

// =========================
// ミュート
// =========================

$("muteButton").onclick = () => {

    muted = !muted;

    const button = $("muteButton");

    if (muted) {

        button.textContent =
            "🔇 ミュート解除";

        button.classList.add("muted");

    } else {

        button.textContent =
            "🔊 ミュート";

        button.classList.remove("muted");
    }

    renderChat();
};

function chatError(message) {

    $("chatStatus").textContent = message;

    $("chatStatus").classList.add("error");
}

// =========================
// チャット送信
// =========================

async function sendChat() {

    if (
        !state ||
        !chatRef ||
        chatBusy
    ) return;

    if (
        !isMineSide() &&
        !isMoveSide()
    ) return;

    const input = $("chatInput");

    const text = input.value.trim();

    if (!text) return;

    if (text.length > 100) {

        chatError(
            "100文字以内で入力してください"
        );

        return;
    }

    if (containsURL(text)) {

        chatError(
            "URLを含むメッセージは送信できません"
        );

        return;
    }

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

            uid,

            role: isMineSide()
                ? "地雷側"
                : "移動側",

            text,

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

$("chatForm").onsubmit = event => {

    event.preventDefault();
};

$("chatSend").onclick = () => {

    sendChat();
};

$("chatInput").addEventListener(

    "keydown",

    event => {

        if (
            event.key === "Enter" &&
            !event.isComposing
        ) {

            event.preventDefault();

            sendChat();
        }
    }
);

// =========================
// 退出
// =========================

$("leave").onclick = () => {

    if (stopChat) stopChat();

    if (stopGame) stopGame();

    clearTimeout(phaseTimer);

    location.reload();
};
