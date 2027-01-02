//go:build !darwin

package pty

import (
	"fmt"
	"runtime"
)

// New reports that no PTY implementation is built for this platform.
// v0.1 ships macOS only; the PTY interface is the seam Linux and
// Windows/ConPTY plug into later.
func New() (PTY, error) {
	return nil, fmt.Errorf("nexus: no PTY implementation for %s in v0.1", runtime.GOOS)
}
