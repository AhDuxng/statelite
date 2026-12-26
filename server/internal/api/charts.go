package api

import (
	"errors"
	"fmt"
	"maps"
	"net/http"
	"slices"
	"sort"
	"time"

	"github.com/statelite/statelite/server/internal/aggregate"
	"github.com/statelite/statelite/server/internal/compute"
	"github.com/statelite/statelite/server/internal/protocol"
	"github.com/statelite/statelite/server/internal/stats"
	"github.com/statelite/statelite/server/internal/store"
)

const chartScopeMe = "me"

var chartMetrics = map[string]string{"dl": "dl_mbps", "ul": "ul_mbps", "rtt": "rtt_idle_ms", "rttDl": "rtt_dl_ms", "jitter": "jitter_ms"}

var chartProbePhase = map[string]string{"rtt": protocol.PhaseIdle, "rttDl": protocol.PhaseDownload}

type chartTest struct {
	At    string  `json:"at"`
	Value float64 `json:"value"`
}

type chartSlot struct {
	At string `json:"at"`
	aggregate.Spread
}

type chartHour struct {
	Hour int `json:"hour"`
	aggregate.Spread
}

type chartBox struct {
	Code     string  `json:"code"`
	NameVi   *string `json:"nameVi"`
	NameEn   *string `json:"nameEn"`
	NDevices int     `json:"nDevices"`
	aggregate.Spread
}

type chartReference struct {
	Code         string                  `json:"code"`
	NameVi       string                  `json:"nameVi"`
	NameEn       string                  `json:"nameEn"`
	Distribution *aggregate.Distribution `json:"distribution"`
}

type chartLastTest struct {
	ShareID      string                  `json:"shareId"`
	CreatedAt    string                  `json:"createdAt"`
	Distribution *aggregate.Distribution `json:"distribution"`
}

type chartsJSON struct {
	Scope        string                  `json:"scope"`
	NameVi       *string                 `json:"nameVi"`
	NameEn       *string                 `json:"nameEn"`
	Metric       string                  `json:"metric"`
	Period       string                  `json:"period"`
	MinTests     int                     `json:"minTests"`
	MinDevices   int                     `json:"minDevices"`
	NDevices     int                     `json:"nDevices"`
	NSessions    int                     `json:"nSessions"`
	NSessionsAll int                     `json:"nSessionsAll"`
	TestDataMb   *float64                `json:"testDataMb"`
	Distribution *aggregate.Distribution `json:"distribution"`
	Reference    *chartReference         `json:"reference"`
	TimelineUnit aggregate.SlotUnit      `json:"timelineUnit"`
	Timeline     []chartSlot             `json:"timeline"`
	Tests        []chartTest             `json:"tests"`
	Hours        []chartHour             `json:"hours"`
	Boxes        []chartBox              `json:"boxes"`
	LastTest     *chartLastTest          `json:"lastTest"`
}

type chartArea struct {
	Code      string `json:"code"`
	NameVi    string `json:"nameVi"`
	NameEn    string `json:"nameEn"`
	NDevices  int    `json:"nDevices"`
	NSessions int    `json:"nSessions"`
}

func (s *Server) allowCharts(w http.ResponseWriter, r *http.Request) bool {
	ip, ok := s.clientIP(r)
	if !ok {
		s.writeError(w, r, http.StatusBadRequest, "invalid_request", "cannot determine client address")
		return false
	}
	if allowed, retry := s.chartsIP.Allow(rateKey(ip), time.Now()); !allowed {
		s.rateLimited(w, r, retry)
		return false
	}
	return true
}

func (s *Server) areaNames(r *http.Request) (provinces, countries map[string][2]string, err error) {
	ctx, cancel := dbCtx(r)
	defer cancel()
	if provinces, err = s.store.Provinces(ctx); err != nil {
		return nil, nil, fmt.Errorf("provinces: %w", err)
	}
	if countries, err = s.store.Countries(ctx); err != nil {
		return nil, nil, fmt.Errorf("countries: %w", err)
	}
	return provinces, countries, nil
}

func (s *Server) handleChartAreas(w http.ResponseWriter, r *http.Request) {
	if !s.allowCharts(w, r) {
		return
	}
	provinces, countries, err := s.areaNames(r)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	rows, err := s.statRows(r)
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	byScope := aggregate.RowsByScope(rows)
	list := func(names map[string][2]string, keep func(code string) bool) []chartArea {
		out := []chartArea{}
		for code, n := range names {
			if keep(code) {
				out = append(out, chartArea{Code: code, NameVi: n[0], NameEn: n[1], NDevices: aggregate.DeviceCount(byScope[code]), NSessions: len(byScope[code])})
			}
		}
		sort.Slice(out, func(i, j int) bool { return out[i].Code < out[j].Code })
		return out
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"provinces": list(provinces, func(string) bool { return true }),
		"countries": list(countries, func(code string) bool { return code == aggregate.CountryVN || len(byScope[code]) > 0 }),
	})
}

type chartQuery struct {
	scope     string
	metricKey string
	metric    aggregate.Metric
	since     *time.Time
	provinces map[string][2]string
	countries map[string][2]string
	everyone  []store.StatRow
}

func (s *Server) handleCharts(w http.ResponseWriter, r *http.Request) {
	if !s.allowCharts(w, r) {
		return
	}
	params := r.URL.Query()
	period := params.Get("period")
	since, okPeriod := periodSince(period, time.Now())
	metric, okMetric := aggregate.MetricByName(chartMetrics[params.Get("metric")])
	if !okPeriod || !okMetric {
		s.writeError(w, r, http.StatusBadRequest, "invalid_request", "metric must be dl|ul|rtt|rttDl|jitter, period 7d|30d|all")
		return
	}
	if period == "" {
		period = "all"
	}
	q := chartQuery{scope: params.Get("scope"), metricKey: params.Get("metric"), metric: metric, since: since}
	var err error
	if q.provinces, q.countries, err = s.areaNames(r); err != nil {
		s.internalError(w, r, err)
		return
	}
	if _, known := q.areaName(q.scope); !known && q.scope != chartScopeMe {
		s.writeError(w, r, http.StatusBadRequest, "invalid_request", "unknown scope")
		return
	}
	if q.everyone, err = s.statRows(r); err != nil {
		s.internalError(w, r, err)
		return
	}
	var out *chartsJSON
	if q.scope == chartScopeMe {
		out, err = s.ownCharts(r, q)
	} else {
		out = s.areaCharts(q)
	}
	if err != nil {
		s.internalError(w, r, err)
		return
	}
	out.Period = period
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) ownCharts(r *http.Request, q chartQuery) (*chartsJSON, error) {
	own, err := s.ownStatRows(r)
	if err != nil {
		return nil, fmt.Errorf("own tests: %w", err)
	}
	out, rows := s.newCharts(q, own)
	for _, row := range rows {
		out.Tests = append(out.Tests, chartTest{At: row.CreatedAt.UTC().Format(time.RFC3339), Value: *q.metric.Value(row)})
	}
	out.addBox(chartScopeMe, nil, rows, q.metric)
	province, country := aggregate.HomeScopes(rows)
	out.addAreaBoxes(q, province, country)
	out.setReference(q, country)
	measured := aggregate.RowsWith(own, q.metric)
	if _, probed := chartProbePhase[q.metricKey]; probed && len(measured) > 0 {
		if out.LastTest, err = s.lastTest(r, measured[len(measured)-1], q.metricKey); err != nil {
			return nil, err
		}
	}
	return out, nil
}

func (s *Server) areaCharts(q chartQuery) *chartsJSON {
	out, rows := s.newCharts(q, aggregate.RowsByScope(q.everyone)[q.scope])
	name, _ := q.areaName(q.scope)
	out.NameVi, out.NameEn = &name[0], &name[1]
	out.TimelineUnit = aggregate.SlotUnitFor(rows, s.location)
	slot := func(row store.StatRow) string {
		return out.TimelineUnit.Start(row.CreatedAt.In(s.location)).Format(time.DateOnly)
	}
	for _, group := range aggregate.GroupBy(rows, slot) {
		out.Timeline = append(out.Timeline, chartSlot{At: group.Key, Spread: aggregate.SpreadOf(group.Rows, q.metric)})
	}
	if !aggregate.IsProvince(q.scope) {
		out.addAreaBoxes(q, q.scope)
		return out
	}
	out.addAreaBoxes(q, aggregate.CountryVN)
	out.addAreaBoxes(q, slices.Sorted(maps.Keys(q.provinces))...)
	out.setReference(q, aggregate.CountryVN)
	return out
}

// newCharts fills what an area and a device have in common and returns the rows of the chosen metric and period.
func (s *Server) newCharts(q chartQuery, all []store.StatRow) (*chartsJSON, []store.StatRow) {
	measured := aggregate.RowsWith(all, q.metric)
	rows := aggregate.RowsSince(measured, q.since)
	out := &chartsJSON{
		Scope: q.scope, Metric: q.metricKey, MinTests: aggregate.MinChartTests, MinDevices: aggregate.MinCIDevices,
		NDevices: aggregate.DeviceCount(rows), NSessions: len(rows), NSessionsAll: len(measured), TestDataMb: testDataMb(all, q.everyone),
		TimelineUnit: aggregate.SlotDay, Timeline: []chartSlot{}, Tests: []chartTest{}, Hours: []chartHour{}, Boxes: []chartBox{},
	}
	for _, group := range aggregate.GroupBy(rows, func(row store.StatRow) int { return row.CreatedAt.In(s.location).Hour() }) {
		out.Hours = append(out.Hours, chartHour{Hour: group.Key, Spread: aggregate.SpreadOf(group.Rows, q.metric)})
	}
	out.Distribution = aggregate.Distribute(aggregate.SampleOf(rows, q.metric))
	return out, rows
}

func (q chartQuery) areaName(code string) ([2]string, bool) {
	if n, ok := q.provinces[code]; ok {
		return n, true
	}
	n, ok := q.countries[code]
	return n, ok
}

// measuredByScope is everyone's tests with the chosen metric in the chosen period, by province and by country.
func (q chartQuery) measuredByScope() map[string][]store.StatRow {
	return aggregate.RowsByScope(aggregate.RowsWith(aggregate.RowsSince(q.everyone, q.since), q.metric))
}

func (c *chartsJSON) setReference(q chartQuery, country string) {
	name, ok := q.areaName(country)
	if d := aggregate.Distribute(aggregate.SampleOf(q.measuredByScope()[country], q.metric)); ok && d != nil {
		c.Reference = &chartReference{Code: country, NameVi: name[0], NameEn: name[1], Distribution: d}
	}
}

func (c *chartsJSON) addAreaBoxes(q chartQuery, codes ...string) {
	byScope := q.measuredByScope()
	for _, code := range codes {
		if name, ok := q.areaName(code); ok {
			c.addBox(code, &name, byScope[code], q.metric)
		}
	}
}

func (c *chartsJSON) addBox(code string, name *[2]string, rows []store.StatRow, metric aggregate.Metric) {
	if len(rows) == 0 {
		return
	}
	box := chartBox{Code: code, NDevices: aggregate.DeviceCount(rows), Spread: aggregate.SpreadOf(rows, metric)}
	if name != nil {
		box.NameVi, box.NameEn = &name[0], &name[1]
	}
	c.Boxes = append(c.Boxes, box)
}

func (s *Server) ownStatRows(r *http.Request) ([]store.StatRow, error) {
	deviceID, ok := s.currentDevice(r)
	if !ok {
		return nil, nil
	}
	ctx, cancel := dbCtx(r)
	defer cancel()
	return s.store.DeviceStatRows(ctx, deviceID)
}

// testDataMb tells how much data one more test will use: the median of the caller's tests, or of everyone's before the first.
func testDataMb(own, everyone []store.StatRow) *float64 {
	for _, rows := range [][]store.StatRow{own, everyone} {
		var used []float64
		for _, r := range rows {
			if r.DataUsedMb != nil {
				used = append(used, *r.DataUsedMb)
			}
		}
		if len(used) > 0 {
			m := stats.Median(used)
			return &m
		}
	}
	return nil
}

// lastTest returns nil when the raw data is gone or the browser could not run the UDP probes.
func (s *Server) lastTest(r *http.Request, row store.StatRow, metricKey string) (*chartLastTest, error) {
	byMetric, err := s.probes.get(row.SessionID, func() (map[string]*aggregate.Distribution, error) { return s.probeDistributions(r, row.SessionID) })
	if err != nil {
		return nil, fmt.Errorf("probes of %s: %w", row.SessionID, err)
	}
	d := byMetric[metricKey]
	if d == nil {
		return nil, nil
	}
	return &chartLastTest{ShareID: row.ShareID, CreatedAt: row.CreatedAt.UTC().Format(time.RFC3339), Distribution: d}, nil
}

func (s *Server) probeDistributions(r *http.Request, sessionID string) (map[string]*aggregate.Distribution, error) {
	ctx, cancel := dbCtx(r)
	defer cancel()
	out := map[string]*aggregate.Distribution{}
	blob, err := s.store.RawBlob(ctx, sessionID)
	if errors.Is(err, store.ErrNotFound) {
		return out, nil
	}
	if err != nil {
		return nil, err
	}
	sp, err := protocol.DecodeSpool(blob)
	if err != nil {
		return nil, err
	}
	for metricKey, phase := range chartProbePhase {
		out[metricKey] = aggregate.Distribute(stats.NewSample([][]float64{compute.UDPRtts(sp, phase)}))
	}
	return out, nil
}
