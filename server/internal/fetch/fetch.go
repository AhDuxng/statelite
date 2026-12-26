package fetch

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"time"
)

const maxBody = 32 << 20

type Result struct {
	Body         []byte
	LastModified time.Time
	NotModified  bool
}

// Get sends If-Modified-Since when since is set; a 304 answer comes back as NotModified with no body.
func Get(ctx context.Context, client *http.Client, url, userAgent string, since time.Time) (*Result, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, fmt.Errorf("request %s: %w", url, err)
	}
	req.Header.Set("User-Agent", userAgent)
	if !since.IsZero() {
		req.Header.Set("If-Modified-Since", since.UTC().Format(http.TimeFormat))
	}
	resp, err := client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("get %s: %w", url, err)
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusNotModified {
		return &Result{NotModified: true}, nil
	}
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("get %s: status %d", url, resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxBody))
	if err != nil {
		return nil, fmt.Errorf("read %s: %w", url, err)
	}
	modified, _ := http.ParseTime(resp.Header.Get("Last-Modified"))
	return &Result{Body: body, LastModified: modified}, nil
}
