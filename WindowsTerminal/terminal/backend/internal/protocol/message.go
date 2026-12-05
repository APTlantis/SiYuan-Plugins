package protocol

import "fmt"

const (
	MaxPayload = 64 * 1024
	MinCols    = 2
	MaxCols    = 500
	MinRows    = 2
	MaxRows    = 300
)

type Message struct {
	Type      string `json:"type"`
	RequestID string `json:"request_id,omitempty"`
	SessionID string `json:"session_id,omitempty"`
	Payload   string `json:"payload,omitempty"`
	Encoding  string `json:"encoding,omitempty"`
	Shell     string `json:"shell,omitempty"`
	Cols      int    `json:"cols,omitempty"`
	Rows      int    `json:"rows,omitempty"`
	ExitCode  *int   `json:"exit_code,omitempty"`
}

func (m Message) Validate() error {
	switch m.Type {
	case "create":
		if m.RequestID == "" {
			return fmt.Errorf("request_id is required")
		}
		if m.Shell != "" && m.Shell != "powershell" && m.Shell != "cmd" {
			return fmt.Errorf("unsupported shell")
		}
		return validateSize(m.Cols, m.Rows)
	case "data":
		if m.SessionID == "" {
			return fmt.Errorf("session_id is required")
		}
		if len(m.Payload) > MaxPayload {
			return fmt.Errorf("payload is too large")
		}
		return nil
	case "resize":
		if m.SessionID == "" {
			return fmt.Errorf("session_id is required")
		}
		return validateSize(m.Cols, m.Rows)
	case "close":
		if m.SessionID == "" {
			return fmt.Errorf("session_id is required")
		}
		return nil
	default:
		return fmt.Errorf("unsupported message type")
	}
}

func validateSize(cols, rows int) error {
	if cols < MinCols || cols > MaxCols || rows < MinRows || rows > MaxRows {
		return fmt.Errorf("terminal size is out of range")
	}
	return nil
}
