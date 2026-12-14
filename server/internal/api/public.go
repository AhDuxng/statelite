package api

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"sort"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/statelite/statelite/server/internal/aggregate"
	"github.com/statelite/statelite/server/internal/interpret"
	"github.com/statelite/statelite/server/internal/jobs"
	"github.com/statelite/statelite/server/internal/netclass"
	"github.com/statelite/statelite/server/internal/protocol"
	"github.com/statelite/statelite/server/internal/store"
	"github.com/statelite/statelite/server/internal/useragent"
)

func (s *Server) handleConnection(w http.ResponseWriter, r *http.Request) {
	ip, ok := s.clientIP(r)
	if !ok {
		s.writeError(w, r, http.StatusBadRequest, "invalid_request", "cannot determine client address")
		return
	}
	if allowed, retry := s.connectionIP.Allow(ip.String(), time.Now()); !allowed {
		s.rateLimited(w, r, retry)
		return
	}
	ua := useragent.Parse(r.UserAgent())
	family := 4
	if ip.Is6() {
		family = 6
	}
	out := map[string]any{
		"ip": ip.String(), "maskedIp": netclass.MaskIP(ip), "ipFamily": family, "isStarlink": false, "canMeasure": false,
		"isp": nil, "asn": nil, "netLabel": nil, "pop": nil, "prefix": nil, "country": nil,
		"browser": nilIfEmpty(strings.TrimSpace(ua.Browser + " " + ua.Major)), "os": nilIfEmpty(ua.OS),
	}
	table := s.table.Load()
	if _, ok := table.Classify(ip); ok {
		out["canMeasure"] = true
	}
	if p := table.Lookup(ip); p != nil {
		label := protocol.NetStarlinkRoaming
		if p.Country == "VN" {
			label = protocol.NetStarlinkVN
		}
		out["isStarlink"], out["isp"], out["asn"], out["netLabel"] = true, "Starlink", netclass.StarlinkASN, label
		out["prefix"], out["country"], out["pop"] = p.Prefix.String(), p.Country, nilIfEmpty(p.Pop)
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) handleMethodology(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{
		"engineVersion": s.cfg.EngineVersion, "calcVersion": protocol.CalcVersion, "protocolVersion": protocol.Version,
		"params": s.params, "featureInterpretation": s.cfg.FeatureInterpret, "thresholds": s.thresholds,
	})
}

func (s *Server) handleInsights(w http.ResponseWriter, r *http.Request) {
	if !s.cfg.FeatureInterpret || s.thresholds == nil {
		writeJSON(w, http.StatusOK, map[string]any{"enabled": false, "needs": []any{}})
		return
	}
	id := r.PathValue("id")
	if uuid.Validate(id) != nil {
		s.writeError(w, r, http.StatusNotFound, "not_found", "session not found")
		return
	}
	ctx, cancel := dbCtx(r)
	defer cancel()
	v, err := s.store.GetSession(ctx, id)
	if err != nil || v.Result == nil {
		s.writeError(w, r, http.StatusNotFound, "not_found", "session not found")
		return
	}
	res := v.Result
	ratings := s.thresholds.Evaluate(interpret.Measured{DlMbps: res.DlMbpsSteady, UlMbps: res.UlMbpsSteady, RttIdleMs: res.RttIdleP50, RttLoadedMs: res.RttDlP50, JitterMs: res.JitterMs})
	writeJSON(w, http.StatusOK, map[string]any{"enabled": true, "needs": ratings})
}

func (s *Server) statRows(r *http.Request) ([]store.StatRow, error) {
	s.compareMu.Lock()
	defer s.compareMu.Unlock()
	now := time.Now()
	if now.Before(s.compareUntil) {
		return s.compareRows, nil
	}
	ctx, cancel := dbCtx(r)
	defer cancel()
	rows, err := s.store.StatRows(ctx, aggregate.CompareSince(now, s.location))
	if err != nil {
		return nil, err
	}
	s.compareRows, s.compareUntil = rows, now.Add(5*time.Minute)
	return rows, nil
}

func (s *Server) handleCompare(w http.ResponseWriter, r *http.Request) {
	metricName := map[string]string{"dl": "dl_mbps", "ul": "ul_mbps", "rtt": "rtt_idle_ms"}[r.URL.Query().Get("metric")]
	scope := r.URL.Query().Get("scope")
	if scope == "" {
		scope = "province"
	}
	id := r.PathValue("id")
	if metricName == "" || (scope != "province" && scope != "vn") || uuid.Validate(id) != nil {
		s.writeError(w, r, http.StatusBadRequest, "invalid_request", "metric must be dl|ul|rtt, scope province|vn")
		return
	}
	ctx, cancel := dbCtx(r)
	defer cancel()
	v, err := s.store.GetSession(ctx, id)
	if err != nil || v.Result == nil {
		s.writeError(w, r, http.StatusNotFound, "not_found", "session not found")
		return
	}
	rows, err := s.statRows(r)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	metric, _ := aggregate.MetricByName(metricName)
	value := map[string]*float64{"dl_mbps": v.Result.DlMbpsSteady, "ul_mbps": v.Result.UlMbpsSteady, "rtt_idle_ms": v.Result.RttIdleP50}[metricName]
	res := aggregate.Compare(rows, aggregate.CompareInput{
		DeviceID: v.DeviceID, NetLabel: v.NetLabel, ProvinceCode: v.ProvinceCode, CountryCode: v.CountryCode, GeofeedCountry: v.GeofeedCountry,
		Scope: scope, Metric: metric, LowerIsBetter: metricName == "rtt_idle_ms", Value: value, Now: time.Now(), Location: s.location,
	})
	groups := make([]map[string]any, 0, len(res.Groups))
	for _, g := range res.Groups {
		groups = append(groups, map[string]any{"key": g.Key, "median": g.Median, "nDevices": g.NDevices, "nSessions": g.NSessions})
	}
	var monthMax any
	if res.MonthMax != nil {
		monthMax = map[string]any{"value": *res.MonthMax, "nSessions": res.MonthMaxN}
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"metric": r.URL.Query().Get("metric"), "scope": scope, "scopeUsed": res.ScopeUsed, "countryCode": nilIfEmpty(res.CountryCode), "provinceCode": v.ProvinceCode,
		"value": value, "percentile": res.Percentile, "nDevices": res.NDevices, "groups": groups, "monthMax": monthMax, "windowDays": aggregate.CompareWindowDays,
	})
}

func (s *Server) handleReports(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := dbCtx(r)
	defer cancel()
	months, err := s.store.MonthAggregates(ctx)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	periods := make([]map[string]any, 0)
	for _, m := range months {
		if m.Code == aggregate.CountryVN && m.Metric == "dl_mbps" {
			periods = append(periods, map[string]any{"period": m.Period, "nDevices": m.NDevices})
		}
	}
	sort.Slice(periods, func(i, j int) bool { return periods[i]["period"].(string) > periods[j]["period"].(string) })
	writeJSON(w, http.StatusOK, map[string]any{"periods": periods})
}

type reportRow struct {
	Code      string   `json:"code"`
	NameVi    string   `json:"nameVi"`
	NameEn    string   `json:"nameEn"`
	NDevices  int      `json:"nDevices"`
	NSessions int      `json:"nSessions"`
	DlMbps    *float64 `json:"dlMbps"`
	UlMbps    *float64 `json:"ulMbps"`
	RttMs     *float64 `json:"rttMs"`
}

func (s *Server) handleReport(w http.ResponseWriter, r *http.Request) {
	period := r.PathValue("period")
	if _, err := time.Parse("2006-01", period); err != nil {
		s.writeError(w, r, http.StatusNotFound, "not_found", "unknown period")
		return
	}
	ctx, cancel := dbCtx(r)
	defer cancel()
	months, err := s.store.MonthAggregates(ctx)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	names, err := s.store.Provinces(ctx)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	names[aggregate.CountryVN] = [2]string{"Cả nước", "Vietnam"}
	rows := map[string]map[string]*reportRow{}
	for _, m := range months {
		byCode, ok := rows[m.Period]
		if !ok {
			byCode = map[string]*reportRow{}
			rows[m.Period] = byCode
		}
		row, ok := byCode[m.Code]
		if !ok {
			n := names[m.Code]
			row = &reportRow{Code: m.Code, NameVi: n[0], NameEn: n[1]}
			byCode[m.Code] = row
		}
		switch m.Metric {
		case "dl_mbps":
			row.DlMbps, row.NDevices, row.NSessions = m.P50, m.NDevices, m.NSessions
		case "ul_mbps":
			row.UlMbps = m.P50
		case "rtt_idle_ms":
			row.RttMs = m.P50
		}
	}
	current, ok := rows[period]
	if !ok || current[aggregate.CountryVN] == nil {
		s.writeError(w, r, http.StatusNotFound, "not_found", "no data for period")
		return
	}
	provinces := make([]*reportRow, 0)
	for code, row := range current {
		if code != aggregate.CountryVN {
			provinces = append(provinces, row)
		}
	}
	sort.Slice(provinces, func(i, j int) bool { return provinces[i].NDevices > provinces[j].NDevices })
	var trend []map[string]any
	for p, byCode := range rows {
		if vn := byCode[aggregate.CountryVN]; vn != nil {
			trend = append(trend, map[string]any{"period": p, "nDevices": vn.NDevices, "dlMbps": vn.DlMbps, "ulMbps": vn.UlMbps, "rttMs": vn.RttMs})
		}
	}
	sort.Slice(trend, func(i, j int) bool { return trend[i]["period"].(string) < trend[j]["period"].(string) })
	writeJSON(w, http.StatusOK, map[string]any{"period": period, "calcVersion": protocol.CalcVersion, "national": current[aggregate.CountryVN], "provinces": provinces, "trend": trend})
}

func (s *Server) authorizeNode(w http.ResponseWriter, r *http.Request, nodeID string) bool {
	key := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
	ctx, cancel := dbCtx(r)
	defer cancel()
	hash, err := s.store.NodeKeyHash(ctx, nodeID)
	sum := sha256.Sum256([]byte(key))
	if err != nil || key == "" || subtle.ConstantTimeCompare(hash, sum[:]) != 1 {
		s.writeError(w, r, http.StatusUnauthorized, "node_unauthorized", "invalid node credentials")
		return false
	}
	return true
}

const maxSpoolBytes = 20 << 20

func (s *Server) handleIngest(w http.ResponseWriter, r *http.Request) {
	nodeID := r.Header.Get("X-Node-Id")
	sid := r.PathValue("sid")
	if !s.authorizeNode(w, r, nodeID) {
		return
	}
	if uuid.Validate(sid) != nil {
		s.writeError(w, r, http.StatusNotFound, "not_found", "unknown session")
		return
	}
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxSpoolBytes))
	if err != nil {
		s.writeError(w, r, http.StatusRequestEntityTooLarge, "invalid_spool", "spool too large or unreadable")
		return
	}
	sum := sha256.Sum256(body)
	claimed, err := hex.DecodeString(r.Header.Get("X-Content-SHA256"))
	if err != nil || subtle.ConstantTimeCompare(claimed, sum[:]) != 1 {
		s.writeError(w, r, http.StatusUnprocessableEntity, "invalid_spool", "sha256 mismatch")
		return
	}
	ctx, cancel := dbCtx(r)
	defer cancel()
	info, existing, err := s.store.SessionForIngest(ctx, sid)
	if errors.Is(err, store.ErrNotFound) || (err == nil && info.NodeID != nodeID) {
		s.writeError(w, r, http.StatusNotFound, "not_found", "unknown session for this node")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if existing != nil {
		if subtle.ConstantTimeCompare(existing, sum[:]) == 1 {
			w.WriteHeader(http.StatusOK)
			return
		}
		s.writeError(w, r, http.StatusConflict, "raw_conflict", "different raw data already stored")
		return
	}
	if info.Status == "deleted" {
		w.WriteHeader(http.StatusOK)
		return
	}
	sp, err := protocol.DecodeSpool(body)
	if err != nil || sp.Header.Sid != sid || sp.Header.Nid != nodeID || sp.Header.Format != protocol.SpoolFormat {
		s.writeError(w, r, http.StatusUnprocessableEntity, "invalid_spool", "spool header does not match session")
		return
	}
	err = s.store.IngestRaw(ctx, sid, nodeID, sum[:], body, sp.Header.Format, func(ctx2 context.Context, tx pgx.Tx) error {
		_, err := s.river.InsertTx(ctx2, tx, jobs.ComputeResultArgs{SessionID: sid}, nil)
		return err
	})
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	s.logger.Info("raw ingested", "sessionId", sid, "nodeId", nodeID, "bytes", len(body))
	w.WriteHeader(http.StatusCreated)
}

type heartbeatRef struct {
	Target      string    `json:"target"`
	At          time.Time `json:"at"`
	Sent        int       `json:"sent"`
	Received    int       `json:"received"`
	RttMinMs    *float64  `json:"rttMinMs"`
	RttMedianMs *float64  `json:"rttMedianMs"`
}

type RefTarget struct {
	ID   string `json:"id"`
	Addr string `json:"addr"`
}

const maxHeartbeatRefs = 32

func (s *Server) handleHeartbeat(w http.ResponseWriter, r *http.Request) {
	nodeID := r.PathValue("nid")
	if !s.authorizeNode(w, r, nodeID) {
		return
	}
	var raw json.RawMessage
	var hb struct {
		Refs []heartbeatRef `json:"refs"`
	}
	if err := decodeJSON(w, r, &raw); err != nil || json.Unmarshal(raw, &hb) != nil || len(hb.Refs) > maxHeartbeatRefs {
		s.writeError(w, r, http.StatusBadRequest, "invalid_request", "invalid json")
		return
	}
	var stored map[string]any
	_ = json.Unmarshal(raw, &stored)
	delete(stored, "refs")
	payload, _ := json.Marshal(stored)
	samples := make([]store.RefSample, 0, len(hb.Refs))
	for _, ref := range hb.Refs {
		if ref.Target == "" || len(ref.Target) > 64 || ref.Sent < 1 || ref.Sent > 100 || ref.Received < 0 || ref.Received > ref.Sent {
			continue
		}
		samples = append(samples, store.RefSample{NodeID: nodeID, Target: ref.Target, At: ref.At, Sent: ref.Sent, Received: ref.Received, RttMinMs: ref.RttMinMs, RttMedianMs: ref.RttMedianMs})
	}
	ctx, cancel := dbCtx(r)
	defer cancel()
	if err := s.store.RecordHeartbeat(ctx, nodeID, payload); err != nil {
		s.internalError(w, r, err)
		return
	}
	if err := s.store.InsertRefSamples(ctx, samples); err != nil {
		s.internalError(w, r, err)
		return
	}
	nodes, err := s.store.ListNodes(ctx)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"refTargets": refTargets(nodeID, nodes, s.cfg.RefTargets)})
}

// refTargets lists every other enabled node, then the fixed targets from REF_TARGETS (docs/11-deployment.md §7).
func refTargets(self string, nodes []store.Node, fixed []RefTarget) []RefTarget {
	out := []RefTarget{}
	for _, n := range nodes {
		if n.ID == self || !n.Enabled {
			continue
		}
		addr := n.PublicHost
		if _, _, err := net.SplitHostPort(addr); err != nil {
			addr = net.JoinHostPort(addr, "443")
		}
		out = append(out, RefTarget{ID: n.ID, Addr: addr})
	}
	return append(out, fixed...)
}
