package api

import (
	"errors"
	"net/http"
	"time"

	"github.com/statelite/statelite/server/internal/store"
)

// A series runs several tests on its own (F49). One takes gigabytes of the node's traffic, so an admin approves each
// request; an approval is worth as many tests as one device may run in an hour.
func (s *Server) seriesTests() int { return s.cfg.RateDevicePerHour }

func (s *Server) handleGetSeries(w http.ResponseWriter, r *http.Request) {
	out := map[string]any{"access": "signedOut", "testsLeft": 0, "requestedAt": nil}
	account, ok := s.currentAccount(r)
	if !ok {
		writeJSON(w, http.StatusOK, out)
		return
	}
	if s.isAdmin(account) {
		out["access"], out["testsLeft"] = "approved", s.seriesTests()
		writeJSON(w, http.StatusOK, out)
		return
	}
	ctx, cancel := dbCtx(r)
	defer cancel()
	req, err := s.store.LatestSeriesRequest(ctx, account.ID)
	if err != nil && !errors.Is(err, store.ErrNotFound) {
		s.internalError(w, r, err)
		return
	}
	out["access"] = "none"
	if req != nil && (req.Status != "approved" || req.TestsLeft > 0) {
		out["access"], out["testsLeft"], out["requestedAt"] = req.Status, req.TestsLeft, req.CreatedAt.UTC().Format(time.RFC3339)
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) handleRequestSeries(w http.ResponseWriter, r *http.Request) {
	account, ok := s.requireAccount(w, r)
	if !ok {
		return
	}
	var body struct {
		Reason string `json:"reason"`
	}
	if err := decodeJSON(w, r, &body); err != nil {
		s.writeError(w, r, http.StatusBadRequest, "invalid_request", "invalid body")
		return
	}
	reason, ok := cleanText(body.Reason, 1, 500)
	if !ok {
		s.writeError(w, r, http.StatusBadRequest, "invalid_request", "reason must have 1 to 500 characters")
		return
	}
	if allowed, retry := s.seriesAccount.Allow(account.ID, time.Now()); !allowed {
		s.rateLimited(w, r, retry)
		return
	}
	ctx, cancel := dbCtx(r)
	defer cancel()
	switch err := s.store.CreateSeriesRequest(ctx, account.ID, reason); {
	case errors.Is(err, store.ErrConflict):
		s.writeError(w, r, http.StatusConflict, "already_requested", "a request is still waiting")
	case err != nil:
		s.internalError(w, r, err)
	default:
		w.WriteHeader(http.StatusCreated)
	}
}

func (s *Server) handleAdminSeries(w http.ResponseWriter, r *http.Request, _ *store.Account) {
	ctx, cancel := dbCtx(r)
	defer cancel()
	rows, err := s.store.SeriesRequests(ctx, r.URL.Query().Get("status") != "decided", 200)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	items := make([]map[string]any, 0, len(rows))
	for _, req := range rows {
		items = append(items, map[string]any{
			"id": req.ID, "email": req.AccountEmail, "reason": req.Reason, "status": req.Status, "testsLeft": req.TestsLeft,
			"createdAt": req.CreatedAt.UTC().Format(time.RFC3339), "decidedAt": timeOrNil(req.DecidedAt),
		})
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": items})
}

func (s *Server) handleAdminDecideSeries(w http.ResponseWriter, r *http.Request, admin *store.Account) {
	id, ok := threadIDParam(r)
	var body struct {
		Approve *bool `json:"approve"`
	}
	if err := decodeJSON(w, r, &body); err != nil || !ok || body.Approve == nil {
		s.writeError(w, r, http.StatusBadRequest, "invalid_request", "invalid body")
		return
	}
	ctx, cancel := dbCtx(r)
	defer cancel()
	if err := s.store.DecideSeriesRequest(ctx, id, *body.Approve, s.seriesTests()); err != nil {
		if errors.Is(err, store.ErrNotFound) {
			s.writeError(w, r, http.StatusNotFound, "not_found", "request not found or already answered")
			return
		}
		s.internalError(w, r, err)
		return
	}
	s.logger.Info("series request answered", "requestId", id, "approved", *body.Approve, "adminId", admin.ID)
	w.WriteHeader(http.StatusNoContent)
}

// useSeriesTest answers the request itself when the caller may not run a series.
func (s *Server) useSeriesTest(w http.ResponseWriter, r *http.Request) bool {
	account, ok := s.requireAccount(w, r)
	if !ok {
		return false
	}
	if s.isAdmin(account) {
		return true
	}
	ctx, cancel := dbCtx(r)
	defer cancel()
	switch err := s.store.UseSeriesTest(ctx, account.ID); {
	case errors.Is(err, store.ErrNotFound):
		s.writeError(w, r, http.StatusForbidden, "series_not_allowed", "no approved tests left")
		return false
	case err != nil:
		s.internalError(w, r, err)
		return false
	}
	return true
}
