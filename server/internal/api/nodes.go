package api

import (
	mrand "math/rand/v2"
	"net/http"
	"time"

	"github.com/statelite/statelite/server/internal/store"
)

type nodeJSON struct {
	ID       string   `json:"id"`
	Name     string   `json:"name"`
	City     *string  `json:"city"`
	Region   string   `json:"region"`
	Lat      *float64 `json:"lat"`
	Lon      *float64 `json:"lon"`
	Status   string   `json:"status"`
	PingURL  string   `json:"pingUrl"`
	WSBase   string   `json:"wsBase"`
	HTTPBase string   `json:"httpBase"`
}

func (s *Server) nodeStatus(n store.Node, now time.Time) string {
	if !n.Enabled {
		return "soon"
	}
	if n.LastSeenAt == nil || now.Sub(*n.LastSeenAt) > s.cfg.HeartbeatWindow {
		return "busy"
	}
	if n.MaxSessions-n.ActiveSlots <= 0 {
		return "busy"
	}
	return "ready"
}

func (s *Server) toNodeJSON(n store.Node, now time.Time) nodeJSON {
	httpBase := s.cfg.NodeScheme + "://" + n.PublicHost
	wsScheme := "wss"
	if s.cfg.NodeScheme == "http" {
		wsScheme = "ws"
	}
	return nodeJSON{ID: n.ID, Name: n.Name, City: n.City, Region: n.Region, Lat: n.Lat, Lon: n.Lon, Status: s.nodeStatus(n, now),
		PingURL: httpBase + "/v1/ping", WSBase: wsScheme + "://" + n.PublicHost, HTTPBase: httpBase}
}

func (s *Server) handleNodes(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := dbCtx(r)
	defer cancel()
	nodes, err := s.store.ListNodes(ctx, s.reservations.ignored("", time.Now()))
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	now := time.Now()
	out := make([]nodeJSON, 0, len(nodes))
	for _, n := range nodes {
		out = append(out, s.toNodeJSON(n, now))
	}
	writeJSON(w, http.StatusOK, map[string]any{"nodes": out})
}

// pickNode balances load as in docs/14 §4.2: enabled, recent heartbeat, same region, most free slots. A series never
// takes the last free slot, so somebody running a single test does not wait for it.
func (s *Server) pickNode(r *http.Request, requested *string, now time.Time, client string, series bool) (*store.Node, error) {
	ctx, cancel := dbCtx(r)
	defer cancel()
	nodes, err := s.store.ListNodes(ctx, s.reservations.ignored(client, now))
	if err != nil {
		return nil, err
	}
	region := s.cfg.DefaultNodeRegion
	if requested != nil {
		for _, n := range nodes {
			if n.ID == *requested {
				region = n.Region
			}
		}
	}
	pick := func(sameRegion bool) *store.Node {
		var best []store.Node
		bestFree := 0
		for _, n := range nodes {
			if s.nodeStatus(n, now) != "ready" || (sameRegion && n.Region != region) {
				continue
			}
			free := n.MaxSessions - n.ActiveSlots
			if series && n.MaxSessions > 1 && free < 2 {
				continue
			}
			switch {
			case free > bestFree:
				best, bestFree = []store.Node{n}, free
			case free == bestFree:
				best = append(best, n)
			}
		}
		if len(best) == 0 {
			return nil
		}
		chosen := best[mrand.IntN(len(best))]
		return &chosen
	}
	if n := pick(true); n != nil {
		return n, nil
	}
	return pick(false), nil
}
