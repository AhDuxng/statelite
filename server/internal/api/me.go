package api

import (
	"encoding/base64"
	"encoding/csv"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/statelite/statelite/server/internal/compute"
	"github.com/statelite/statelite/server/internal/protocol"
	"github.com/statelite/statelite/server/internal/store"
)

const historyPageSize = 50

func periodSince(period string, now time.Time) (*time.Time, bool) {
	switch period {
	case "", "all":
		return nil, true
	case "7d":
		t := now.AddDate(0, 0, -7)
		return &t, true
	case "30d":
		t := now.AddDate(0, 0, -30)
		return &t, true
	}
	return nil, false
}

func encodeCursor(v store.SessionView) string {
	return base64.RawURLEncoding.EncodeToString([]byte(strconv.FormatInt(v.CreatedAt.UnixNano(), 10) + "|" + v.ID))
}

func decodeCursor(raw string) (*store.HistoryCursor, bool) {
	if raw == "" {
		return nil, true
	}
	b, err := base64.RawURLEncoding.DecodeString(raw)
	if err != nil {
		return nil, false
	}
	ts, id, ok := strings.Cut(string(b), "|")
	nanos, err := strconv.ParseInt(ts, 10, 64)
	if !ok || err != nil || uuid.Validate(id) != nil {
		return nil, false
	}
	return &store.HistoryCursor{CreatedAt: time.Unix(0, nanos), ID: id}, true
}

func (s *Server) handleHistory(w http.ResponseWriter, r *http.Request) {
	deviceID, ok := s.currentDevice(r)
	if !ok {
		writeJSON(w, http.StatusOK, map[string]any{"items": []any{}, "nextCursor": nil})
		return
	}
	since, okPeriod := periodSince(r.URL.Query().Get("period"), time.Now())
	cursor, okCursor := decodeCursor(r.URL.Query().Get("cursor"))
	if !okPeriod || !okCursor {
		s.writeError(w, r, http.StatusBadRequest, "invalid_request", "invalid period or cursor")
		return
	}
	ctx, cancel := dbCtx(r)
	defer cancel()
	views, err := s.store.History(ctx, deviceID, since, cursor, historyPageSize+1)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	var next *string
	if len(views) > historyPageSize {
		views = views[:historyPageSize]
		c := encodeCursor(views[len(views)-1])
		next = &c
	}
	items := make([]map[string]any, 0, len(views))
	for _, v := range views {
		item := map[string]any{
			"sessionId": v.ID, "shareId": v.ShareID, "createdAt": v.CreatedAt.UTC().Format(time.RFC3339), "status": v.Status,
			"nodeId": v.NodeID, "mode": v.Mode, "netLabel": v.NetLabel, "provinceNameVi": v.ProvinceNameVi, "provinceNameEn": v.ProvinceNameEn,
			"dlMbps": nil, "ulMbps": nil, "rttIdleMs": nil, "flags": []string{},
		}
		if v.Result != nil {
			item["dlMbps"], item["ulMbps"], item["rttIdleMs"], item["flags"] = v.Result.DlMbpsSteady, v.Result.UlMbpsSteady, v.Result.RttIdleP50, v.Result.Flags
		}
		items = append(items, item)
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": items, "nextCursor": next})
}

func (s *Server) handleUsage(w http.ResponseWriter, r *http.Request) {
	now := time.Now().In(s.location)
	month := r.URL.Query().Get("month")
	if month == "" {
		month = now.Format("2006-01")
	}
	start, err := time.ParseInLocation("2006-01", month, s.location)
	if err != nil {
		s.writeError(w, r, http.StatusBadRequest, "invalid_request", "month must be YYYY-MM")
		return
	}
	deviceID, ok := s.currentDevice(r)
	if !ok {
		writeJSON(w, http.StatusOK, map[string]any{"month": month, "dataUsedMb": 0, "sessions": 0})
		return
	}
	ctx, cancel := dbCtx(r)
	defer cancel()
	mb, n, err := s.store.Usage(ctx, deviceID, start, start.AddDate(0, 1, 0))
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"month": month, "dataUsedMb": mb, "sessions": n})
}

// csvSafe applies the OWASP CSV-injection rule to string cells only (docs/06 §6.3).
func csvSafe(v string) string {
	if v != "" && strings.ContainsRune("=+-@\t\r", rune(v[0])) {
		return "'" + v
	}
	return v
}

func num(v *float64) string {
	if v == nil {
		return ""
	}
	return strconv.FormatFloat(*v, 'f', -1, 64)
}

func numInt(v *int) string {
	if v == nil {
		return ""
	}
	return strconv.Itoa(*v)
}

func str(v *string) string {
	if v == nil {
		return ""
	}
	return csvSafe(*v)
}

func startCSV(w http.ResponseWriter, filename string) *csv.Writer {
	h := w.Header()
	h.Set("Content-Type", "text/csv; charset=utf-8")
	h.Set("Content-Disposition", `attachment; filename="`+filename+`"`)
	h.Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write([]byte{0xEF, 0xBB, 0xBF})
	cw := csv.NewWriter(w)
	cw.UseCRLF = true
	return cw
}

var historyColumns = []string{
	"sessionId", "shareUrl", "startedAtUtc", "startedAtLocal", "nodeId", "netLabel", "testMode",
	"connectionType", "purchaseChannel", "province", "latitude", "longitude", "accuracyM", "locSource",
	"downloadMbitS", "downloadP10MbitS", "downloadP90MbitS", "uploadMbitS", "uploadP10MbitS", "uploadP90MbitS",
	"rttIdleMinMs", "rttIdleMeanMs", "rttIdleMedianMs", "rttIdleP95Ms", "rttLoadedDlMedianMs", "rttLoadedDlP95Ms", "rttLoadedUlMedianMs", "rttLoadedUlP95Ms",
	"jitterMs", "pdvMs", "lossIdlePct", "lossDownloadPct", "lossUploadPct", "lossDownstreamPct", "lossUpstreamPct", "popRttMs", "accessRttMs", "bufferDelayDlPct", "bufferDelayUlPct", "tcpEfficiencyDlPct",
	"dlLimitNetworkPct", "dlLimitReceiverPct", "dlLimitSenderPct",
	"browseMedianMs", "videoStartupMs", "videoStallCount", "videoStallMs", "videoMaxLevel",
	"qualityFlags", "calcVersion", "ccAlgo",
}

func (s *Server) historyRow(v store.SessionView) []string {
	r := v.Result
	return []string{
		v.ID, s.cfg.AppOrigin + "/vi/result/" + v.ShareID, v.CreatedAt.UTC().Format("2006-01-02T15:04:05Z"),
		v.CreatedAt.In(s.location).Format("2006-01-02T15:04:05-07:00"), csvSafe(v.NodeID), csvSafe(v.NetLabel), csvSafe(v.Mode),
		str(v.ConnectionType), str(v.PurchaseChannel), str(v.ProvinceNameVi), num(v.Lat), num(v.Lon), num(v.LocAccuracyM), str(v.LocSource),
		num(r.DlMbpsSteady), num(r.DlMbpsP10), num(r.DlMbpsP90), num(r.UlMbpsSteady), num(r.UlMbpsP10), num(r.UlMbpsP90),
		num(r.RttIdleMin), num(r.RttIdleMean), num(r.RttIdleP50), num(r.RttIdleP95), num(r.RttDlP50), num(r.RttDlP95), num(r.RttUlP50), num(r.RttUlP95),
		num(r.JitterMs), num(r.PdvMs), num(r.LossIdlePct), num(r.LossDlPct), num(r.LossUlPct), num(r.LossDownPct), num(r.LossUpPct), num(r.PopRttMs), num(r.AccessRttMs),
		num(r.BufferDelayPctDl), num(r.BufferDelayPctUl), num(r.TCPEfficiencyPctDl),
		num(r.DlLimitNetworkPct), num(r.DlLimitReceiverPct), num(r.DlLimitSenderPct),
		num(r.BrowseMsMedian), num(r.StreamStartupMs), numInt(r.StreamStalls), num(r.StreamStallMs), str(r.StreamMaxLevel),
		csvSafe(strings.Join(r.Flags, ";")), strconv.Itoa(r.CalcVersion), str(r.CcAlgo),
	}
}

func (s *Server) handleHistoryCSV(w http.ResponseWriter, r *http.Request) {
	deviceID, ok := s.requireDevice(w, r)
	if !ok {
		return
	}
	if allowed, retry := s.csvDevice.Allow(deviceID, time.Now()); !allowed {
		s.rateLimited(w, r, retry)
		return
	}
	since, okPeriod := periodSince(r.URL.Query().Get("period"), time.Now())
	if !okPeriod {
		s.writeError(w, r, http.StatusBadRequest, "invalid_request", "invalid period")
		return
	}
	ctx, cancel := dbCtx(r)
	defer cancel()
	var all []store.SessionView
	var cursor *store.HistoryCursor
	for {
		page, err := s.store.History(ctx, deviceID, since, cursor, 500)
		if err != nil {
			s.internalError(w, r, err)
			return
		}
		all = append(all, page...)
		if len(page) < 500 {
			break
		}
		last := page[len(page)-1]
		cursor = &store.HistoryCursor{CreatedAt: last.CreatedAt, ID: last.ID}
	}
	cw := startCSV(w, "statelite-history-"+time.Now().In(s.location).Format("2006-01-02")+".csv")
	_ = cw.Write(historyColumns)
	for _, v := range all {
		if v.Status != "computed" || v.Result == nil {
			continue
		}
		_ = cw.Write(s.historyRow(v))
	}
	cw.Flush()
}

var sampleColumns = []string{"tSinceStartMs", "tServerUtc", "phase", "throughputDlMbitS", "throughputUlMbitS", "activeConns",
	"tcpRttMedianMs", "bytesRetransDelta", "probeCount", "probeRttMedianMs", "probeLost"}

func (s *Server) handleSamplesCSV(w http.ResponseWriter, r *http.Request) {
	v, deviceID, ok := s.ownedSession(w, r)
	if !ok {
		return
	}
	if allowed, retry := s.csvDevice.Allow(deviceID, time.Now()); !allowed {
		s.rateLimited(w, r, retry)
		return
	}
	s.writeSamplesCSV(w, r, v)
}

// writeSamplesCSV writes the 100 ms grid of one session. The grid holds no location, so a thread may publish it.
func (s *Server) writeSamplesCSV(w http.ResponseWriter, r *http.Request, v *store.SessionView) {
	ctx, cancel := dbCtx(r)
	defer cancel()
	blob, err := s.store.RawBlob(ctx, v.ID)
	if err != nil {
		s.writeError(w, r, http.StatusNotFound, "not_found", "raw data not available")
		return
	}
	sp, err := protocol.DecodeSpool(blob)
	if err != nil {
		s.internalError(w, r, fmt.Errorf("decode spool %s: %w", v.ID, err))
		return
	}
	t0, err := time.Parse(time.RFC3339Nano, sp.Header.T0Wall)
	if err != nil {
		t0 = v.CreatedAt
	}
	cw := startCSV(w, "statelite-session-"+v.ShareID+".csv")
	_ = cw.Write(sampleColumns)
	for _, row := range compute.Grid(sp) {
		probeRtt, probeCount, probeLost := "", "", ""
		if row.ProbeCount > 0 {
			probeCount, probeLost = strconv.Itoa(row.ProbeCount), strconv.Itoa(row.ProbeLost)
			probeRtt = num(row.ProbeRttMs)
		}
		_ = cw.Write([]string{
			strconv.FormatFloat(float64(row.TUs)/1000, 'f', -1, 64),
			t0.Add(time.Duration(row.TUs) * time.Microsecond).UTC().Format("2006-01-02T15:04:05.000Z"),
			csvSafe(row.Phase), num(row.DlMbps), num(row.UlMbps), strconv.Itoa(row.ActiveConns),
			num(row.TCPRttMedian), num(row.RetransDelta), probeCount, probeRtt, probeLost,
		})
	}
	cw.Flush()
}
