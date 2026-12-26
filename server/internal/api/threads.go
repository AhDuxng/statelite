package api

import (
	"errors"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"

	"github.com/statelite/statelite/server/internal/store"
)

var threadLabels = []string{"slow_speed", "high_latency", "dropouts", "obstruction", "weather", "setup", "question", "research"}

const (
	threadPageSize = 25
	maxBodyRunes   = 5000
	maxLabels      = 4
)

func cleanText(v string, minRunes, maxRunes int) (string, bool) {
	v = strings.TrimSpace(strings.ReplaceAll(v, "\r\n", "\n"))
	n := utf8.RuneCountInString(v)
	return v, n >= minRunes && n <= maxRunes
}

func cleanLabels(in []string) ([]string, bool) {
	out := []string{}
	for _, l := range in {
		if !slices.Contains(threadLabels, l) {
			return nil, false
		}
		if !slices.Contains(out, l) {
			out = append(out, l)
		}
	}
	return out, len(out) <= maxLabels
}

// authorJSON gives the email to signed-in people only, so a crawler cannot collect addresses from public posts.
func authorJSON(viewer *store.Account, accountID, email *string, anonymous bool) map[string]any {
	out := map[string]any{"email": nil, "anonymous": anonymous, "deleted": accountID == nil}
	if viewer != nil && !anonymous && email != nil {
		out["email"] = *email
	}
	return out
}

func isMine(viewer *store.Account, accountID *string) bool {
	return viewer != nil && accountID != nil && *accountID == viewer.ID
}

func (s *Server) threadJSON(t *store.ThreadRow, viewer *store.Account, withBody bool) map[string]any {
	out := map[string]any{
		"id": t.ID, "title": t.Title, "labels": t.Labels, "status": t.Status, "locked": t.Locked, "hidden": t.HiddenAt != nil,
		"author": authorJSON(viewer, t.AccountID, t.AuthorEmail, t.Anonymous), "mine": isMine(viewer, t.AccountID),
		"commentCount": t.CommentCount, "createdAt": t.CreatedAt.UTC().Format(time.RFC3339),
		"updatedAt": t.UpdatedAt.UTC().Format(time.RFC3339), "lastActivityAt": t.LastActivityAt.UTC().Format(time.RFC3339),
		"result": map[string]any{
			"shareId": t.ShareID, "testedAt": t.TestedAt.UTC().Format(time.RFC3339), "provinceCode": t.ProvinceCode,
			"provinceNameVi": t.ProvinceNameVi, "provinceNameEn": t.ProvinceNameEn, "countryCode": t.CountryCode,
			"nodeId": t.NodeID, "nodeName": t.NodeName, "pop": t.Pop, "dlMbps": t.DlMbps, "ulMbps": t.UlMbps,
			"rttIdleMs": t.RttIdleMs, "rttLoadedDlMs": t.RttLoadedDlMs, "rttLoadedUlMs": t.RttLoadedUlMs,
			"jitterMs": t.JitterMs, "pdvMs": t.PdvMs, "lossIdlePct": t.LossIdlePct, "popRttMs": t.PopRttMs,
			"accessRttMs": t.AccessRttMs, "flags": t.Flags, "calcVersion": t.CalcVersion,
		},
	}
	if withBody {
		out["body"] = t.Body
	}
	return out
}

func parseThreadFilter(r *http.Request) (store.ThreadFilter, int, bool) {
	q := r.URL.Query()
	f := store.ThreadFilter{Status: q.Get("status"), Label: q.Get("label"), Province: q.Get("province"), Sort: q.Get("sort")}
	if f.Status == "" {
		f.Status = "open"
	}
	if f.Status != "open" && f.Status != "closed" && f.Status != "all" {
		return f, 0, false
	}
	if f.Label != "" && !slices.Contains(threadLabels, f.Label) {
		return f, 0, false
	}
	if f.Sort != "" && f.Sort != "new" && f.Sort != "old" && f.Sort != "active" && f.Sort != "comments" {
		return f, 0, false
	}
	if len(f.Province) > 16 {
		return f, 0, false
	}
	query, ok := cleanText(q.Get("q"), 0, 100)
	if !ok {
		return f, 0, false
	}
	f.Query = query
	page := 1
	if raw := q.Get("page"); raw != "" {
		n, err := strconv.Atoi(raw)
		if err != nil || n < 1 || n > 10000 {
			return f, 0, false
		}
		page = n
	}
	f.Limit, f.Offset = threadPageSize, (page-1)*threadPageSize
	return f, page, true
}

func (s *Server) handleListThreads(w http.ResponseWriter, r *http.Request) {
	f, page, ok := parseThreadFilter(r)
	if !ok {
		s.writeError(w, r, http.StatusBadRequest, "invalid_request", "invalid filter")
		return
	}
	viewer, _ := s.currentAccount(r)
	ctx, cancel := dbCtx(r)
	defer cancel()
	rows, err := s.store.ListThreads(ctx, f)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	open, closed, err := s.store.CountThreads(ctx, f)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	items := make([]map[string]any, 0, len(rows))
	for i := range rows {
		items = append(items, s.threadJSON(&rows[i], viewer, false))
	}
	total := open + closed
	switch f.Status {
	case "open":
		total = open
	case "closed":
		total = closed
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"items": items, "page": page, "pageSize": threadPageSize, "total": total, "openCount": open, "closedCount": closed,
	})
}

func threadIDParam(r *http.Request) (int64, bool) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	return id, err == nil && id > 0
}

// visibleThread loads a thread the viewer may see: hidden threads exist only for admins.
func (s *Server) visibleThread(w http.ResponseWriter, r *http.Request, viewer *store.Account) (*store.ThreadRow, bool) {
	id, ok := threadIDParam(r)
	if !ok {
		s.writeError(w, r, http.StatusNotFound, "not_found", "thread not found")
		return nil, false
	}
	ctx, cancel := dbCtx(r)
	defer cancel()
	t, err := s.store.GetThread(ctx, id)
	if err != nil && !errors.Is(err, store.ErrNotFound) {
		s.internalError(w, r, err)
		return nil, false
	}
	if t == nil || (t.HiddenAt != nil && !s.isAdmin(viewer)) {
		s.writeError(w, r, http.StatusNotFound, "not_found", "thread not found")
		return nil, false
	}
	return t, true
}

func (s *Server) handleGetThread(w http.ResponseWriter, r *http.Request) {
	viewer, _ := s.currentAccount(r)
	t, ok := s.visibleThread(w, r, viewer)
	if !ok {
		return
	}
	admin := s.isAdmin(viewer)
	ctx, cancel := dbCtx(r)
	defer cancel()
	comments, err := s.store.Comments(ctx, t.ID, admin)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	var result any
	if v, err := s.store.GetSession(ctx, t.SessionID); err == nil && v.Result != nil {
		result = s.resultJSON(v, false)
	}
	list := make([]map[string]any, 0, len(comments))
	for _, c := range comments {
		list = append(list, commentJSON(c, viewer))
	}
	canPost := viewer != nil
	writeJSON(w, http.StatusOK, map[string]any{
		"thread": s.threadJSON(t, viewer, true), "result": result, "comments": list,
		"viewer": map[string]any{
			"signedIn":    viewer != nil,
			"canComment":  canPost && (!t.Locked || admin),
			"canEdit":     isMine(viewer, t.AccountID) || admin,
			"canModerate": admin,
		},
	})
}

type threadBody struct {
	SessionID string    `json:"sessionId"`
	Title     *string   `json:"title"`
	Body      *string   `json:"body"`
	Labels    *[]string `json:"labels"`
	Anonymous *bool     `json:"anonymous"`
	Status    *string   `json:"status"`
	Locked    *bool     `json:"locked"`
	Hidden    *bool     `json:"hidden"`
}

func (s *Server) handleCreateThread(w http.ResponseWriter, r *http.Request) {
	a, ok := s.requireAccount(w, r)
	if !ok {
		return
	}
	deviceID, ok := s.requireDevice(w, r)
	if !ok {
		return
	}
	var body threadBody
	if err := decodeJSON(w, r, &body); err != nil || body.Title == nil || body.Body == nil {
		s.writeError(w, r, http.StatusBadRequest, "invalid_request", "invalid body")
		return
	}
	title, okTitle := cleanText(*body.Title, 3, 120)
	text, okBody := cleanText(*body.Body, 1, maxBodyRunes)
	labels := []string{}
	okLabels := true
	if body.Labels != nil {
		labels, okLabels = cleanLabels(*body.Labels)
	}
	if !okTitle || !okBody || !okLabels || uuid.Validate(body.SessionID) != nil {
		s.writeError(w, r, http.StatusBadRequest, "invalid_request", "invalid title, body, labels or session")
		return
	}
	if allowed, retry := s.threadAccount.Allow(a.ID, time.Now()); !allowed {
		s.rateLimited(w, r, retry)
		return
	}
	ctx, cancel := dbCtx(r)
	defer cancel()
	v, err := s.store.GetSession(ctx, body.SessionID)
	if err != nil || v.DeviceID != deviceID {
		if err != nil && !errors.Is(err, store.ErrNotFound) {
			s.internalError(w, r, err)
			return
		}
		s.writeError(w, r, http.StatusNotFound, "not_found", "session not found")
		return
	}
	if v.Status != "computed" || v.Result == nil || v.NetLabel == "test" {
		s.writeError(w, r, http.StatusUnprocessableEntity, "session_not_eligible", "only computed Starlink sessions can be discussed")
		return
	}
	id, err := s.store.CreateThread(ctx, store.NewThread{
		SessionID: v.ID, AccountID: a.ID, Title: title, Body: text, Labels: labels, Anonymous: body.Anonymous != nil && *body.Anonymous,
	})
	if errors.Is(err, store.ErrConflict) {
		s.writeError(w, r, http.StatusConflict, "thread_exists", "this result already has a thread")
		return
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"id": id})
}

func (s *Server) handleUpdateThread(w http.ResponseWriter, r *http.Request) {
	a, ok := s.requireAccount(w, r)
	if !ok {
		return
	}
	t, ok := s.visibleThread(w, r, a)
	if !ok {
		return
	}
	admin := s.isAdmin(a)
	if !admin && !isMine(a, t.AccountID) {
		s.writeError(w, r, http.StatusForbidden, "forbidden", "not your thread")
		return
	}
	var body threadBody
	if err := decodeJSON(w, r, &body); err != nil {
		s.writeError(w, r, http.StatusBadRequest, "invalid_request", "invalid body")
		return
	}
	if (body.Locked != nil || body.Hidden != nil) && !admin {
		s.writeError(w, r, http.StatusForbidden, "forbidden", "admin only")
		return
	}
	patch := store.ThreadPatch{Status: body.Status, Locked: body.Locked, Hidden: body.Hidden, Anonymous: body.Anonymous}
	valid := body.Status == nil || *body.Status == "open" || *body.Status == "closed"
	if body.Title != nil {
		v, ok := cleanText(*body.Title, 3, 120)
		patch.Title, valid = &v, valid && ok
	}
	if body.Body != nil {
		v, ok := cleanText(*body.Body, 1, maxBodyRunes)
		patch.Body, valid = &v, valid && ok
	}
	if body.Labels != nil {
		labels, ok := cleanLabels(*body.Labels)
		patch.Labels, patch.SetLabels, valid = labels, true, valid && ok
	}
	if !valid {
		s.writeError(w, r, http.StatusBadRequest, "invalid_request", "invalid field")
		return
	}
	ctx, cancel := dbCtx(r)
	defer cancel()
	if err := s.store.UpdateThread(ctx, t.ID, patch); err != nil {
		s.internalError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) handleDeleteThread(w http.ResponseWriter, r *http.Request) {
	a, ok := s.requireAccount(w, r)
	if !ok {
		return
	}
	t, ok := s.visibleThread(w, r, a)
	if !ok {
		return
	}
	if !s.isAdmin(a) && !isMine(a, t.AccountID) {
		s.writeError(w, r, http.StatusForbidden, "forbidden", "not your thread")
		return
	}
	ctx, cancel := dbCtx(r)
	defer cancel()
	if err := s.store.DeleteThread(ctx, t.ID); err != nil {
		s.internalError(w, r, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
