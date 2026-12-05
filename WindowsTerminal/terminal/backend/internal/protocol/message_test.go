package protocol

import "testing"

func TestValidate(t *testing.T) {
	tests := []struct {
		name      string
		message   Message
		wantError bool
	}{
		{"create", Message{Type: "create", RequestID: "r", Shell: "powershell", Cols: 80, Rows: 24}, false},
		{"bad shell", Message{Type: "create", RequestID: "r", Shell: "calc", Cols: 80, Rows: 24}, true},
		{"bad size", Message{Type: "resize", SessionID: "s", Cols: 0, Rows: 24}, true},
		{"data", Message{Type: "data", SessionID: "s", Payload: "dir\r"}, false},
		{"unknown", Message{Type: "wat"}, true},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			if got := test.message.Validate() != nil; got != test.wantError {
				t.Fatalf("error=%v, wantError=%v", got, test.wantError)
			}
		})
	}
}
