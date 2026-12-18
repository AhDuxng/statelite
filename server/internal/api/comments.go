package api

import (
	"errors"
	"net/http"
	"time"

	"github.com/statelite/statelite/server/internal/store"
)

func commentJSON(c store.CommentRow, viewer *store.Account) map[string]any {
	var edited any
	if c.EditedAt != nil {
		edited = c.EditedAt.UTC().Format(time.RFC3339)
	}
	return map[string]any{
		"id": c.ID, "body": c.Body, "author": authorJSON(c.AccountID, c.AuthorEmail, c.Anonymous), "mine": isMine(viewer, c.AccountID),
		"hidden": c.HiddenAt != nil, "createdAt": c.CreatedAt.UTC().Format(time.RFC3339), "editedAt": edited,
	}
}

type commentBody struct {
	Body      *string `json:"body"`
	Anonymous *bool   `json:"anonymous"`
	Hidden    *bool   `json:"hidden"`
}

func (s *Server) handleCreateComment(w http.ResponseWriter, r *http.Request) {
	if !s.sameOrigin(w, r) {
		return
	}
	a, ok := s.requireAccount(w, r)
	if !ok {
		return
	}
	t, ok := s.visibleThread(w, r, a)
	if !ok {
		return
	}
	if t.Locked && !s.isAdmin(a) {
		s.writeError(w, r, http.StatusForbidden, "thread_locked", "thread is locked")
		return
	}
	var body commentBody
	if err := decodeJSON(w, r, &body); err != nil || body.Body == nil {
		s.writeError(w, r, http.StatusBadRequest, "invalid_request", "invalid body")
		return
	}
	text, okText := cleanText(*body.Body, 1, maxBodyRunes)
	if !okText {
		s.writeError(w, r, http.StatusBadRequest, "invalid_request", "comment must be 1 to 5000 characters")
		return
	}
	if allowed, retry := s.commentAccount.Allow(a.ID, time.Now()); !allowed {
		s.rateLimited(w, r, retry)
		return
	}
	ctx, cancel := dbCtx(r)
	defer cancel()
	id, err := s.store.CreateComment(ctx, t.ID, a.ID, text, body.Anonymous != nil && *body.Anonymous)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"id": id})
}

func (s *Server) ownComment(w http.ResponseWriter, r *http.Request) (*store.Account, *store.CommentRow, bool) {
	if !s.sameOrigin(w, r) {
		return nil, nil, false
	}
	a, ok := s.requireAccount(w, r)
	if !ok {
		return nil, nil, false
	}
	id, ok := threadIDParam(r)
	if !ok {
		s.writeError(w, r, http.StatusNotFound, "not_found", "comment not found")
		return nil, nil, false
	}
	ctx, cancel := dbCtx(r)
	defer cancel()
	c, err := s.store.GetComment(ctx, id)
	if err != nil {
		if errors.Is(err, store.ErrNotFound) {
			s.writeError(w, r, http.StatusNotFound, "not_found", "comment not found")
		} else {
			s.internalError(w, r, err)
		}
		return nil, nil, false
	}
	if !s.isAdmin(a) && !isMine(a, c.AccountID) {
		s.writeError(w, r, http.StatusForbidden, "forbidden", "not your comment")
		return nil, nil, false
	}
	return a, c, true
}

func (s *Server) handleUpdateComment(w http.ResponseWriter, r *http.Request) {
	a, c, ok := s.ownComment(w, r)
	if !ok {
		return
	}
	var body commentBody
	if err := decodeJSON(w, r, &body); err != nil {
		s.writeError(w, r, http.StatusBadRequest, "invalid_request", "invalid body")
		return
	}
	if body.Hidden != nil && !s.isAdmin(a) {
		s.writeError(w, r, http.StatusForbidden, "forbidden", "admin only")
		return
	}
	if (body.Body != nil || body.Anonymous != nil) && !isMine(a, c.AccountID) {
		s.writeError(w, r, http.StatusForbidden, "forbidden", "only the author edits a comment")
		return
	}
	if body.Body != nil {
		text, ok := cleanText(*body.Body, 1, maxBodyRunes)
		if !ok {
			s.writeError(w, r, http.StatusBadRequest, "invalid_request", "comment must be 1 to 5000 characters")
			return
		}
		body.Body = &text
	}
	ctx, cancel := dbCtx(r)
	defer cancel()
	if err := s.store.UpdateComment(ctx, c.ID, body.Body, body.Anonymous, body.Hidden); err != nil {
		s.internalError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) handleDeleteComment(w http.ResponseWriter, r *http.Request) {
	_, c, ok := s.ownComment(w, r)
	if !ok {
		return
	}
	ctx, cancel := dbCtx(r)
	defer cancel()
	if err := s.store.DeleteComment(ctx, c.ID); err != nil {
		s.internalError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) handleCreateReport(w http.ResponseWriter, r *http.Request) {
	if !s.sameOrigin(w, r) {
		return
	}
	a, ok := s.requireAccount(w, r)
	if !ok {
		return
	}
	var body struct {
		ThreadID  *int64 `json:"threadId"`
		CommentID *int64 `json:"commentId"`
		Reason    string `json:"reason"`
	}
	if err := decodeJSON(w, r, &body); err != nil || (body.ThreadID == nil) == (body.CommentID == nil) {
		s.writeError(w, r, http.StatusBadRequest, "invalid_request", "give exactly one of threadId, commentId")
		return
	}
	reason, ok := cleanText(body.Reason, 1, 500)
	if !ok {
		s.writeError(w, r, http.StatusBadRequest, "invalid_request", "reason must be 1 to 500 characters")
		return
	}
	if allowed, retry := s.reportAccount.Allow(a.ID, time.Now()); !allowed {
		s.rateLimited(w, r, retry)
		return
	}
	ctx, cancel := dbCtx(r)
	defer cancel()
	if body.ThreadID != nil {
		if _, err := s.store.GetThread(ctx, *body.ThreadID); err != nil {
			s.writeError(w, r, http.StatusNotFound, "not_found", "thread not found")
			return
		}
	} else if _, err := s.store.GetComment(ctx, *body.CommentID); err != nil {
		s.writeError(w, r, http.StatusNotFound, "not_found", "comment not found")
		return
	}
	if err := s.store.CreateReport(ctx, body.ThreadID, body.CommentID, a.ID, reason); err != nil {
		s.internalError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusCreated)
}
