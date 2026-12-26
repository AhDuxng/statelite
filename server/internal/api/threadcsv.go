package api

import (
	"net/http"
	"strconv"
	"strings"
	"time"
)

func (s *Server) handleThreadSamplesCSV(w http.ResponseWriter, r *http.Request) {
	viewer, _ := s.currentAccount(r)
	t, ok := s.visibleThread(w, r, viewer)
	if !ok {
		return
	}
	ip, _ := s.clientIP(r)
	if allowed, retry := s.csvIP.Allow(rateKey(ip), time.Now()); !allowed {
		s.rateLimited(w, r, retry)
		return
	}
	ctx, cancel := dbCtx(r)
	v, err := s.store.GetSession(ctx, t.SessionID)
	cancel()
	if err != nil {
		s.writeError(w, r, http.StatusNotFound, "not_found", "result not found")
		return
	}
	s.writeSamplesCSV(w, r, v)
}

var threadColumns = []string{
	"threadId", "threadUrl", "title", "labels", "status", "createdAtUtc", "commentCount", "resultUrl", "samplesCsvUrl",
	"testedAtUtc", "province", "countryCode", "nodeId", "pop", "downloadMbitS", "uploadMbitS", "rttIdleMedianMs",
	"rttLoadedDlMedianMs", "rttLoadedUlMedianMs", "jitterMs", "pdvMs", "lossIdlePct", "popRttMs", "accessRttMs",
	"qualityFlags", "calcVersion",
}

// handleThreadsCSV exports the filtered thread list with each result's metrics. Author emails are left out on
// purpose: a bulk file of addresses is a spam list.
func (s *Server) handleThreadsCSV(w http.ResponseWriter, r *http.Request) {
	f, _, ok := parseThreadFilter(r)
	if !ok {
		s.writeError(w, r, http.StatusBadRequest, "invalid_request", "invalid filter")
		return
	}
	ip, _ := s.clientIP(r)
	if allowed, retry := s.csvIP.Allow(rateKey(ip), time.Now()); !allowed {
		s.rateLimited(w, r, retry)
		return
	}
	f.Limit, f.Offset = 5000, 0
	ctx, cancel := dbCtx(r)
	defer cancel()
	rows, err := s.store.ListThreads(ctx, f)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	cw := startCSV(w, "statelite-discussions-"+time.Now().In(s.location).Format("2006-01-02")+".csv")
	_ = cw.Write(threadColumns)
	for _, t := range rows {
		id := strconv.FormatInt(t.ID, 10)
		calc := ""
		if t.CalcVersion != nil {
			calc = strconv.Itoa(*t.CalcVersion)
		}
		_ = cw.Write([]string{
			id, s.cfg.AppOrigin + "/vi/discussions/" + id, csvSafe(t.Title), csvSafe(strings.Join(t.Labels, ";")), t.Status,
			t.CreatedAt.UTC().Format("2006-01-02T15:04:05Z"), strconv.Itoa(t.CommentCount),
			s.cfg.AppOrigin + "/vi/result/" + t.ShareID, s.cfg.AppOrigin + "/v1/threads/" + id + "/samples.csv",
			t.TestedAt.UTC().Format("2006-01-02T15:04:05Z"), str(t.ProvinceNameVi), str(t.CountryCode), csvSafe(t.NodeID), str(t.Pop),
			num(t.DlMbps), num(t.UlMbps), num(t.RttIdleMs), num(t.RttLoadedDlMs), num(t.RttLoadedUlMs), num(t.JitterMs),
			num(t.PdvMs), num(t.LossIdlePct), num(t.PopRttMs), num(t.AccessRttMs), csvSafe(strings.Join(t.Flags, ";")), calc,
		})
	}
	cw.Flush()
}
