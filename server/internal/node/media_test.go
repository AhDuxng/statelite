package node

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestServeFileIndexHTMLWithoutRedirect(t *testing.T) {
	dir := t.TempDir()
	file := filepath.Join(dir, "index.html")
	if err := os.WriteFile(file, []byte("<html></html>"), 0o644); err != nil {
		t.Fatal(err)
	}
	rec := httptest.NewRecorder()
	serveFile(rec, httptest.NewRequest(http.MethodGet, "/v1/page/tok/obj/index.html?r=0-abc", nil), file)
	if rec.Code != http.StatusOK || rec.Body.String() != "<html></html>" {
		t.Fatalf("status %d body %q", rec.Code, rec.Body.String())
	}
	if got := rec.Header().Get("Content-Type"); got != "text/html; charset=utf-8" {
		t.Fatalf("content type %q", got)
	}
}

func TestServeFileMissingAndDirectory(t *testing.T) {
	dir := t.TempDir()
	for _, file := range []string{filepath.Join(dir, "missing.css"), dir} {
		rec := httptest.NewRecorder()
		serveFile(rec, httptest.NewRequest(http.MethodGet, "/x", nil), file)
		if rec.Code != http.StatusNotFound {
			t.Fatalf("%s: status %d", file, rec.Code)
		}
	}
}
