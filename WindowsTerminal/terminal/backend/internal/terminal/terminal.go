package terminal

import "io"

type Process interface {
	io.ReadWriteCloser
	Resize(cols, rows int) error
	Wait() int
}

type Factory interface {
	Start(shell string, cols, rows int, cwd string) (Process, error)
}
