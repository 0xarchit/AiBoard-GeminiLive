package main

import (
	"bufio"
	"context"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"runtime"
	"strings"
	"syscall"
	"time"
)

var geminiAPIKey string

func main() {

	geminiAPIKey = promptForAPIKey()
	if geminiAPIKey == "" {
		log.Fatal("API Key is required to run this application.")
	}

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	server := setupServer()

	go handleShutdown(ctx, cancel, server)

	go func() {
		fmt.Println("🚀 Starting server on http://localhost:9000")
		if err := server.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatalf("Server error: %v", err)
		}
	}()

	time.Sleep(500 * time.Millisecond)

	openBrowser("http://localhost:9000")

	<-ctx.Done()
	fmt.Println("🛑 Application shut down cleanly.")
}

func promptForAPIKey() string {
	reader := bufio.NewReader(os.Stdin)
	for {
		fmt.Print("Enter your Gemini API Key: ")
		key, err := reader.ReadString('\n')
		if err != nil {
			log.Fatalf("Failed to read input: %v", err)
		}
		key = strings.TrimSpace(key)
		if key != "" {
			return key
		}
		fmt.Println("❌ API Key cannot be empty. Please try again.")
	}
}

func openBrowser(url string) {
	var err error
	switch runtime.GOOS {
	case "linux":
		err = exec.Command("xdg-open", url).Start()
	case "windows":
		err = exec.Command("rundll32", "url.dll,FileProtocolHandler", url).Start()
	case "darwin":
		err = exec.Command("open", url).Start()
	default:
		err = fmt.Errorf("unsupported platform")
	}
	if err != nil {
		log.Printf("⚠️ Could not open browser automatically: %v. Please open %s manually.", err, url)
	} else {
		fmt.Println("🌐 Browser opened automatically.")
	}
}

func handleShutdown(ctx context.Context, cancel context.CancelFunc, server *http.Server) {
	sigChan := make(chan os.Signal, 1)
	signal.Notify(sigChan, os.Interrupt, syscall.SIGTERM)

	<-sigChan
	fmt.Println("\n🛑 Shutdown signal received, closing connections and cleaning up...")

	cleanupSessions()

	shutdownCtx, shutdownCancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer shutdownCancel()

	if err := server.Shutdown(shutdownCtx); err != nil {
		log.Printf("Server shutdown error: %v", err)
	}

	cancel()
}
