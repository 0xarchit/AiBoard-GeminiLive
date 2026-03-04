package main

import (
	"log"
	"net/http"
	"sync"

	"github.com/gorilla/websocket"
)

var upgrader = websocket.Upgrader{
	CheckOrigin: func(r *http.Request) bool {
		return true
	},
}

var activeSessions = struct {
	sync.Mutex
	sessions []*GeminiSession
}{sessions: make([]*GeminiSession, 0)}

func cleanupSessions() {
	activeSessions.Lock()
	defer activeSessions.Unlock()
	for _, s := range activeSessions.sessions {
		s.Close()
	}
	activeSessions.sessions = nil
}

func handleWebSocket(w http.ResponseWriter, r *http.Request) {
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		log.Printf("Failed to upgrade websocket: %v", err)
		return
	}
	defer conn.Close()

	gemini, err := NewGeminiSession(conn)
	if err != nil {
		log.Printf("Failed to create gemini session: %v", err)
		conn.WriteJSON(map[string]string{"type": "error", "message": "Failed to connect to AI server"})
		return
	}

	activeSessions.Lock()
	activeSessions.sessions = append(activeSessions.sessions, gemini)
	activeSessions.Unlock()

	defer func() {
		gemini.Close()
		activeSessions.Lock()
		for i, s := range activeSessions.sessions {
			if s == gemini {
				activeSessions.sessions = append(activeSessions.sessions[:i], activeSessions.sessions[i+1:]...)
				break
			}
		}
		activeSessions.Unlock()
	}()

	go gemini.ReadFromGeminiLoop()

	gemini.ReadFromClientLoop()
}
