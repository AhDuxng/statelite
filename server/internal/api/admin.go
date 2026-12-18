package api

import (
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/statelite/statelite/server/internal/store"
)

func timeOrNil(t *time.Time) any {
	if t == nil {
		return nil
	}
	return t.UTC().Format(time.RFC3339)
}

func (s *Server) handleAdminStats(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.requireAdmin(w, r); !ok {
		return
	}
	ctx, cancel := dbCtx(r)
	defer cancel()
	st, err := s.store.AdminStats(ctx)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	daily := make([]map[string]any, 0, len(st.Daily))
	for _, d := range st.Daily {
		daily = append(daily, map[string]any{"date": d.Date.Format(time.DateOnly), "threads": d.Threads, "comments": d.Comments, "reports": d.Reports})
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"openReports": st.OpenReports,
		"threads":     map[string]int{"total": st.Threads, "hidden": st.ThreadsHidden, "locked": st.ThreadsLocked, "new7Days": st.ThreadsNew7Days},
		"comments":    map[string]int{"total": st.Comments, "hidden": st.CommentsHidden, "new7Days": st.CommentsNew7Days},
		"accounts":    map[string]int{"total": st.Accounts, "banned": st.AccountsBanned, "new7Days": st.AccountsNew7Days},
		"daily":       daily,
	})
}

func (s *Server) handleAdminReports(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.requireAdmin(w, r); !ok {
		return
	}
	open := r.URL.Query().Get("status") != "resolved"
	ctx, cancel := dbCtx(r)
	defer cancel()
	rows, err := s.store.Reports(ctx, open, 200)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	items := make([]map[string]any, 0, len(rows))
	for _, rep := range rows {
		items = append(items, map[string]any{
			"id": rep.ID, "threadId": rep.ThreadID, "commentId": rep.CommentID, "reporterEmail": rep.ReporterEmail,
			"reason": rep.Reason, "createdAt": rep.CreatedAt.UTC().Format(time.RFC3339), "resolvedAt": timeOrNil(rep.ResolvedAt),
			"threadTitle": rep.ThreadTitle, "snippet": rep.Snippet, "authorEmail": rep.AuthorEmail, "targetHidden": rep.TargetHidden,
		})
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": items})
}

func (s *Server) handleAdminResolveReport(w http.ResponseWriter, r *http.Request) {
	if !s.sameOrigin(w, r) {
		return
	}
	if _, ok := s.requireAdmin(w, r); !ok {
		return
	}
	id, ok := threadIDParam(r)
	if !ok {
		s.writeError(w, r, http.StatusNotFound, "not_found", "report not found")
		return
	}
	ctx, cancel := dbCtx(r)
	defer cancel()
	if err := s.store.ResolveReport(ctx, id); err != nil {
		if errors.Is(err, store.ErrNotFound) {
			s.writeError(w, r, http.StatusNotFound, "not_found", "report not found")
			return
		}
		s.internalError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) handleAdminThreads(w http.ResponseWriter, r *http.Request) {
	viewer, ok := s.requireAdmin(w, r)
	if !ok {
		return
	}
	query, okQuery := cleanText(r.URL.Query().Get("q"), 0, 100)
	if !okQuery {
		s.writeError(w, r, http.StatusBadRequest, "invalid_request", "query too long")
		return
	}
	ctx, cancel := dbCtx(r)
	defer cancel()
	rows, err := s.store.ListThreads(ctx, store.ThreadFilter{Status: "all", Query: query, Sort: "active", IncludeHidden: true, Limit: 200})
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	items := make([]map[string]any, 0, len(rows))
	for i := range rows {
		item := s.threadJSON(&rows[i], viewer, false)
		item["authorEmail"] = rows[i].AuthorEmail
		items = append(items, item)
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": items})
}

func (s *Server) handleAdminComments(w http.ResponseWriter, r *http.Request) {
	viewer, ok := s.requireAdmin(w, r)
	if !ok {
		return
	}
	ctx, cancel := dbCtx(r)
	defer cancel()
	rows, err := s.store.RecentComments(ctx, r.URL.Query().Get("hidden") == "1", 200)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	items := make([]map[string]any, 0, len(rows))
	for _, c := range rows {
		item := commentJSON(c, viewer)
		item["threadId"], item["threadTitle"], item["authorEmail"] = c.ThreadID, c.ThreadTitle, c.AuthorEmail
		items = append(items, item)
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": items})
}

func (s *Server) handleAdminAccounts(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.requireAdmin(w, r); !ok {
		return
	}
	query, okQuery := cleanText(strings.ToLower(r.URL.Query().Get("q")), 0, 254)
	if !okQuery {
		s.writeError(w, r, http.StatusBadRequest, "invalid_request", "query too long")
		return
	}
	ctx, cancel := dbCtx(r)
	defer cancel()
	rows, err := s.store.ListAccounts(ctx, query, 200)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	items := make([]map[string]any, 0, len(rows))
	for _, a := range rows {
		items = append(items, map[string]any{
			"id": a.ID, "email": a.Email, "isAdmin": s.isAdmin(&a.Account), "bannedAt": timeOrNil(a.BannedAt),
			"createdAt": a.CreatedAt.UTC().Format(time.RFC3339), "lastSeenAt": a.LastSeenAt.UTC().Format(time.RFC3339),
			"threads": a.Threads, "comments": a.Comments,
		})
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": items})
}

func (s *Server) handleAdminUpdateAccount(w http.ResponseWriter, r *http.Request) {
	if !s.sameOrigin(w, r) {
		return
	}
	admin, ok := s.requireAdmin(w, r)
	if !ok {
		return
	}
	id := r.PathValue("id")
	var body struct {
		Banned *bool `json:"banned"`
	}
	if err := decodeJSON(w, r, &body); err != nil || body.Banned == nil || uuid.Validate(id) != nil {
		s.writeError(w, r, http.StatusBadRequest, "invalid_request", "invalid body")
		return
	}
	if id == admin.ID {
		s.writeError(w, r, http.StatusBadRequest, "invalid_request", "cannot ban yourself")
		return
	}
	ctx, cancel := dbCtx(r)
	defer cancel()
	if err := s.store.SetAccountBanned(ctx, id, *body.Banned); err != nil {
		if errors.Is(err, store.ErrNotFound) {
			s.writeError(w, r, http.StatusNotFound, "not_found", "account not found")
			return
		}
		s.internalError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
