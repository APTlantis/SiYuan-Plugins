package server

import "testing"

func TestLoopbackOrigin(t *testing.T) {
	allowed := []string{"", "null", "http://127.0.0.1:6806", "https://localhost:1234", "http://[::1]:6806"}
	for _, origin := range allowed {
		if !isLoopbackOrigin(origin) {
			t.Errorf("expected %q to be allowed", origin)
		}
	}
	denied := []string{"https://example.com", "https://localhost.example.com", "://bad"}
	for _, origin := range denied {
		if isLoopbackOrigin(origin) {
			t.Errorf("expected %q to be denied", origin)
		}
	}
}
