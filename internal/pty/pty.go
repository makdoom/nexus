package pty

import (
	"io"
	"os/exec"
)

type Size struct {
	Rows uint16
	Cols uint16
}

type Session interface {
	io.Reader
	io.Writer

	Resize(Size) error
	Wait() int
	Close() error
}

type PTY interface {
	Start(cmd *exec.Cmd, size Size) (Session, error)
}
