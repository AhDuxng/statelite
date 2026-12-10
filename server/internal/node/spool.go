package node

import (
	"bytes"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"github.com/statelite/statelite/server/internal/protocol"
)

const (
	dirPending = "pending"
	dirAcked   = "acked"
	dirFailed  = "failed"
)

type Spool struct {
	root string
}

func NewSpool(root string) (*Spool, error) {
	for _, d := range []string{dirPending, dirAcked, dirFailed} {
		if err := os.MkdirAll(filepath.Join(root, d), 0o750); err != nil {
			return nil, fmt.Errorf("spool dir %s: %w", d, err)
		}
	}
	return &Spool{root: root}, nil
}

func (sp *Spool) Writable() bool {
	f, err := os.CreateTemp(filepath.Join(sp.root, dirPending), ".probe-*")
	if err != nil {
		return false
	}
	name := f.Name()
	f.Close()
	os.Remove(name)
	return true
}

// Write persists a finished session. The file is fsynced and renamed into pending/ before the
// session counts as done, so a crash after this point never loses measurement data (CLAUDE.md rule 6).
func (sp *Spool) Write(sid string, records []any) (string, error) {
	var buf bytes.Buffer
	if err := protocol.EncodeSpool(&buf, records); err != nil {
		return "", fmt.Errorf("encode spool %s: %w", sid, err)
	}
	dir := filepath.Join(sp.root, dirPending)
	tmp, err := os.CreateTemp(dir, ".tmp-"+sid+"-*")
	if err != nil {
		return "", fmt.Errorf("create spool %s: %w", sid, err)
	}
	tmpName := tmp.Name()
	if _, err := tmp.Write(buf.Bytes()); err != nil {
		tmp.Close()
		os.Remove(tmpName)
		return "", fmt.Errorf("write spool %s: %w", sid, err)
	}
	if err := tmp.Sync(); err != nil {
		tmp.Close()
		os.Remove(tmpName)
		return "", fmt.Errorf("fsync spool %s: %w", sid, err)
	}
	if err := tmp.Close(); err != nil {
		os.Remove(tmpName)
		return "", fmt.Errorf("close spool %s: %w", sid, err)
	}
	final := filepath.Join(dir, sid+".slr")
	if err := os.Rename(tmpName, final); err != nil {
		return "", fmt.Errorf("rename spool %s: %w", sid, err)
	}
	if d, err := os.Open(dir); err == nil {
		_ = d.Sync()
		d.Close()
	}
	return final, nil
}

func (sp *Spool) Pending() ([]string, error) {
	return sp.list(dirPending)
}

func (sp *Spool) Count(state string) int {
	files, _ := sp.list(state)
	return len(files)
}

func (sp *Spool) OldestAge(state string, now time.Time) (time.Duration, bool) {
	files, err := sp.list(state)
	if err != nil || len(files) == 0 {
		return 0, false
	}
	info, err := os.Stat(files[0])
	if err != nil {
		return 0, false
	}
	return now.Sub(info.ModTime()), true
}

func (sp *Spool) list(state string) ([]string, error) {
	entries, err := os.ReadDir(filepath.Join(sp.root, state))
	if err != nil {
		return nil, fmt.Errorf("read spool %s: %w", state, err)
	}
	type item struct {
		path string
		mod  time.Time
	}
	var items []item
	for _, e := range entries {
		if e.IsDir() || !strings.HasSuffix(e.Name(), ".slr") {
			continue
		}
		info, err := e.Info()
		if err != nil {
			continue
		}
		items = append(items, item{filepath.Join(sp.root, state, e.Name()), info.ModTime()})
	}
	sort.Slice(items, func(i, j int) bool { return items[i].mod.Before(items[j].mod) })
	out := make([]string, len(items))
	for i, it := range items {
		out[i] = it.path
	}
	return out, nil
}

func (sp *Spool) Move(path, state string) error {
	dest := filepath.Join(sp.root, state, filepath.Base(path))
	if err := os.Rename(path, dest); err != nil {
		return fmt.Errorf("move spool to %s: %w", state, err)
	}
	now := time.Now()
	_ = os.Chtimes(dest, now, now)
	return nil
}

func (sp *Spool) PruneAcked(retention time.Duration, now time.Time) int {
	files, _ := sp.list(dirAcked)
	removed := 0
	for _, f := range files {
		info, err := os.Stat(f)
		if err == nil && now.Sub(info.ModTime()) > retention {
			if os.Remove(f) == nil {
				removed++
			}
		}
	}
	return removed
}

func (sp *Spool) Resend(since time.Duration, now time.Time) (int, error) {
	files, err := sp.list(dirAcked)
	if err != nil {
		return 0, err
	}
	moved := 0
	for _, f := range files {
		info, err := os.Stat(f)
		if err != nil || now.Sub(info.ModTime()) > since {
			continue
		}
		if err := sp.Move(f, dirPending); err != nil {
			return moved, err
		}
		moved++
	}
	return moved, nil
}

func sidFromPath(path string) string {
	return strings.TrimSuffix(filepath.Base(path), ".slr")
}
