const canvas = document.getElementById('whiteboard');
const ctx = canvas.getContext('2d');
const btnDraw = document.getElementById('btn-draw');
const btnErase = document.getElementById('btn-erase');
const btnClear = document.getElementById('btn-clear');
const btnDiscuss = document.getElementById('btn-discuss');
const chatInput = document.getElementById('chat-input');
const btnSend = document.getElementById('btn-send');
const chatMessages = document.getElementById('chat-messages');
const connectionStatus = document.getElementById('connection-status');

let isDrawing = false;
let currentTool = 'draw';
let ws = null;
let lastImageSend = 0;
let predictionTimeout = null;
let drawSequence = 0;
const LIVE_SNAPSHOT_INTERVAL_MS = 700;
const PREDICTION_DELAY_MS = 3000;



function resizeCanvas() {
    const parent = canvas.parentElement;
    canvas.width = parent.clientWidth;
    canvas.height = parent.clientHeight;
    
    
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
}

function getSnapshotDataURL() {
    const maxDimension = 900;
    const maxSide = Math.max(canvas.width, canvas.height);
    const ratio = maxSide > maxDimension ? maxDimension / maxSide : 1;

    if (ratio === 1) {
        return canvas.toDataURL('image/jpeg', 0.55);
    }

    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = Math.max(1, Math.floor(canvas.width * ratio));
    tempCanvas.height = Math.max(1, Math.floor(canvas.height * ratio));
    const tempCtx = tempCanvas.getContext('2d');
    tempCtx.fillStyle = '#ffffff';
    tempCtx.fillRect(0, 0, tempCanvas.width, tempCanvas.height);
    tempCtx.drawImage(canvas, 0, 0, tempCanvas.width, tempCanvas.height);
    return tempCanvas.toDataURL('image/jpeg', 0.55);
}

function setCanvasCursor() {
    if (currentTool === 'erase') {
        canvas.classList.add('erase-cursor');
        canvas.classList.remove('draw-cursor');
        return;
    }
    canvas.classList.add('draw-cursor');
    canvas.classList.remove('erase-cursor');
}

window.addEventListener('resize', resizeCanvas);
resizeCanvas(); 


function connectWebSocket() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    ws = new WebSocket(`${protocol}//${window.location.host}/ws`);

    ws.onopen = () => {
        connectionStatus.classList.remove('disconnected');
        connectionStatus.classList.add('connected');
        connectionStatus.title = "Connected to Gemini";
        setupMediaDevices();
    };

    ws.onclose = () => {
        connectionStatus.classList.remove('connected');
        connectionStatus.classList.add('disconnected');
        connectionStatus.title = "Disconnected. Reconnecting...";
        setTimeout(connectWebSocket, 3000);
    };

    ws.onerror = (err) => {
        console.error("WebSocket Error:", err);
    };

    ws.onmessage = (event) => {
        try {
            const data = JSON.parse(event.data);
            if (data.type === 'ai_response' && data.text) {
                appendMessage('ai', data.text);
                showToast(`Gemini: ${data.text.substring(0, 50)}...`);
            } else if (data.type === 'ai_audio') {
                playAudioChunk(data.audio);
            } else if (data.type === 'error') {
                appendMessage('ai', `Error: ${data.message}`);
            }
        } catch (e) {
            console.error("Error parsing message", e);
        }
    };
}


let audioCtx = null;
let nextStartTime = 0;

function playAudioChunk(base64Audio) {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 24000 });
    
    const binaryString = window.atob(base64Audio);
    const bytes = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
    }
    
    
    const pcmData = new Int16Array(bytes.buffer);
    const float32Data = new Float32Array(pcmData.length);
    for (let i = 0; i < pcmData.length; i++) {
        float32Data[i] = pcmData[i] / 32768;
    }
    
    const buffer = audioCtx.createBuffer(1, float32Data.length, 24000);
    buffer.getChannelData(0).set(float32Data);
    
    const source = audioCtx.createBufferSource();
    source.buffer = buffer;
    source.connect(audioCtx.destination);
    
    
    const currentTime = audioCtx.currentTime;
    if (nextStartTime < currentTime) {
        nextStartTime = currentTime;
    }
    
    source.start(nextStartTime);
    nextStartTime += buffer.duration;
}

async function setupMediaDevices() {
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const context = new AudioContext({ sampleRate: 16000 });
        const source = context.createMediaStreamSource(stream);
        const processor = context.createScriptProcessor(4096, 1, 1);

        source.connect(processor);
        processor.connect(context.destination);

        processor.onaudioprocess = (e) => {
            if (ws && ws.readyState === WebSocket.OPEN) {
                const input = e.inputBuffer.getChannelData(0);
                const pcm16 = new Int16Array(input.length);
                for (let i = 0; i < input.length; i++) {
                    pcm16[i] = Math.max(-1, Math.min(1, input[i])) * 0x7FFF;
                }
                ws.send(pcm16.buffer);
            }
        };
    } catch (err) {
        console.error("Microphone access denied:", err);
    }
}


function getCoordinates(e) {
    const rect = canvas.getBoundingClientRect();
    if (e.touches && e.touches.length > 0) {
        return {
            x: e.touches[0].clientX - rect.left,
            y: e.touches[0].clientY - rect.top
        };
    }
    return {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top
    };
}

function startDrawing(e) {
    if (predictionTimeout) {
        clearTimeout(predictionTimeout);
        predictionTimeout = null;
    }
    isDrawing = true;
    const { x, y } = getCoordinates(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    e.preventDefault();
}

function draw(e) {
    if (!isDrawing) return;
    const { x, y } = getCoordinates(e);
    
    ctx.lineTo(x, y);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    
    if (currentTool === 'draw') {
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 4;
    } else if (currentTool === 'erase') {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 20;
    }
    
    ctx.stroke();

    
    const now = Date.now();
    if (now - lastImageSend > LIVE_SNAPSHOT_INTERVAL_MS) {
        sendSnapshot();
        lastImageSend = now;
    }

    e.preventDefault();
}

function stopDrawing() {
    if (isDrawing) {
        ctx.closePath();
        isDrawing = false;
        if (predictionTimeout) clearTimeout(predictionTimeout);
        drawSequence += 1;
        const seq = drawSequence;
        predictionTimeout = setTimeout(() => {
            if (ws && ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ 
                    image: getSnapshotDataURL(),
                    text: `Drawing update ${seq}. In one short lively sentence, what am I drawing right now?`
                }));
            }
            predictionTimeout = null;
        }, PREDICTION_DELAY_MS);
    }
}

function sendSnapshot(extraPayload = {}) {
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({
            image: getSnapshotDataURL(),
            ...extraPayload
        }));
    }
}

function showToast(text) {
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = text;
    document.body.appendChild(toast);
    setTimeout(() => toast.classList.add('show'), 100);
    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => toast.remove(), 500);
    }, 3000);
}


canvas.addEventListener('mousedown', startDrawing);
canvas.addEventListener('mousemove', draw);
canvas.addEventListener('mouseup', stopDrawing);
canvas.addEventListener('mouseout', stopDrawing);


canvas.addEventListener('touchstart', startDrawing, { passive: false });
canvas.addEventListener('touchmove', draw, { passive: false });
canvas.addEventListener('touchend', stopDrawing);


btnDraw.addEventListener('click', () => {
    currentTool = 'draw';
    setCanvasCursor();
    btnDraw.classList.add('active');
    btnErase.classList.remove('active');
});

btnErase.addEventListener('click', () => {
    currentTool = 'erase';
    setCanvasCursor();
    btnErase.classList.add('active');
    btnDraw.classList.remove('active');
});

btnClear.addEventListener('click', () => {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    sendSnapshot();
});


function appendMessage(sender, text) {
    const loaders = document.querySelectorAll('.loading-message');
    loaders.forEach(l => l.remove());

    const messageDiv = document.createElement('div');
    messageDiv.classList.add('message', `${sender}-message`);
    
    const avatar = document.createElement('div');
    avatar.classList.add('avatar');
    avatar.textContent = sender === 'user' ? '👤' : '✨';
    
    const content = document.createElement('div');
    content.classList.add('content');
    content.textContent = text;
    
    messageDiv.appendChild(avatar);
    messageDiv.appendChild(content);
    
    chatMessages.appendChild(messageDiv);
    chatMessages.scrollTop = chatMessages.scrollHeight;
}

function showLoading() {
    const messageDiv = document.createElement('div');
    messageDiv.classList.add('message', 'ai-message', 'loading-message');
    
    const avatar = document.createElement('div');
    avatar.classList.add('avatar');
    avatar.textContent = '✨';
    
    const content = document.createElement('div');
    content.classList.add('content');
    
    const indicator = document.createElement('div');
    indicator.classList.add('loading-indicator');
    
    content.appendChild(indicator);
    messageDiv.appendChild(avatar);
    messageDiv.appendChild(content);
    
    chatMessages.appendChild(messageDiv);
    chatMessages.scrollTop = chatMessages.scrollHeight;
}

function sendMessage(textToSend, includeImage = false) {
    if (!ws || ws.readyState !== WebSocket.OPEN) {
        alert("Not connected to server yet.");
        return;
    }

    if (textToSend) {
        appendMessage('user', textToSend);
        if (includeImage) {
            sendSnapshot({ text: textToSend });
        } else {
            ws.send(JSON.stringify({ text: textToSend }));
        }
    }
    
    if (includeImage && !textToSend) {
        sendSnapshot();
        if (!textToSend) {
            appendMessage('user', '[Sent Canvas Image]');
        }
    }

    showLoading();
}


btnDiscuss.addEventListener('click', () => {
    sendMessage("Please look at the whiteboard and discuss what you see.", true);
});

btnSend.addEventListener('click', () => {
    const text = chatInput.value.trim();
    if (text) {
        sendMessage(text, true);
        chatInput.value = '';
    }
});

chatInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        btnSend.click();
    }
});

setCanvasCursor();
connectWebSocket();
