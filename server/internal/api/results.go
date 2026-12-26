package api

import (
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/statelite/statelite/server/internal/store"
)

func (s *Server) ownedSession(w http.ResponseWriter, r *http.Request) (*store.SessionView, string, bool) {
	deviceID, ok := s.requireDevice(w, r)
	if !ok {
		return nil, "", false
	}
	id := r.PathValue("id")
	if uuid.Validate(id) != nil {
		s.writeError(w, r, http.StatusNotFound, "not_found", "session not found")
		return nil, "", false
	}
	ctx, cancel := dbCtx(r)
	defer cancel()
	v, err := s.store.GetSession(ctx, id)
	if err != nil || v.DeviceID != deviceID {
		if err != nil && !errors.Is(err, store.ErrNotFound) {
			s.internalError(w, r, err)
			return nil, "", false
		}
		s.writeError(w, r, http.StatusNotFound, "not_found", "session not found")
		return nil, "", false
	}
	return v, deviceID, true
}

func (s *Server) handleGetSession(w http.ResponseWriter, r *http.Request) {
	v, _, ok := s.ownedSession(w, r)
	if !ok {
		return
	}
	s.writeView(w, v, true)
}

func (s *Server) handleShare(w http.ResponseWriter, r *http.Request) {
	shareID := r.PathValue("shareId")
	if len(shareID) != 10 {
		s.writeError(w, r, http.StatusNotFound, "not_found", "result not found")
		return
	}
	ctx, cancel := dbCtx(r)
	defer cancel()
	v, err := s.store.GetSessionByShare(ctx, shareID)
	if err != nil {
		if errors.Is(err, store.ErrNotFound) {
			s.writeError(w, r, http.StatusNotFound, "not_found", "result not found")
			return
		}
		s.internalError(w, r, err)
		return
	}
	deviceID, _ := s.currentDevice(r)
	s.writeView(w, v, deviceID == v.DeviceID)
}

func (s *Server) writeView(w http.ResponseWriter, v *store.SessionView, isOwner bool) {
	if v.Status != "computed" || v.Result == nil {
		pending := map[string]any{"status": v.Status, "shareId": v.ShareID}
		if isOwner {
			pending["sessionId"] = v.ID
		}
		writeJSON(w, http.StatusAccepted, pending)
		return
	}
	writeJSON(w, http.StatusOK, s.resultJSON(v, isOwner))
}

func (s *Server) resultJSON(v *store.SessionView, isOwner bool) map[string]any {
	res := v.Result
	flags := append([]string{}, res.Flags...)
	if v.CountryCode != nil && v.GeofeedCountry != nil && *v.CountryCode != *v.GeofeedCountry {
		flags = append(flags, "country_mismatch")
	}
	var client struct {
		Browser string `json:"browser"`
		Major   string `json:"browserMajor"`
		OS      string `json:"os"`
	}
	_ = json.Unmarshal(v.Client, &client)
	browser := strings.TrimSpace(client.Browser + " " + client.Major)
	out := map[string]any{
		"sessionId": nil, "shareId": v.ShareID, "status": "computed", "createdAt": v.CreatedAt.UTC().Format(time.RFC3339),
		"nodeId": v.NodeID, "nodeName": v.NodeName, "nodeCity": v.NodeCity, "mode": v.Mode, "netLabel": v.NetLabel, "pop": v.Pop,
		"provinceCode": v.ProvinceCode, "provinceNameVi": v.ProvinceNameVi, "provinceNameEn": v.ProvinceNameEn,
		"countryCode": v.CountryCode, "locAccuracyM": v.LocAccuracyM, "locSource": v.LocSource, "connectionType": v.ConnectionType,
		"browser": nilIfEmpty(browser), "os": nilIfEmpty(client.OS), "engineVersion": v.EngineVersion,
		"calcVersion": res.CalcVersion, "ccAlgo": res.CcAlgo, "isFullTest": res.IsFullTest, "flags": flags,
		"metrics": metricsJSON(res), "series": json.RawMessage(nullJSON(res.Series)),
		"isOwner": isOwner, "hidePoint": v.HidePoint, "allowHidePoint": s.cfg.AllowHidePoint, "threadId": v.ThreadID,
	}
	if isOwner {
		out["sessionId"] = v.ID
	}
	return out
}

func metricsJSON(r *store.ResultRow) map[string]any {
	return map[string]any{
		"dlMbpsMean": r.DlMbpsMean, "dlMbpsSteady": r.DlMbpsSteady, "dlMbpsP10": r.DlMbpsP10, "dlMbpsP90": r.DlMbpsP90,
		"ulMbpsMean": r.UlMbpsMean, "ulMbpsSteady": r.UlMbpsSteady, "ulMbpsP10": r.UlMbpsP10, "ulMbpsP90": r.UlMbpsP90,
		"rttIdleMin": r.RttIdleMin, "rttIdleMean": r.RttIdleMean, "rttIdleP50": r.RttIdleP50, "rttIdleP95": r.RttIdleP95,
		"rttDlP50": r.RttDlP50, "rttDlP95": r.RttDlP95, "rttDlMean": r.RttDlMean,
		"rttUlP50": r.RttUlP50, "rttUlP95": r.RttUlP95, "rttUlMean": r.RttUlMean,
		"rttDlIncrease": diff(r.RttDlMean, r.RttIdleMin), "rttUlIncrease": diff(r.RttUlMean, r.RttIdleMin),
		"bufferDelayPctDl": r.BufferDelayPctDl, "bufferDelayPctUl": r.BufferDelayPctUl,
		"jitterMs": r.JitterMs, "pdvMs": r.PdvMs, "probeLossPct": r.ProbeLossPct, "tcpEfficiencyPctDl": r.TCPEfficiencyPctDl,
		"dlLimitNetworkPct": r.DlLimitNetworkPct, "dlLimitReceiverPct": r.DlLimitReceiverPct, "dlLimitSenderPct": r.DlLimitSenderPct,
		"lossIdlePct": r.LossIdlePct, "lossDlPct": r.LossDlPct, "lossUlPct": r.LossUlPct,
		"lossDownPct": r.LossDownPct, "lossUpPct": r.LossUpPct, "popRttMs": r.PopRttMs, "accessRttMs": r.AccessRttMs,
		"dlStreamsUsed": r.DlStreamsUsed, "ulStreamsUsed": r.UlStreamsUsed, "browseMsMedian": r.BrowseMsMedian,
		"streamStartupMs": r.StreamStartupMs, "streamStalls": r.StreamStalls, "streamStallMs": r.StreamStallMs,
		"streamMaxLevel": r.StreamMaxLevel, "streamNativeHls": r.StreamNativeHls, "dataUsedMb": r.DataUsedMb,
	}
}

func diff(a, b *float64) *float64 {
	if a == nil || b == nil {
		return nil
	}
	v := *a - *b
	return &v
}

func nullJSON(raw json.RawMessage) []byte {
	if len(raw) == 0 {
		return []byte("null")
	}
	return raw
}
