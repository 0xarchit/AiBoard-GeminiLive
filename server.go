package main

import (
	"embed"
	"io/fs"
	"log"
	"net/http"
)

//go:embed static/*
var staticFS embed.FS

func setupServer() *http.Server {
	mux := http.NewServeMux()

	subFS, err := fs.Sub(staticFS, "static")
	if err != nil {
		log.Fatalf("Failed to load embedded static files: %v", err)
	}

	mux.Handle("/", http.FileServer(http.FS(subFS)))

	mux.HandleFunc("/ws", handleWebSocket)

	server := &http.Server{
		Addr:    ":9000",
		Handler: mux,
	}

	return server
}
