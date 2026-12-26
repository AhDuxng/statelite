package api

import (
	"crypto/rand"
	"encoding/json"
	"errors"
	"math/big"
	"net/http"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/statelite/statelite/server/internal/jobs"
	"github.com/statelite/statelite/server/internal/netclass"
	"github.com/statelite/statelite/server/internal/protocol"
	"github.com/statelite/statelite/server/internal/store"
	"github.com/statelite/statelite/server/internal/token"
	"github.com/statelite/statelite/server/internal/useragent"
)

type pgxTx = pgx.Tx

type createSessionRequest struct {
	NodeID         *string `json:"nodeId"`
	Mode           string  `json:"mode"`
	ConsentVersion string  `json:"consentVersion"`
	EngineVersion  string  `json:"engineVersion"`
	Series         bool    `json:"series"`
	Client         struct {
		CPUCores *int    `json:"cpuCores"`
		Platform *string `json:"platform"`
	} `json:"client"`
}

func (s *Server) handleCreateSession(w http.ResponseWriter, r *http.Request) {
	var req createSessionRequest
	if err := decodeJSON(w, r, &req); err != nil || !protocol.ValidMode(req.Mode) || req.ConsentVersion == "" ||
		len(req.ConsentVersion) > 32 || req.EngineVersion == "" || len(req.EngineVersion) > 32 {
		s.writeError(w, r, http.StatusBadRequest, "invalid_request", "mode, consentVersion and engineVersion are required")
		return
	}
	ip, ok := s.clientIP(r)
	if !ok {
		s.writeError(w, r, http.StatusBadRequest, "invalid_request", "cannot determine client address")
		return
	}
	table := s.table.Load()
	class, ok := table.Classify(ip)
	if !ok {
		s.writeError(w, r, http.StatusForbidden, "not_starlink", "measurements are only available on Starlink")
		return
	}
	now := time.Now()
	if allowed, retry := s.sessionIP.Allow(rateKey(ip), now); !allowed {
		s.rateLimited(w, r, retry)
		return
	}
	deviceID, err := s.ensureDevice(w, r)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if allowed, retry := s.sessionDevice.Allow(deviceID, now); !allowed {
		s.rateLimited(w, r, retry)
		return
	}
	ctx, cancel := dbCtx(r)
	defer cancel()
	client := rateKey(ip)
	node, err := s.pickNode(r, req.NodeID, now, client, req.Series)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if node == nil {
		w.Header().Set("Retry-After", "30")
		s.writeError(w, r, http.StatusServiceUnavailable, "node_busy", "no measurement node has a free slot")
		return
	}
	if req.Series && !s.useSeriesTest(w, r) {
		return
	}
	sessionID := uuid.NewString()
	shareID, err := newShareID()
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	paramsJSON, _ := json.Marshal(s.params)
	ua := useragent.Parse(r.UserAgent())
	clientJSON, _ := json.Marshal(map[string]any{"browser": ua.Browser, "browserMajor": ua.Major, "os": ua.OS, "cpuCores": req.Client.CPUCores, "platform": truncate(req.Client.Platform, 32)})
	ns := store.NewSession{
		ID: sessionID, DeviceID: deviceID, NodeID: node.ID, Mode: req.Mode, NetLabel: class.NetLabel,
		IPFamily: 4, Params: paramsJSON, ProtocolVersion: protocol.Version, EngineVersion: req.EngineVersion,
		Client: clientJSON, ConsentVersion: req.ConsentVersion, ShareID: shareID, ASN: class.ASN,
	}
	if ip.Is6() {
		ns.IPFamily = 6
	}
	if class.Prefix != nil {
		prefix := class.Prefix.Prefix
		country := class.Prefix.Country
		snapshot := table.SnapshotID
		ns.GeofeedPrefix, ns.GeofeedCountry, ns.GeofeedSnapshotID = &prefix, &country, &snapshot
		if class.Prefix.Pop != "" {
			pop := class.Prefix.Pop
			ns.Pop = &pop
		}
	}
	if err := s.store.CreateSession(ctx, ns); err != nil {
		s.internalError(w, r, err)
		return
	}
	s.reservations.add(client, sessionID, now)
	signed, err := s.signer.Sign(token.Claims{Sid: sessionID, Nid: node.ID, Cip: netclass.ClientPrefix(ip), Net: class.NetLabel, Mode: req.Mode, Prm: s.params}, now)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	s.logger.Info("session issued", "sessionId", sessionID, "nodeId", node.ID, "netLabel", class.NetLabel, "mode", req.Mode)
	writeJSON(w, http.StatusCreated, map[string]any{
		"sessionId": sessionID, "shareId": shareID, "token": signed, "node": s.toNodeJSON(*node, now),
		"params": s.params, "netLabel": class.NetLabel, "mode": req.Mode, "dataEstimateMb": s.dataEstimateMb(req.Mode),
	})
}

func (s *Server) dataEstimateMb(mode string) float64 {
	p := s.params
	total := 0.0
	for _, phase := range protocol.PhasesForMode(mode) {
		switch phase {
		case protocol.PhaseDownload:
			total += s.cfg.EstimateDlMbps * float64(p.DlDurationMs) / 1000 / 8
		case protocol.PhaseUpload:
			total += s.cfg.EstimateUlMbps * float64(p.UlDurationMs) / 1000 / 8
		case protocol.PhaseBrowse:
			total += 2.5 * float64(p.BrowseRuns)
		case protocol.PhaseStream:
			total += 16 * float64(p.StreamDurationMs) / 1000 / 8
		}
	}
	return float64(int(total + 0.5))
}

func newShareID() (string, error) {
	const alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"
	b := make([]byte, 10)
	for i := range b {
		n, err := rand.Int(rand.Reader, big.NewInt(int64(len(alphabet))))
		if err != nil {
			return "", err
		}
		b[i] = alphabet[n.Int64()]
	}
	return string(b), nil
}

func truncate(s *string, n int) *string {
	if s == nil || len(*s) <= n {
		return s
	}
	v := (*s)[:n]
	return &v
}

type contextRequest struct {
	Lat             *float64 `json:"lat"`
	Lon             *float64 `json:"lon"`
	AccuracyM       *float64 `json:"accuracyM"`
	LocSource       *string  `json:"locSource"`
	ProvinceCode    *string  `json:"provinceCode"`
	ConnectionType  *string  `json:"connectionType"`
	PurchaseChannel *string  `json:"purchaseChannel"`
}

func oneOf(v *string, allowed ...string) bool {
	if v == nil {
		return true
	}
	for _, a := range allowed {
		if *v == a {
			return true
		}
	}
	return false
}

func validContext(req contextRequest) bool {
	validCoords := (req.Lat == nil) == (req.Lon == nil) &&
		(req.Lat == nil || (*req.Lat >= -90 && *req.Lat <= 90 && *req.Lon >= -180 && *req.Lon <= 180))
	byProvince := req.LocSource != nil && *req.LocSource == "province"
	return validCoords && oneOf(req.LocSource, "gps", "network", "pin", "province") &&
		oneOf(req.ConnectionType, "wifi", "ethernet", "cellular", "unknown") && oneOf(req.PurchaseChannel, "starlink", "viettel", "fpt", "skip") &&
		(req.Lat == nil || req.LocSource != nil) && byProvince == (req.ProvinceCode != nil) && (!byProvince || req.Lat == nil)
}

func (s *Server) handleContext(w http.ResponseWriter, r *http.Request) {
	deviceID, ok := s.requireDevice(w, r)
	if !ok {
		return
	}
	var req contextRequest
	if err := decodeJSON(w, r, &req); err != nil {
		s.writeError(w, r, http.StatusBadRequest, "invalid_request", "invalid json")
		return
	}
	if !validContext(req) {
		s.writeError(w, r, http.StatusBadRequest, "invalid_request", "invalid context fields")
		return
	}
	sessionID := r.PathValue("id")
	if uuid.Validate(sessionID) != nil {
		s.writeError(w, r, http.StatusNotFound, "not_found", "session not found")
		return
	}
	ctx, cancel := dbCtx(r)
	defer cancel()
	if req.Lat != nil && *req.LocSource == "pin" {
		conflict, err := s.store.PinCountryConflict(ctx, sessionID, deviceID, *req.Lat, *req.Lon)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		if conflict {
			s.writeError(w, r, http.StatusUnprocessableEntity, "pin_country_mismatch", "the pin lies in a different country from the connection")
			return
		}
	}
	if req.ProvinceCode != nil {
		if err := s.store.SetProvince(ctx, sessionID, deviceID, *req.ProvinceCode); err != nil {
			switch {
			case errors.Is(err, store.ErrUnknownProvince):
				s.writeError(w, r, http.StatusBadRequest, "invalid_request", "unknown province")
			case errors.Is(err, store.ErrNotFound):
				s.writeError(w, r, http.StatusNotFound, "not_found", "session not found")
			default:
				s.internalError(w, r, err)
			}
			return
		}
	}
	c := store.SessionContext{Lat: req.Lat, Lon: req.Lon, AccuracyM: req.AccuracyM, LocSource: req.LocSource, ConnectionType: req.ConnectionType}
	if req.PurchaseChannel != nil && *req.PurchaseChannel != "skip" {
		c.PurchaseChannel = req.PurchaseChannel
		if err := s.store.SetPurchaseChannel(ctx, deviceID, *req.PurchaseChannel); err != nil {
			s.internalError(w, r, err)
			return
		}
	}
	if err := s.store.SetContext(ctx, sessionID, deviceID, c); err != nil {
		if errors.Is(err, store.ErrNotFound) {
			s.writeError(w, r, http.StatusNotFound, "not_found", "session not found")
			return
		}
		s.internalError(w, r, err)
		return
	}
	if req.Lat != nil || req.ProvinceCode != nil {
		s.scheduleAggregate(r)
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) scheduleAggregate(r *http.Request) {
	if s.river == nil {
		return
	}
	ctx, cancel := dbCtx(r)
	defer cancel()
	if _, err := s.river.Insert(ctx, jobs.AggregateArgs{}, jobs.AggregateSoon(time.Now())); err != nil {
		s.logger.Warn("schedule aggregate", "sessionId", r.PathValue("id"), "err", err)
	}
}

func nilIfEmpty(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

func (s *Server) handleDeleteSession(w http.ResponseWriter, r *http.Request) {
	deviceID, ok := s.requireDevice(w, r)
	if !ok {
		return
	}
	ctx, cancel := dbCtx(r)
	defer cancel()
	if err := s.store.DeleteSession(ctx, r.PathValue("id"), deviceID); err != nil {
		if errors.Is(err, store.ErrNotFound) {
			s.writeError(w, r, http.StatusNotFound, "not_found", "session not found")
			return
		}
		s.internalError(w, r, err)
		return
	}
	s.logger.Info("session deleted", "sessionId", r.PathValue("id"))
	s.scheduleAggregate(r)
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) handleVisibility(w http.ResponseWriter, r *http.Request) {
	if !s.cfg.AllowHidePoint {
		s.writeError(w, r, http.StatusForbidden, "forbidden", "hiding points is not enabled")
		return
	}
	deviceID, ok := s.requireDevice(w, r)
	if !ok {
		return
	}
	var req struct {
		HidePoint bool `json:"hidePoint"`
	}
	if err := decodeJSON(w, r, &req); err != nil {
		s.writeError(w, r, http.StatusBadRequest, "invalid_request", "invalid json")
		return
	}
	ctx, cancel := dbCtx(r)
	defer cancel()
	if err := s.store.SetHidePoint(ctx, r.PathValue("id"), deviceID, req.HidePoint); err != nil {
		s.writeError(w, r, http.StatusNotFound, "not_found", "session not found")
		return
	}
	s.scheduleAggregate(r)
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) handleDeleteMe(w http.ResponseWriter, r *http.Request) {
	deviceID, ok := s.requireDevice(w, r)
	if !ok {
		return
	}
	ctx, cancel := dbCtx(r)
	defer cancel()
	if err := s.store.DeleteDevice(ctx, deviceID); err != nil {
		s.internalError(w, r, err)
		return
	}
	s.scheduleAggregate(r)
	http.SetCookie(w, &http.Cookie{Name: deviceCookie, Value: "", Path: "/", MaxAge: -1, HttpOnly: true, Secure: s.cfg.CookieSecure, SameSite: http.SameSiteLaxMode})
	w.WriteHeader(http.StatusNoContent)
}
