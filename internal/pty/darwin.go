//go:build darwin

package pty

import (
	"errors"
	"fmt"
	"os"
	"os/exec"
	"strings"
	"sync"
	"syscall"

	creackpty "github.com/creack/pty"
)

type darwinSession struct {
	cmd *exec.Cmd
	f   *os.File

	mu     sync.Mutex
	closed bool
}

type darwin struct{}

func New() (PTY, error) {
	return darwin{}, nil
}

func (darwin) Start(cmd *exec.Cmd, size Size) (Session, error) {
	f, err := creackpty.StartWithSize(cmd, &creackpty.Winsize{
		Rows: size.Rows,
		Cols: size.Cols,
	})
	if err != nil {
		return nil, fmt.Errorf("start pty: %w", err)
	}

	return &darwinSession{cmd: cmd, f: f}, nil
}

func (s *darwinSession) Read(p []byte) (int, error) { return s.f.Read(p) }

func (s *darwinSession) Write(p []byte) (int, error) { return s.f.Write(p) }

func (s *darwinSession) Resize(size Size) error {
	return creackpty.Setsize(s.f, &creackpty.Winsize{Rows: size.Rows, Cols: size.Cols})
}

func (s *darwinSession) Wait() int {
	err := s.cmd.Wait()
	if err == nil {
		return 0
	}
	if exitErr, ok := err.(*exec.ExitError); ok {
		if ws, ok := exitErr.Sys().(syscall.WaitStatus); ok && ws.Exited() {
			return ws.ExitStatus()
		}
	}
	return -1
}

func isProcessDone(err error) bool {
	return errors.Is(err, os.ErrProcessDone) ||
		strings.Contains(err.Error(), "process already finished") ||
		strings.Contains(err.Error(), "no such process")
}

func (s *darwinSession) Close() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.closed {
		return nil
	}
	s.closed = true
	if s.cmd.Process != nil {
		if err := s.cmd.Process.Kill(); err != nil && !isProcessDone(err) {
			return fmt.Errorf("kill session process: %w", err)
		}
	}
	if err := s.f.Close(); err != nil {
		return fmt.Errorf("close pty: %w", err)
	}
	return nil
}
