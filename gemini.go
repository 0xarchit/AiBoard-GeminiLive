package main

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"log"
	"strings"

	"github.com/gorilla/websocket"
	"google.golang.org/genai"
)

type GeminiSession struct {
	clientConn  *websocket.Conn
	liveClient  *genai.Client
	liveSession *genai.Session
	ctx         context.Context
	cancel      context.CancelFunc
}

func NewGeminiSession(ws *websocket.Conn) (*GeminiSession, error) {
	ctx, cancel := context.WithCancel(context.Background())

	client, err := genai.NewClient(ctx, &genai.ClientConfig{
		APIKey: geminiAPIKey,
	})
	if err != nil {
		cancel()
		return nil, fmt.Errorf("failed to create genai client: %v", err)
	}

	session, err := client.Live.Connect(ctx, "gemini-2.5-flash-native-audio-preview-12-2025", &genai.LiveConnectConfig{
		ResponseModalities: []genai.Modality{genai.ModalityAudio},
		SystemInstruction: &genai.Content{
			Parts: []*genai.Part{
				{Text: "You are a real-time AI whiteboard assistant. Monitor the user's drawing stream continuously. Every time the user completes a stroke or stops drawing, immediately predict what they are making. Speak your prediction out loud and be very concise. If they ask a question or provide a comment, answer it instantly. Your goal is to be a lively, proactive companion for their drawing session."},
			},
		},
	})
	if err != nil {
		cancel()
		return nil, fmt.Errorf("failed to connect to Live API: %v", err)
	}

	gSession := &GeminiSession{
		clientConn:  ws,
		liveClient:  client,
		liveSession: session,
		ctx:         ctx,
		cancel:      cancel,
	}

	return gSession, nil
}

func (s *GeminiSession) ReadFromClientLoop() {
	for {
		mt, p, err := s.clientConn.ReadMessage()
		if err != nil {
			log.Printf("Client disconnected or error: %v", err)
			s.Close()
			return
		}

		if mt == websocket.BinaryMessage {

			err = s.liveSession.SendRealtimeInput(genai.LiveRealtimeInput{
				Audio: &genai.Blob{
					MIMEType: "audio/pcm;rate=16000",
					Data:     p,
				},
			})
			if err != nil {
				log.Printf("Failed to send audio to gemini: %v", err)
			}
			continue
		}

		var req map[string]interface{}
		if err := json.Unmarshal(p, &req); err != nil {
			log.Printf("Invalid message from client: %v", err)
			continue
		}

		if imgBase64, ok := req["image"].(string); ok && imgBase64 != "" {
			b64data := imgBase64
			if idx := strings.Index(imgBase64, ","); idx != -1 {
				b64data = imgBase64[idx+1:]
			}

			imgBytes, decodeErr := base64.StdEncoding.DecodeString(b64data)
			if decodeErr != nil {
				log.Printf("Failed to decode base64 image: %v", decodeErr)
			} else {

				err = s.liveSession.SendRealtimeInput(genai.LiveRealtimeInput{
					Video: &genai.Blob{
						MIMEType: "image/jpeg",
						Data:     imgBytes,
					},
				})
				if err != nil {
					log.Printf("Failed to send video frame: %v", err)
				}
			}
		}

		if textValue, ok := req["text"].(string); ok && textValue != "" {
			err = s.liveSession.SendRealtimeInput(genai.LiveRealtimeInput{
				Text: textValue,
			})
			if err != nil {
				log.Printf("Failed to send text: %v", err)
			}
		}
	}
}

func (s *GeminiSession) ReadFromGeminiLoop() {
	for {
		msg, err := s.liveSession.Receive()
		if err != nil {
			log.Printf("Gemini receive error: %v", err)
			s.Close()
			return
		}

		if msg.ServerContent != nil && msg.ServerContent.ModelTurn != nil {
			for _, part := range msg.ServerContent.ModelTurn.Parts {

				if part.Text != "" {
					_ = s.clientConn.WriteJSON(map[string]string{
						"type": "ai_response",
						"text": part.Text,
					})
				}
				if part.InlineData != nil && part.InlineData.Data != nil {

					_ = s.clientConn.WriteJSON(map[string]interface{}{
						"type":  "ai_audio",
						"audio": base64.StdEncoding.EncodeToString(part.InlineData.Data),
					})
				}
			}
		}
	}
}

func (s *GeminiSession) Close() error {
	s.cancel()
	if s.liveSession != nil {
		s.liveSession.Close()
	}
	if s.clientConn != nil {
		s.clientConn.Close()
	}
	return nil
}
