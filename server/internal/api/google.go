package api

import (
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"

	"github.com/statelite/statelite/server/internal/store"
)

// safeReturn keeps the post-login redirect on this site.
func safeReturn(v string) string {
	if !strings.HasPrefix(v, "/") || strings.HasPrefix(v, "//") || strings.HasPrefix(v, "/\\") || len(v) > 512 {
		return "/"
	}
	return v
}

func withQuery(path, key, value string) string {
	sep := "?"
	if strings.Contains(path, "?") {
		sep = "&"
	}
	return path + sep + key + "=" + url.QueryEscape(value)
}

func (s *Server) googleRedirectURI() string {
	return s.cfg.AppOrigin + "/v1/auth/google/callback"
}

func (s *Server) handleGoogleStart(w http.ResponseWriter, r *http.Request) {
	if s.cfg.GoogleClientID == "" {
		s.writeError(w, r, http.StatusNotFound, "not_found", "google sign-in is not configured")
		return
	}
	state, err1 := randomToken(16)
	verifier, err2 := randomToken(32)
	if err1 != nil || err2 != nil {
		s.internalError(w, r, errors.Join(err1, err2))
		return
	}
	returnTo := safeReturn(r.URL.Query().Get("returnTo"))
	http.SetCookie(w, &http.Cookie{
		Name: oauthCookie, Value: state + "." + verifier + "." + base64.RawURLEncoding.EncodeToString([]byte(returnTo)),
		Path: "/v1/auth/google", HttpOnly: true, Secure: s.cfg.CookieSecure, SameSite: http.SameSiteLaxMode, MaxAge: 600,
	})
	challenge := sha256.Sum256([]byte(verifier))
	q := url.Values{
		"client_id": {s.cfg.GoogleClientID}, "redirect_uri": {s.googleRedirectURI()}, "response_type": {"code"},
		"scope": {"openid email"}, "state": {state}, "code_challenge": {base64.RawURLEncoding.EncodeToString(challenge[:])},
		"code_challenge_method": {"S256"}, "prompt": {"select_account"},
	}
	http.Redirect(w, r, "https://accounts.google.com/o/oauth2/v2/auth?"+q.Encode(), http.StatusFound)
}

type googleClaims struct {
	Email         string `json:"email"`
	EmailVerified bool   `json:"email_verified"`
	jwt.RegisteredClaims
}

func (s *Server) handleGoogleCallback(w http.ResponseWriter, r *http.Request) {
	returnTo := "/"
	fail := func(code string, err error) {
		if err != nil {
			s.logger.Warn("google sign-in", "requestId", requestID(r), "code", code, "err", err)
		}
		http.Redirect(w, r, withQuery(returnTo, "authError", code), http.StatusFound)
	}
	c, err := r.Cookie(oauthCookie)
	http.SetCookie(w, &http.Cookie{Name: oauthCookie, Value: "", Path: "/v1/auth/google", HttpOnly: true, Secure: s.cfg.CookieSecure, MaxAge: -1})
	if err != nil || s.cfg.GoogleClientID == "" {
		fail("google_failed", err)
		return
	}
	parts := strings.Split(c.Value, ".")
	if len(parts) != 3 {
		fail("google_failed", errors.New("bad state cookie"))
		return
	}
	if raw, err := base64.RawURLEncoding.DecodeString(parts[2]); err == nil {
		returnTo = safeReturn(string(raw))
	}
	q := r.URL.Query()
	if q.Get("error") != "" {
		fail("google_cancelled", nil)
		return
	}
	if subtle.ConstantTimeCompare([]byte(q.Get("state")), []byte(parts[0])) != 1 || q.Get("code") == "" {
		fail("google_failed", errors.New("state mismatch"))
		return
	}
	claims, err := s.exchangeGoogleCode(r, q.Get("code"), parts[1])
	if err != nil {
		fail("google_failed", err)
		return
	}
	email, ok := normalizeEmail(claims.Email)
	if !ok || !claims.EmailVerified || claims.Subject == "" {
		fail("google_failed", errors.New("google email missing or unverified"))
		return
	}
	ctx, cancel := dbCtx(r)
	a, err := s.store.UpsertGoogleAccount(ctx, uuid.NewString(), claims.Subject, email, accountConsentVersion)
	cancel()
	if errors.Is(err, store.ErrConflict) {
		fail("google_conflict", nil)
		return
	}
	if err != nil {
		fail("google_failed", err)
		return
	}
	if a.BannedAt != nil {
		fail("account_banned", nil)
		return
	}
	if err := s.startAuthSession(w, r, a.ID); err != nil {
		fail("google_failed", err)
		return
	}
	http.Redirect(w, r, returnTo, http.StatusFound)
}

// exchangeGoogleCode trades the code for an ID token. The token comes straight from Google's token endpoint over
// TLS, so OpenID Connect Core 3.1.3.7 lets the client trust it without checking the signature; issuer, audience
// and expiry are still checked.
func (s *Server) exchangeGoogleCode(r *http.Request, code, verifier string) (*googleClaims, error) {
	form := url.Values{
		"code": {code}, "client_id": {s.cfg.GoogleClientID}, "client_secret": {s.cfg.GoogleClientSecret},
		"redirect_uri": {s.googleRedirectURI()}, "grant_type": {"authorization_code"}, "code_verifier": {verifier},
	}
	req, err := http.NewRequestWithContext(r.Context(), http.MethodPost, "https://oauth2.googleapis.com/token", strings.NewReader(form.Encode()))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	client := &http.Client{Timeout: 10 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("token request: %w", err)
	}
	defer resp.Body.Close()
	var tok struct {
		IDToken string `json:"id_token"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 64<<10)).Decode(&tok); err != nil {
		return nil, fmt.Errorf("token response: %w", err)
	}
	if resp.StatusCode != http.StatusOK || tok.IDToken == "" {
		return nil, fmt.Errorf("token endpoint status %d", resp.StatusCode)
	}
	claims := &googleClaims{}
	if _, _, err := jwt.NewParser().ParseUnverified(tok.IDToken, claims); err != nil {
		return nil, fmt.Errorf("parse id token: %w", err)
	}
	if claims.Issuer != "https://accounts.google.com" && claims.Issuer != "accounts.google.com" {
		return nil, fmt.Errorf("issuer %q", claims.Issuer)
	}
	if !slices.Contains(claims.Audience, s.cfg.GoogleClientID) {
		return nil, errors.New("audience mismatch")
	}
	if claims.ExpiresAt == nil || claims.ExpiresAt.Before(time.Now()) {
		return nil, errors.New("id token expired")
	}
	return claims, nil
}
