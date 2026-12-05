package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/aptlantis/siyuan-windows-terminal/backend/internal/server"
	"github.com/aptlantis/siyuan-windows-terminal/backend/internal/terminal"
)

func main() {
	listenAddress := flag.String("listen", "127.0.0.1:0", "loopback listen address")
	token := flag.String("token", "", "authentication token")
	cwd := flag.String("cwd", "", "working directory for new shells")
	parentPID := flag.Int("parent-pid", 0, "exit when this process exits")
	flag.Parse()
	if *token == "" {
		log.Fatal("--token is required")
	}
	host, _, err := net.SplitHostPort(*listenAddress)
	if err != nil || !net.ParseIP(host).IsLoopback() {
		log.Fatal("--listen must use a numeric loopback address")
	}
	listener, err := net.Listen("tcp", *listenAddress)
	if err != nil {
		log.Fatal(err)
	}

	httpServer := &http.Server{Handler: server.New(*token, *cwd, terminal.NativeFactory{}).Handler(), ReadHeaderTimeout: 5 * time.Second}
	ready := struct {
		Port int `json:"port"`
	}{Port: listener.Addr().(*net.TCPAddr).Port}
	if err := json.NewEncoder(os.Stdout).Encode(ready); err != nil {
		log.Fatal(err)
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if *parentPID > 0 {
		go watchParent(ctx, *parentPID, stop)
	}
	go func() {
		<-ctx.Done()
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		_ = httpServer.Shutdown(shutdownCtx)
	}()
	if err := httpServer.Serve(listener); err != nil && err != http.ErrServerClosed {
		log.Fatal(err)
	}
}

func watchParent(ctx context.Context, pid int, stop context.CancelFunc) {
	ticker := time.NewTicker(2 * time.Second)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			alive, err := processAlive(pid)
			if err != nil {
				log.Printf("parent check: %v", err)
			}
			if !alive {
				fmt.Fprintln(os.Stderr, "parent process exited")
				stop()
				return
			}
		}
	}
}
