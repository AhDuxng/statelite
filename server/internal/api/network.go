package api

import (
	"net/http"
	"net/netip"
	"time"

	"github.com/statelite/statelite/server/internal/aggregate"
	"github.com/statelite/statelite/server/internal/store"
)

const networkChangeLimit = 200

type networkPrefixJSON struct {
	Prefix    string     `json:"prefix"`
	Family    int        `json:"family"`
	Region    *string    `json:"region"`
	City      *string    `json:"city"`
	Pop       *string    `json:"pop"`
	FirstSeen *time.Time `json:"firstSeen"`
	Baseline  bool       `json:"baseline"`
}

type networkChangeJSON struct {
	ObservedAt  time.Time `json:"observedAt"`
	Kind        string    `json:"kind"`
	Prefix      string    `json:"prefix"`
	Family      int       `json:"family"`
	Country     string    `json:"country"`
	Region      *string   `json:"region"`
	City        *string   `json:"city"`
	Pop         *string   `json:"pop"`
	PrevCountry *string   `json:"prevCountry"`
	PrevRegion  *string   `json:"prevRegion"`
	PrevCity    *string   `json:"prevCity"`
	PrevPop     *string   `json:"prevPop"`
}

func ipFamily(p netip.Prefix) int {
	if p.Addr().Is4() {
		return 4
	}
	return 6
}

func (s *Server) handleNetwork(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := dbCtx(r)
	defer cancel()
	view, err := s.store.Network(ctx, aggregate.CountryVN, networkChangeLimit)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"country": aggregate.CountryVN, "snapshotAt": view.SnapshotAt, "trackedSince": view.TrackedSince,
		"prefixes": networkPrefixes(view.Prefixes), "changes": networkChanges(view.Changes),
	})
}

func networkPrefixes(list []store.NetworkPrefix) []networkPrefixJSON {
	out := make([]networkPrefixJSON, 0, len(list))
	for _, p := range list {
		out = append(out, networkPrefixJSON{Prefix: p.Prefix.String(), Family: ipFamily(p.Prefix), Region: p.Region, City: p.City, Pop: p.Pop, FirstSeen: p.FirstSeen, Baseline: p.Baseline})
	}
	return out
}

func networkChanges(list []store.NetworkChange) []networkChangeJSON {
	out := make([]networkChangeJSON, 0, len(list))
	for _, c := range list {
		out = append(out, networkChangeJSON{
			ObservedAt: c.ObservedAt, Kind: c.Kind, Prefix: c.Prefix.String(), Family: ipFamily(c.Prefix), Country: c.Country,
			Region: c.Region, City: c.City, Pop: c.Pop,
			PrevCountry: c.PrevCountry, PrevRegion: c.PrevRegion, PrevCity: c.PrevCity, PrevPop: c.PrevPop,
		})
	}
	return out
}
