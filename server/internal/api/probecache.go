package api

import (
	"sync"

	"github.com/statelite/statelite/server/internal/aggregate"
)

const maxProbeEntries = 500

// probeCache keeps the probe distributions of a test, by chart metric. Decoding the raw data takes tens of megabytes,
// so only one test is decoded at a time; the raw data of a test never changes, so an entry never goes stale.
type probeCache struct {
	mu      sync.Mutex
	entries map[string]map[string]*aggregate.Distribution
}

func (c *probeCache) get(sessionID string, load func() (map[string]*aggregate.Distribution, error)) (map[string]*aggregate.Distribution, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if entry, ok := c.entries[sessionID]; ok {
		return entry, nil
	}
	entry, err := load()
	if err != nil {
		return nil, err
	}
	if c.entries == nil || len(c.entries) >= maxProbeEntries {
		c.entries = map[string]map[string]*aggregate.Distribution{}
	}
	c.entries[sessionID] = entry
	return entry, nil
}
