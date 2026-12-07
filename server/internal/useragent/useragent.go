package useragent

import (
	"regexp"
	"strings"
)

type Info struct {
	Browser string `json:"browser"`
	Major   string `json:"browserMajor"`
	OS      string `json:"os"`
}

var browsers = []struct {
	name string
	re   *regexp.Regexp
}{
	{"Edge", regexp.MustCompile(`Edg(?:e|A|iOS)?/(\d+)`)},
	{"Opera", regexp.MustCompile(`OPR/(\d+)`)},
	{"Samsung Internet", regexp.MustCompile(`SamsungBrowser/(\d+)`)},
	{"Cốc Cốc", regexp.MustCompile(`coc_coc_browser/(\d+)`)},
	{"Firefox", regexp.MustCompile(`(?:Firefox|FxiOS)/(\d+)`)},
	{"Chrome", regexp.MustCompile(`(?:Chrome|CriOS)/(\d+)`)},
	{"Safari", regexp.MustCompile(`Version/(\d+).*Safari/`)},
}

// Parse reduces a User-Agent to browser, major version and OS before anything is stored
// (docs/07 §3: the full User-Agent is never persisted).
func Parse(ua string) Info {
	info := Info{OS: parseOS(ua)}
	for _, b := range browsers {
		if m := b.re.FindStringSubmatch(ua); m != nil {
			info.Browser, info.Major = b.name, m[1]
			return info
		}
	}
	return info
}

func parseOS(ua string) string {
	switch {
	case strings.Contains(ua, "Android"):
		return "Android"
	case strings.Contains(ua, "iPhone"), strings.Contains(ua, "iPad"):
		return "iOS"
	case strings.Contains(ua, "Windows"):
		return "Windows"
	case strings.Contains(ua, "Mac OS X"), strings.Contains(ua, "Macintosh"):
		return "macOS"
	case strings.Contains(ua, "CrOS"):
		return "ChromeOS"
	case strings.Contains(ua, "Linux"):
		return "Linux"
	}
	return ""
}
