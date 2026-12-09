package node

import (
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strings"
	"sync/atomic"

	"github.com/statelite/statelite/server/internal/protocol"
)

type countingResponse struct {
	http.ResponseWriter
	status int
	bytes  atomic.Int64
}

func (c *countingResponse) WriteHeader(status int) {
	c.status = status
	c.ResponseWriter.WriteHeader(status)
}

func (c *countingResponse) Write(p []byte) (int, error) {
	n, err := c.ResponseWriter.Write(p)
	c.bytes.Add(int64(n))
	return n, err
}

func (s *Server) sessionForMedia(w http.ResponseWriter, r *http.Request) *Session {
	claims, err := s.verifier.VerifyActive(r.PathValue("token"), s.clientPrefix(r))
	if err != nil {
		http.Error(w, "invalid token", http.StatusUnauthorized)
		return nil
	}
	sess := s.registry.Get(claims.Sid)
	if sess == nil {
		http.Error(w, "no active session", http.StatusConflict)
		return nil
	}
	return sess
}

func (s *Server) serveLogged(w http.ResponseWriter, r *http.Request, sess *Session, file string, logPath string) {
	clean := filepath.Clean(file)
	root := filepath.Clean(s.cfg.MediaDir)
	if !strings.HasPrefix(clean, root+string(os.PathSeparator)) {
		http.NotFound(w, r)
		return
	}
	s.corsHeaders(w)
	switch path.Ext(clean) {
	case ".m3u8":
		w.Header().Set("Content-Type", "application/vnd.apple.mpegurl")
	case ".ts":
		w.Header().Set("Content-Type", "video/mp2t")
	case ".m4s", ".mp4":
		w.Header().Set("Content-Type", "video/mp4")
	}
	tStart := sess.now()
	cw := &countingResponse{ResponseWriter: w, status: http.StatusOK}
	serveFile(cw, r, clean)
	sess.addHTTP(protocol.HTTPRecord{Type: "http", Path: logPath, TStart: tStart, TEnd: sess.now(), Bytes: cw.bytes.Load(), Status: cw.status})
}

// serveFile avoids http.ServeFile, which answers any path ending in /index.html with a redirect and so breaks the
// browse test's index.html object.
func serveFile(w http.ResponseWriter, r *http.Request, file string) {
	f, err := os.Open(file)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil || info.IsDir() {
		http.NotFound(w, r)
		return
	}
	http.ServeContent(w, r, info.Name(), info.ModTime(), f)
}

func (s *Server) handlePageManifest(w http.ResponseWriter, r *http.Request) {
	sess := s.sessionForMedia(w, r)
	if sess == nil {
		return
	}
	s.serveLogged(w, r, sess, filepath.Join(s.cfg.MediaDir, "page", "manifest.json"), "/v1/page/manifest.json")
}

func (s *Server) handlePageObject(w http.ResponseWriter, r *http.Request) {
	sess := s.sessionForMedia(w, r)
	if sess == nil {
		return
	}
	name := path.Base(r.PathValue("name"))
	s.serveLogged(w, r, sess, filepath.Join(s.cfg.MediaDir, "page", "obj", name), "/v1/page/obj/"+name)
}

func (s *Server) handleMedia(w http.ResponseWriter, r *http.Request) {
	sess := s.sessionForMedia(w, r)
	if sess == nil {
		return
	}
	rel := path.Clean("/" + r.PathValue("file"))
	s.serveLogged(w, r, sess, filepath.Join(s.cfg.MediaDir, "hls", filepath.FromSlash(rel)), "/v1/media"+rel)
}
