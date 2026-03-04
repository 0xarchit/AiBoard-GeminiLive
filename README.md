# `AIBoard` – Real-time Whiteboard with Google Gemini Live API

AIBoard is an interactive whiteboard application that integrates Google's **Gemini 2.5 Flash Live API** for real-time drawing recognition and AI-powered responses. Draw on the canvas, and Gemini will analyze your sketches and provide lively, conversational feedback.

## Features

- **Interactive Drawing Canvas** – Draw and erase on a white canvas with smooth brush strokes
- **Real-time AI Predictions** – Gemini analyzes your drawings after ~3 seconds of idle time
- 💬 **Chat Panel** – Ask questions or discuss your drawings with the AI
- 🎯 **Optimized Performance** – Image compression and smart prediction throttling to reduce latency

## How It Works

1. Draw on the canvas with the brush tool
2. After **3 seconds of inactivity**, Gemini automatically analyzes your drawing
3. Get instant, witty AI responses about what you're creating
4. Use the **Discuss** button to ask follow-up questions or request deeper analysis
5. Enjoy bidirectional conversation with audio and text input

## Prerequisites

- **Go 1.21+** (for building locally)
- **Google Gemini API Key** – [Get it here](https://ai.google.dev/)
- UPX (optional, for binary compression)

## Build Locally

### 1. Clone the Repository
```bash
git clone <repository-url>
cd aiboard
```

### 2. Install Dependencies
```bash
go mod download
```

### 3. Build the Binary
```powershell
# Windows (PowerShell)
$env:CGO_ENABLED=0
$env:GOOS="windows"
$env:GOARCH="amd64"
go build -tags "netgo osusergo" -trimpath -gcflags=all="-l -B" -ldflags="-s -w -buildid=" -o aiboard.exe
```

### 4. Run the Application
```bash
./aiboard.exe
```

The app will:
- Prompt you for your **Gemini API Key**
- Start a local server at `http://localhost:9000`
- Automatically open the app in your default browser

## Usage

| Tool | Action |
|------|--------|
| **✏️ Draw** | Draw on the canvas (default) |
| **🧽 Erase** | Erase parts of your drawing |
| **🗑️ Clear** | Clear the entire canvas |
| **✨ Discuss** | Send canvas + custom message to Gemini |

**Keyboard shortcuts:**
- `Enter` in chat input to send message
- `Shift+Enter` for new line in chat

## Project Structure

```
aiboard/
├── main.go           # Entry point & API key prompt
├── server.go         # HTTP server & WebSocket setup
├── websocket.go      # WebSocket connection handling
├── gemini.go         # Gemini Live API integration
├── go.mod            # Go module dependencies
├── static/
│   ├── index.html    # Main UI
│   ├── app.js        # Canvas & chat logic
│   └── style.css     # Dark-themed styling
└── .github/
    └── workflows/
        └── release.yml  # GitHub Actions CI/CD
```

## API Flow

1. **Client → Server** – Drawing snapshots (JPEG) + voice (PCM 16-bit 16kHz) + text
2. **Server → Gemini API** – Real-time video/audio/text streaming via WebSocket
3. **Gemini → Server** – AI predictions + audio responses
4. **Server → Client** – JSON messages with AI text + base64 audio chunks

## Environment Variables

The application stores your API key securely during runtime. It does **not** persist the key to disk.

## Troubleshooting

| Issue | Solution |
|-------|----------|
| Microphone access denied | Allow browser to access microphone in settings |
| Gemini API errors | Verify API key is valid and has quota remaining |
| Slow response times | Check network latency; Gemini Live API requires good connection |
| Canvas not updating | Ensure WebSocket is connected (green dot in chat header) |

## Development Notes

- **Prediction Throttle** – Auto-prediction only fires after 3+ seconds of brush inactivity
- **Snapshot Optimization** – Images downscaled and JPEG-compressed (quality 0.55) before sending
- **Audio Format** – PCM 16-bit, 16kHz for input; 24kHz for Gemini playback
- **Cursor Styling** – Custom black brush cursor for draw mode, white eraser for erase mode

## License

Open source. Use for educational and testing purposes.

## References

- [Google Generative AI Go SDK](https://github.com/google/generative-ai-go)
- [Gemini Live API Documentation](https://ai.google.dev/docs/gemini-api/live-stream)
- [Gorilla WebSocket](https://github.com/gorilla/websocket)
