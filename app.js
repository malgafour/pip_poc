// ==============================
// Enterprise PiP WebSocket Demo
// Part 3.1
// ==============================

// Binance Public Stream
const WS_URL =
    "wss://stream.binance.com:9443/ws/btcusdt@trade";

// -------------------------------

let socket = null;

let chart = null;

let pipWindow = null;

let reconnectAttempts = 0;

let reconnectDelay = 3000;

let connectTime = null;

let reconnectEnabled = true;

let pingTimer = null;

let uptimeTimer = null;

let messageCounter = 0;

let messagePerSecond = 0;

let secondTimer = null;

let prices = [];

let labels = [];

// -------------------------------

const MAX_POINTS = 30;

// ==============================
// Chart
// ==============================

function createChart() {

    const ctx =
        document
            .getElementById("priceChart")
            .getContext("2d");

    chart = new Chart(ctx, {

        type: "line",

        data: {

            labels: labels,

            datasets: [{

                label: "BTC Price",

                data: prices,

                borderColor: "#E60000",

                backgroundColor: "rgba(230,0,0,.15)",

                fill: true,

                tension: .35

            }]
        },

        options: {

            responsive: true,

            maintainAspectRatio: false,

            animation: false,

            scales: {

                x: {

                    display: false

                }

            }

        }

    });

}

// ==============================
// Logger
// ==============================

function log(message){

    const box =
        document.getElementById("events");

    const line =
        `[${new Date().toLocaleTimeString()}] ${message}\n`;

    box.innerHTML += line;

    const lines =
        box.innerHTML.split("\n");

    if(lines.length>300){

        box.innerHTML =
            lines.slice(-300).join("\n");

    }

    box.scrollTop =
        box.scrollHeight;

}

// ==============================
// JSON Viewer
// ==============================

function showJson(obj) {

    document.getElementById("jsonViewer").textContent =
        JSON.stringify(obj, null, 2);

}

// ==============================
// Status
// ==============================

function setStatus(status) {

    const badge =
        document.getElementById("statusBadge");

    badge.className = "badge";

    switch (status) {

        case "CONNECTED":

            badge.classList.add("connected");

            badge.innerHTML = "Connected";

            document.getElementById("socketState").innerHTML =
                "OPEN";

            break;

        case "CONNECTING":

            badge.classList.add("connecting");

            badge.innerHTML = "Connecting";

            document.getElementById("socketState").innerHTML =
                "CONNECTING";

            break;

        case "DISCONNECTED":

            badge.classList.add("disconnected");

            badge.innerHTML = "Disconnected";

            document.getElementById("socketState").innerHTML =
                "CLOSED";

            break;

        case "ERROR":

            badge.classList.add("error");

            badge.innerHTML = "Error";

            document.getElementById("socketState").innerHTML =
                "ERROR";

            break;

    }

}

// ==============================
// Uptime
// ==============================

function startUptime() {

    clearInterval(uptimeTimer);

    connectTime = new Date();

    uptimeTimer = setInterval(() => {

        const diff =
            Math.floor(
                (new Date() - connectTime) / 1000
            );

        const hrs =
            String(Math.floor(diff / 3600))
                .padStart(2, "0");

        const mins =
            String(
                Math.floor(diff % 3600 / 60)
            ).padStart(2, "0");

        const secs =
            String(diff % 60)
                .padStart(2, "0");

        document
            .getElementById("uptime")
            .innerHTML =
            `${hrs}:${mins}:${secs}`;

    }, 1000);

}

// ==============================
// Messages / Second
// ==============================

function startCounter() {

    clearInterval(secondTimer);

    secondTimer = setInterval(() => {

        document
            .getElementById("messagesPerSecond")
            .innerHTML =
            messagePerSecond;

        messagePerSecond = 0;

    }, 1000);

}

// ==============================
// Price Chart
// ==============================

function updateChart(price) {

    labels.push("");

    prices.push(price);

    if (labels.length > MAX_POINTS) {

        labels.shift();

        prices.shift();

    }

    chart.update("none");

}

// ==============================
// PiP
// ==============================
let heartbeat;

function startHeartbeat(){

    clearInterval(heartbeat);

    heartbeat=setInterval(()=>{

        if(socket && socket.readyState===1){

            log("Heartbeat OK");

        }
        else{

            log("Heartbeat FAILED");

        }

    },5000);

}


async function openPiP() {

    if (!("documentPictureInPicture" in window)) {

        alert("PiP not supported.");

        return;
    }

    if (pipWindow && !pipWindow.closed) {

        pipWindow.focus();

        return;
    }

    pipWindow =
        await window.documentPictureInPicture.requestWindow({

            width:1400,
            height:900

        });

    pipWindow.document.head.innerHTML =
        document.head.innerHTML;

    const clone =
        document
            .getElementById("dashboard")
            .cloneNode(true);

    pipWindow.document.body.appendChild(clone);

    pipWindow.addEventListener("pagehide",()=>{

        log("PiP window closed.");

        pipWindow = null;

    });

}

// ==============================
// Buttons
// ==============================

document
    .getElementById("openPipBtn")
    .onclick =
    openPiP;

document
    .getElementById("clearBtn")
    .onclick =
    () => {

        document
            .getElementById("events")
            .innerHTML = "";

    };

// ==============================

createChart();

startCounter();

setStatus("DISCONNECTED");



// =========================================
// WebSocket Connection
// =========================================

function connectSocket() {

    reconnectEnabled = true;

    if (
        socket &&
        (
            socket.readyState === WebSocket.OPEN ||
            socket.readyState === WebSocket.CONNECTING
        )
    ) {
        log("Socket already connected.");
        return;
    }

    log("Connecting to Binance...");

    setStatus("CONNECTING");

    socket = new WebSocket(WS_URL);

    socket.onopen = () => {

        reconnectAttempts = 0;

        reconnectDelay = 3000;

        setStatus("CONNECTED");

        startUptime();
        startHeartbeat();

        log("Connected successfully.");

    };

    socket.onmessage = (event) => {

        messageCounter++;

        messagePerSecond++;

        document
            .getElementById("messageCount")
            .innerHTML =
            messageCounter;

        document
            .getElementById("lastMessage")
            .innerHTML =
            new Date().toLocaleTimeString();

        const trade = JSON.parse(event.data);

        showJson(trade);

        const price = Number(trade.p);

        const qty = Number(trade.q);

        document
            .getElementById("price")
            .innerHTML =
            "$ " + price.toLocaleString();

        document
            .getElementById("qty")
            .innerHTML =
            qty.toFixed(5);

        document
            .getElementById("tradeId")
            .innerHTML =
            trade.t;

        document
            .getElementById("tradeTime")
            .innerHTML =
            new Date(trade.T)
                .toLocaleTimeString();

        updateChart(price);

    };

    socket.onerror = (err) => {

        log("WebSocket error.");

        console.error(err);

        setStatus("ERROR");

    };

    socket.onclose = (event) => {

        log(
            "Socket closed. Code: " +
            event.code
        );

        setStatus("DISCONNECTED");

        clearInterval(uptimeTimer);

        if (!reconnectEnabled)
            return;

        reconnectAttempts++;

        document
            .getElementById("reconnectCount")
            .innerHTML =
            reconnectAttempts;

        log(
            "Reconnect in " +
            (reconnectDelay / 1000) +
            " seconds..."
        );

        setTimeout(() => {

            connectSocket();

        }, reconnectDelay);

        reconnectDelay =
            Math.min(
                reconnectDelay * 2,
                30000
            );

    };

}

// =========================================
// Disconnect
// =========================================

function disconnectSocket() {

    reconnectEnabled = false;

    clearInterval(uptimeTimer);

    if (socket) {

        log("Disconnect requested.");

        socket.close();

    }

}

// =========================================
// Buttons
// =========================================

document
    .getElementById("connectBtn")
    .onclick =
    connectSocket;

document
    .getElementById("disconnectBtn")
    .onclick =
    disconnectSocket;




