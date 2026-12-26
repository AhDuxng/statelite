package api

import (
	"sync"
	"time"

	"github.com/statelite/statelite/server/internal/store"
)

type reservation struct {
	sessionID string
	at        time.Time
}

// reservations lets one client hold at most one slot: a session it asked for earlier stops counting once it asks
// again. Without this a client could keep every node busy by requesting sessions it never runs.
type reservations struct {
	mu       sync.Mutex
	latest   map[string]reservation
	replaced []reservation
}

func (r *reservations) add(client, sessionID string, now time.Time) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.latest == nil {
		r.latest = map[string]reservation{}
	}
	if old, ok := r.latest[client]; ok {
		r.replaced = append(r.replaced, old)
	}
	r.latest[client] = reservation{sessionID: sessionID, at: now}
}

// ignored lists the sessions that hold no slot, seen from a client about to ask for one ("" for anybody).
func (r *reservations) ignored(client string, now time.Time) []string {
	r.mu.Lock()
	defer r.mu.Unlock()
	live := r.replaced[:0]
	for _, old := range r.replaced {
		if now.Sub(old.at) < store.SlotHold {
			live = append(live, old)
		}
	}
	r.replaced = live
	for key, old := range r.latest {
		if now.Sub(old.at) >= store.SlotHold {
			delete(r.latest, key)
		}
	}
	ids := make([]string, 0, len(r.replaced)+1)
	for _, old := range r.replaced {
		ids = append(ids, old.sessionID)
	}
	if own, ok := r.latest[client]; ok {
		ids = append(ids, own.sessionID)
	}
	return ids
}
