//go:build windows

package terminal

import (
	"fmt"
	"io"
	"os/exec"

	pty "github.com/aymanbagabas/go-pty"
)

type NativeFactory struct{}

type nativeProcess struct {
	pty pty.Pty
	cmd *pty.Cmd
}

func (NativeFactory) Start(shell string, cols, rows int, cwd string) (Process, error) {
	name, args, err := shellCommand(shell)
	if err != nil {
		return nil, err
	}
	p, err := pty.New()
	if err != nil {
		return nil, fmt.Errorf("create ConPTY: %w", err)
	}
	if err := p.Resize(cols, rows); err != nil {
		p.Close()
		return nil, fmt.Errorf("size ConPTY: %w", err)
	}
	c := p.Command(name, args...)
	c.Dir = cwd
	if err := c.Start(); err != nil {
		p.Close()
		return nil, fmt.Errorf("start shell: %w", err)
	}
	return &nativeProcess{pty: p, cmd: c}, nil
}

func shellCommand(shell string) (string, []string, error) {
	switch shell {
	case "", "powershell":
		if path, err := exec.LookPath("pwsh.exe"); err == nil {
			return path, []string{"-NoLogo"}, nil
		}
		path, err := exec.LookPath("powershell.exe")
		if err != nil {
			return "", nil, fmt.Errorf("PowerShell was not found")
		}
		return path, []string{"-NoLogo"}, nil
	case "cmd":
		path, err := exec.LookPath("cmd.exe")
		if err != nil {
			return "", nil, fmt.Errorf("Command Prompt was not found")
		}
		return path, nil, nil
	default:
		return "", nil, fmt.Errorf("unsupported shell %q", shell)
	}
}

func (p *nativeProcess) Read(buffer []byte) (int, error)  { return p.pty.Read(buffer) }
func (p *nativeProcess) Write(buffer []byte) (int, error) { return p.pty.Write(buffer) }
func (p *nativeProcess) Close() error                     { return p.pty.Close() }
func (p *nativeProcess) Resize(cols, rows int) error      { return p.pty.Resize(cols, rows) }
func (p *nativeProcess) Wait() int {
	err := p.cmd.Wait()
	if err == nil {
		return 0
	}
	if exit, ok := err.(*exec.ExitError); ok {
		return exit.ExitCode()
	}
	if err == io.EOF {
		return 0
	}
	return -1
}
