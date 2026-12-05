package server

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"net/url"
	"os"
	"sync"
	"time"

	"github.com/aptlantis/siyuan-windows-terminal/backend/internal/protocol"
	"github.com/aptlantis/siyuan-windows-terminal/backend/internal/terminal"
	"github.com/gorilla/websocket"
)

const maxSessions = 8

type Server struct {
	token, cwd string
	factory    terminal.Factory
	upgrader   websocket.Upgrader
}

func New(token, cwd string, factory terminal.Factory) *Server {
	return &Server{token: token, cwd: cwd, factory: factory, upgrader: websocket.Upgrader{
		HandshakeTimeout: 5 * time.Second,
		CheckOrigin:      func(r *http.Request) bool { return isLoopbackOrigin(r.Header.Get("Origin")) },
	}}
}

func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/term-stream", s.handleWebSocket)
	return mux
}

func isLoopbackOrigin(raw string) bool {
	if raw == "" || raw == "null" {
		return true
	}
	u, err := url.Parse(raw)
	if err != nil {
		return false
	}
	host := u.Hostname()
	return host == "localhost" || net.ParseIP(host).IsLoopback()
}

func (s *Server) authorized(r *http.Request) bool {
	provided := r.URL.Query().Get("token")
	return len(provided) == len(s.token) && subtle.ConstantTimeCompare([]byte(provided), []byte(s.token)) == 1
}

func (s *Server) handleWebSocket(w http.ResponseWriter, r *http.Request) {
	if !s.authorized(r) {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}
	conn, err := s.upgrader.Upgrade(w, r, nil)
	if err != nil {
		return
	}
	client := &client{conn: conn, factory: s.factory, cwd: s.cwd, sessions: make(map[string]*session), outgoing: make(chan protocol.Message, 128), done: make(chan struct{})}
	client.run()
}

type client struct {
	conn      *websocket.Conn
	factory   terminal.Factory
	cwd       string
	sessions  map[string]*session
	mu        sync.Mutex
	outgoing  chan protocol.Message
	done      chan struct{}
	closeOnce sync.Once
}

type session struct {
	id        string
	process   terminal.Process
	closeOnce sync.Once
}

func (c *client) run() {
	go c.writeLoop()
	c.conn.SetReadLimit(protocol.MaxPayload + 4096)
	for {
		var message protocol.Message
		if err := c.conn.ReadJSON(&message); err != nil {
			break
		}
		if err := message.Validate(); err != nil {
			c.sendError(message.RequestID, message.SessionID, err)
			continue
		}
		c.handle(message)
	}
	c.close()
}

func (c *client) handle(message protocol.Message) {
	switch message.Type {
	case "create":
		c.create(message)
	case "data":
		if s := c.get(message.SessionID); s != nil {
			if _, err := io.WriteString(s.process, message.Payload); err != nil {
				c.sendError("", s.id, err)
			}
		}
	case "resize":
		if s := c.get(message.SessionID); s != nil {
			if err := s.process.Resize(message.Cols, message.Rows); err != nil {
				c.sendError("", s.id, err)
			}
		}
	case "close":
		c.closeSession(message.SessionID, true)
	}
}

func (c *client) create(message protocol.Message) {
	c.mu.Lock()
	if len(c.sessions) >= maxSessions {
		c.mu.Unlock()
		c.sendError(message.RequestID, "", fmt.Errorf("session limit reached"))
		return
	}
	c.mu.Unlock()
	p, err := c.factory.Start(message.Shell, message.Cols, message.Rows, c.cwd)
	if err != nil {
		c.sendError(message.RequestID, "", err)
		return
	}
	id, err := randomID()
	if err != nil {
		p.Close()
		c.sendError(message.RequestID, "", err)
		return
	}
	s := &session{id: id, process: p}
	c.mu.Lock()
	c.sessions[id] = s
	c.mu.Unlock()
	c.send(protocol.Message{Type: "created", RequestID: message.RequestID, SessionID: id, Shell: message.Shell})
	go c.readSession(s)
	go func() {
		code := p.Wait()
		c.send(protocol.Message{Type: "exit", SessionID: id, ExitCode: &code})
		c.closeSession(id, false)
	}()
}

func (c *client) readSession(s *session) {
	buffer := make([]byte, 8192)
	for {
		n, err := s.process.Read(buffer)
		if n > 0 {
			c.send(protocol.Message{Type: "data", SessionID: s.id, Payload: base64.StdEncoding.EncodeToString(buffer[:n]), Encoding: "base64"})
		}
		if err != nil {
			if !errors.Is(err, io.EOF) && !errors.Is(err, os.ErrClosed) {
				log.Printf("session %s read: %v", s.id, err)
			}
			return
		}
	}
}

func (c *client) writeLoop() {
	for {
		select {
		case message := <-c.outgoing:
			c.conn.SetWriteDeadline(time.Now().Add(5 * time.Second))
			if err := c.conn.WriteJSON(message); err != nil {
				c.close()
				return
			}
		case <-c.done:
			return
		}
	}
}

func (c *client) send(message protocol.Message) {
	select {
	case c.outgoing <- message:
	case <-c.done:
	}
}
func (c *client) sendError(requestID, sessionID string, err error) {
	c.send(protocol.Message{Type: "error", RequestID: requestID, SessionID: sessionID, Payload: err.Error()})
}
func (c *client) get(id string) *session { c.mu.Lock(); defer c.mu.Unlock(); return c.sessions[id] }
func (c *client) closeSession(id string, notify bool) {
	c.mu.Lock()
	s := c.sessions[id]
	delete(c.sessions, id)
	c.mu.Unlock()
	if s == nil {
		return
	}
	s.closeOnce.Do(func() { _ = s.process.Close() })
	if notify {
		c.send(protocol.Message{Type: "closed", SessionID: id})
	}
}
func (c *client) close() {
	c.closeOnce.Do(func() {
		close(c.done)
		c.mu.Lock()
		sessions := make([]*session, 0, len(c.sessions))
		for _, s := range c.sessions {
			sessions = append(sessions, s)
		}
		c.sessions = make(map[string]*session)
		c.mu.Unlock()
		for _, s := range sessions {
			s.closeOnce.Do(func() { _ = s.process.Close() })
		}
		_ = c.conn.Close()
	})
}

func randomID() (string, error) {
	var bytes [16]byte
	if _, err := rand.Read(bytes[:]); err != nil {
		return "", err
	}
	return fmt.Sprintf("%x", bytes[:]), nil
}
