package session

import (
	"fmt"
	"os"
	"os/exec"
	"sync"
	"sync/atomic"
	"unicode/utf8"

	"github.com/makdoom/nexus/internal/pty"
)

const (
	// EventOutput fires with one chunk of a session's output.
	EventOutput = "session:output"
	// EventExit fires when a session's process has exited.
	EventExit = "session:exit"
)

// OutputPayload is the payload of an EventOutput event.
type OutputPayload struct {
	ID   string `json:"id"`
	Data string `json:"data"`
}

// ExitPayload is the payload of an EventExit event.
type ExitPayload struct {
	ID     string `json:"id"`
	Status int    `json:"status"`
}

const (
	kindLocal = "local"
	kindSSH   = "ssh"
)

const (
	defaultRows = 24
	defaultCols = 80
)

type SessionInfo struct {
	ID     string `json:"id"`
	Kind   string `json:"kind"`
	Label  string `json:"label,omitempty"`
	Ended  bool   `json:"ended"`
	Status int    `json:"status"`
}

// Emitter delivers session events to the frontend. Wails' event system
// carries this traffic in the app; tests substitute a recorder.
type Emitter interface {
	EmitEvent(name string, payload any)
}

// Manager is the single source of truth for live sessions.
type Manager struct {
	mu      sync.Mutex
	factory pty.PTY
	emit    Emitter
	// profile
	// dialer ssh.Dial()
	logRoot string
	// index    *sessionlog.Indexer // nil when session logs are disabled
	nextID   int
	sessions map[string]*liveSession
}

type liveSession struct {
	id    string
	kind  string
	label string
	pty   pty.Session
	// log      *sessionlog.Writer // nil when logging is disabled
	ended    atomic.Bool
	status   int
	pumpDone chan struct{} // closed when the output relay has drained
	done     chan struct{} // closed when the session is fully torn down, log finished
}

func NewManager(factory pty.PTY, emit Emitter, logRoot string) *Manager {
	return &Manager{
		factory:  factory,
		emit:     emit,
		logRoot:  logRoot,
		sessions: make(map[string]*liveSession),
	}
}

// CreateLocal starts a new local session: the user's login shell
// ($SHELL -l) in the home directory.
func (m *Manager) CreateLocal() (*SessionInfo, error) {
	shell := os.Getenv("SHELL")
	if shell == "" {
		shell = "/bin/sh"
	}

	home, err := os.UserHomeDir()
	if err != nil {
		return nil, fmt.Errorf("resolve home directory: %w", err)
	}

	cmd := exec.Command(shell, "-l")
	cmd.Dir = home
	cmd.Env = append(os.Environ(), "TERM=xterm-256color")

	session, err := m.factory.Start(cmd, pty.Size{Rows: defaultRows, Cols: defaultCols})
	if err != nil {
		return nil, fmt.Errorf("start local session: %w", err)
	}

	return m.start(kindLocal, "", session)
}

// start registers a freshly started session, opens its Session Log, and
// begins its output pump and exit watcher.
func (m *Manager) start(kind, label string, sess pty.Session) (*SessionInfo, error) {
	m.mu.Lock()
	m.nextID++
	id := fmt.Sprintf("sess-%d", m.nextID)
	ls := &liveSession{
		id:       id,
		kind:     kind,
		label:    label,
		pty:      sess,
		pumpDone: make(chan struct{}),
		done:     make(chan struct{}),
	}
	m.sessions[id] = ls
	m.mu.Unlock()

	go m.pump(ls)
	go m.watch(ls)

	return &SessionInfo{ID: id, Kind: kind, Label: label}, nil

}

// watch waits for the session's process to exit, then — once the output
// relay has drained — marks the session ended and emits the exit event.
// Gating on the drain keeps the exit event from landing before the final
// output. If a grandchild process keeps the terminal open after the shell
// exits (as in a real terminal), the session stays running until the
// stream closes.
func (m *Manager) watch(ls *liveSession) {
	defer close(ls.done)
	status := ls.pty.Wait()
	<-ls.pumpDone

	m.mu.Lock()
	_, live := m.sessions[ls.id]
	if live {
		ls.ended.Store(true)
		ls.status = status
	}
	m.mu.Unlock()
	if live {
		m.emit.EmitEvent(EventExit, ExitPayload{ID: ls.id, Status: status})
	}
}

func (m *Manager) pump(ls *liveSession) {
	defer close(ls.pumpDone)
	var buf [4096]byte
	var pending []byte
	for {
		n, err := ls.pty.Read(buf[:])
		if n > 0 {
			pending = append(pending, buf[:n]...)
			if end := completePrefix(pending); end > 0 {
				m.emit.EmitEvent(EventOutput, OutputPayload{ID: ls.id, Data: string(pending[:end])})
				pending = pending[end:]
			}
		}
		if err != nil {
			return
		}
	}
}

// completePrefix returns the longest prefix of b that ends on a UTF-8
// rune boundary, so an output event never carries a torn multi-byte
// character. Terminal traffic is UTF-8 text; a stray invalid byte passes
// through rather than stalling the stream.
func completePrefix(b []byte) int {
	// Locate the start of the last rune in the tail (a valid sequence is
	// at most 4 bytes). If the tail is all continuation bytes it is
	// invalid on its own; let it pass.
	i := len(b)
	for n := 1; n <= 4 && n <= len(b); n++ {
		if utf8.RuneStart(b[len(b)-n]) {
			i = len(b) - n
			break
		}
	}
	if i == len(b) {
		return len(b)
	}

	var size int
	switch start := b[i]; {
	case start < 0x80:
		size = 1
	case start >= 0xC2 && start&0xE0 == 0xC0:
		size = 2
	case start&0xF0 == 0xE0:
		size = 3
	case start <= 0xF4 && start&0xF8 == 0xF0:
		size = 4
	default:
		size = 1 // invalid start byte: never stall the stream
	}
	if len(b)-i < size {
		return i
	}
	return len(b)
}

// Write sends keystroke data to the session's process.
func (m *Manager) Write(id string, data string) error {
	ls, err := m.mustLive(id)
	if err != nil {
		return err
	}
	if _, err := ls.pty.Write([]byte(data)); err != nil {
		return fmt.Errorf("write to session %s: %w", id, err)
	}
	return nil
}

// Resize sets the session's terminal grid size.
func (m *Manager) Resize(id string, size pty.Size) error {
	ls, err := m.mustLive(id)
	if err != nil {
		return err
	}
	if err := ls.pty.Resize(size); err != nil {
		return fmt.Errorf("resize session %s: %w", id, err)
	}
	return nil
}

// Close releases a session: if its process is still running it is
// terminated, and the session is removed from the manager. A pane
// releases its session with Close whenever it stops displaying it.
// Closing an already-ended session simply drops it. Close returns once
// the session is fully torn down — its Session Log finished — so a log
// is complete before the app can quit on the caller's heels.
func (m *Manager) Close(id string) error {
	m.mu.Lock()
	ls, ok := m.sessions[id]
	if ok {
		delete(m.sessions, id)
	}
	m.mu.Unlock()
	if !ok {
		return fmt.Errorf("unknown session %q", id)
	}
	if err := ls.pty.Close(); err != nil {
		return fmt.Errorf("close session %s: %w", id, err)
	}
	<-ls.done
	return nil
}

// mustLive looks up a session that is both known and still running, so
// callers can drive the PTY without re-checking the lifecycle.
func (m *Manager) mustLive(id string) (*liveSession, error) {
	ls, ok := m.lookup(id)
	if !ok {
		return nil, fmt.Errorf("unknown session %q", id)
	}
	if ls.ended.Load() {
		return nil, fmt.Errorf("session %s has ended", id)
	}
	return ls, nil
}

func (m *Manager) lookup(id string) (*liveSession, bool) {
	m.mu.Lock()
	defer m.mu.Unlock()
	ls, ok := m.sessions[id]
	return ls, ok
}

// List returns the manager's sessions, live or ended.
func (m *Manager) List() ([]SessionInfo, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	out := make([]SessionInfo, 0, len(m.sessions))
	for _, ls := range m.sessions {
		out = append(out, SessionInfo{
			ID:     ls.id,
			Kind:   ls.kind,
			Label:  ls.label,
			Ended:  ls.ended.Load(),
			Status: ls.status,
		})
	}
	return out, nil
}

// ServiceShutdown closes every remaining session when the app quits.
func (m *Manager) ServiceShutdown() error {
	m.mu.Lock()
	ids := make([]string, 0, len(m.sessions))
	for id := range m.sessions {
		ids = append(ids, id)
	}
	m.mu.Unlock()

	var firstErr error
	for _, id := range ids {
		if err := m.Close(id); err != nil && firstErr == nil {
			firstErr = err
		}
	}
	return firstErr
}
