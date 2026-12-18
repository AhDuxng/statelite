package api

import (
	"crypto/rand"
	"encoding/base64"
	"errors"
	"fmt"
	"net/http"
	netmail "net/mail"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/statelite/statelite/server/internal/store"
)

const (
	authCookie            = "sl_auth"
	oauthCookie           = "sl_oauth"
	authSessionTTL        = 90 * 24 * time.Hour
	accountConsentVersion = 1
)

func normalizeEmail(v string) (string, bool) {
	v = strings.ToLower(strings.TrimSpace(v))
	if v == "" || len(v) > 254 {
		return "", false
	}
	addr, err := netmail.ParseAddress(v)
	if err != nil || addr.Address != v || !strings.Contains(v[strings.LastIndex(v, "@"):], ".") {
		return "", false
	}
	return v, true
}

func (s *Server) isAdmin(a *store.Account) bool {
	return a != nil && slices.Contains(s.cfg.AdminEmails, a.Email)
}

func (s *Server) currentAccount(r *http.Request) (*store.Account, bool) {
	c, err := r.Cookie(authCookie)
	if err != nil {
		return nil, false
	}
	raw, err := base64.RawURLEncoding.DecodeString(c.Value)
	if err != nil || len(raw) != 32 {
		return nil, false
	}
	ctx, cancel := dbCtx(r)
	defer cancel()
	a, err := s.store.AccountBySession(ctx, store.HashSecret(raw))
	if err != nil {
		return nil, false
	}
	return a, true
}

func (s *Server) requireAccount(w http.ResponseWriter, r *http.Request) (*store.Account, bool) {
	a, ok := s.currentAccount(r)
	if !ok {
		s.writeError(w, r, http.StatusUnauthorized, "auth_required", "sign in required")
	}
	return a, ok
}

func (s *Server) requireAdmin(w http.ResponseWriter, r *http.Request) (*store.Account, bool) {
	a, ok := s.requireAccount(w, r)
	if !ok {
		return nil, false
	}
	if !s.isAdmin(a) {
		s.writeError(w, r, http.StatusForbidden, "forbidden", "admin only")
		return nil, false
	}
	return a, true
}

// sameOrigin rejects state-changing requests that a browser sent from another site. SameSite=Lax already
// keeps the cookies off such requests; this is the second lock.
func (s *Server) sameOrigin(w http.ResponseWriter, r *http.Request) bool {
	if o := r.Header.Get("Origin"); o != "" && o != s.cfg.AppOrigin {
		s.writeError(w, r, http.StatusForbidden, "forbidden", "cross-site request")
		return false
	}
	return true
}

func (s *Server) startAuthSession(w http.ResponseWriter, r *http.Request, accountID string) error {
	raw := make([]byte, 32)
	if _, err := rand.Read(raw); err != nil {
		return err
	}
	ctx, cancel := dbCtx(r)
	defer cancel()
	if err := s.store.CreateAccountSession(ctx, store.HashSecret(raw), accountID, time.Now().Add(authSessionTTL)); err != nil {
		return fmt.Errorf("create account session: %w", err)
	}
	http.SetCookie(w, &http.Cookie{
		Name: authCookie, Value: base64.RawURLEncoding.EncodeToString(raw),
		Path: "/", HttpOnly: true, Secure: s.cfg.CookieSecure, SameSite: http.SameSiteLaxMode, MaxAge: int(authSessionTTL.Seconds()),
	})
	return nil
}

func (s *Server) clearAuthCookie(w http.ResponseWriter) {
	http.SetCookie(w, &http.Cookie{Name: authCookie, Value: "", Path: "/", HttpOnly: true, Secure: s.cfg.CookieSecure, SameSite: http.SameSiteLaxMode, MaxAge: -1})
}

func (s *Server) accountJSON(a *store.Account) map[string]any {
	return map[string]any{"id": a.ID, "email": a.Email, "isAdmin": s.isAdmin(a), "createdAt": a.CreatedAt.UTC().Format(time.RFC3339)}
}

func (s *Server) handleAuthMe(w http.ResponseWriter, r *http.Request) {
	out := map[string]any{
		"account":   nil,
		"providers": map[string]bool{"google": s.cfg.GoogleClientID != "", "dev": s.cfg.DevLogin},
	}
	if a, ok := s.currentAccount(r); ok {
		out["account"] = s.accountJSON(a)
	}
	writeJSON(w, http.StatusOK, out)
}

func randomToken(n int) (string, error) {
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(b), nil
}

// handleDevLogin signs in by email alone. It exists only for local development: the API refuses to start
// with it on a public origin.
func (s *Server) handleDevLogin(w http.ResponseWriter, r *http.Request) {
	if !s.cfg.DevLogin {
		http.NotFound(w, r)
		return
	}
	if !s.sameOrigin(w, r) {
		return
	}
	var body struct {
		Email string `json:"email"`
	}
	if err := decodeJSON(w, r, &body); err != nil {
		s.writeError(w, r, http.StatusBadRequest, "invalid_request", "invalid body")
		return
	}
	email, ok := normalizeEmail(body.Email)
	if !ok {
		s.writeError(w, r, http.StatusBadRequest, "invalid_request", "invalid email")
		return
	}
	ctx, cancel := dbCtx(r)
	a, err := s.store.UpsertGoogleAccount(ctx, uuid.NewString(), "dev:"+email, email, accountConsentVersion)
	cancel()
	if errors.Is(err, store.ErrConflict) {
		s.writeError(w, r, http.StatusBadRequest, "invalid_request", "email belongs to a Google account")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	if a.BannedAt != nil {
		s.writeError(w, r, http.StatusForbidden, "account_banned", "account banned")
		return
	}
	if err := s.startAuthSession(w, r, a.ID); err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"account": s.accountJSON(a)})
}

func (s *Server) handleLogout(w http.ResponseWriter, r *http.Request) {
	if !s.sameOrigin(w, r) {
		return
	}
	if c, err := r.Cookie(authCookie); err == nil {
		if raw, err := base64.RawURLEncoding.DecodeString(c.Value); err == nil {
			ctx, cancel := dbCtx(r)
			_ = s.store.DeleteAccountSession(ctx, store.HashSecret(raw))
			cancel()
		}
	}
	s.clearAuthCookie(w)
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) handleDeleteAccount(w http.ResponseWriter, r *http.Request) {
	if !s.sameOrigin(w, r) {
		return
	}
	a, ok := s.requireAccount(w, r)
	if !ok {
		return
	}
	ctx, cancel := dbCtx(r)
	defer cancel()
	if err := s.store.DeleteAccount(ctx, a.ID); err != nil {
		s.internalError(w, r, err)
		return
	}
	s.clearAuthCookie(w)
	w.WriteHeader(http.StatusNoContent)
}
