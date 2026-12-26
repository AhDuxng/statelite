package store

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
)

type SessionView struct {
	ID              string
	DeviceID        string
	ShareID         string
	Status          string
	CreatedAt       time.Time
	NodeID          string
	NodeName        string
	NodeCity        *string
	Mode            string
	NetLabel        string
	ProvinceCode    *string
	ProvinceNameVi  *string
	ProvinceNameEn  *string
	CountryCode     *string
	GeofeedCountry  *string
	Lat             *float64
	Lon             *float64
	LocAccuracyM    *float64
	LocSource       *string
	ConnectionType  *string
	PurchaseChannel *string
	Client          json.RawMessage
	EngineVersion   string
	HidePoint       bool
	Pop             *string
	ThreadID        *int64
	Result          *ResultRow
}

type ResultRow struct {
	CalcVersion        int
	CcAlgo             *string
	IsFullTest         bool
	Flags              []string
	DlMbpsMean         *float64
	DlMbpsSteady       *float64
	DlMbpsP10          *float64
	DlMbpsP90          *float64
	UlMbpsMean         *float64
	UlMbpsSteady       *float64
	UlMbpsP10          *float64
	UlMbpsP90          *float64
	RttIdleMin         *float64
	RttIdleMean        *float64
	RttIdleP50         *float64
	RttIdleP95         *float64
	RttDlP50           *float64
	RttDlP95           *float64
	RttDlMean          *float64
	RttUlP50           *float64
	RttUlP95           *float64
	RttUlMean          *float64
	BufferDelayPctDl   *float64
	BufferDelayPctUl   *float64
	JitterMs           *float64
	PdvMs              *float64
	ProbeLossPct       *float64
	LossIdlePct        *float64
	LossDlPct          *float64
	LossUlPct          *float64
	LossDownPct        *float64
	LossUpPct          *float64
	PopRttMs           *float64
	AccessRttMs        *float64
	TCPEfficiencyPctDl *float64
	DlLimitNetworkPct  *float64
	DlLimitReceiverPct *float64
	DlLimitSenderPct   *float64
	DlStreamsUsed      *int
	UlStreamsUsed      *int
	BrowseMsMedian     *float64
	StreamStartupMs    *float64
	StreamStalls       *int
	StreamStallMs      *float64
	StreamMaxLevel     *string
	StreamNativeHls    *bool
	DataUsedMb         *float64
	Series             json.RawMessage
}

const resultColumns = `r.calc_version, r.cc_algo, r.is_full_test, r.flags,
	r.dl_mbps_mean, r.dl_mbps_steady, r.dl_mbps_p10, r.dl_mbps_p90,
	r.ul_mbps_mean, r.ul_mbps_steady, r.ul_mbps_p10, r.ul_mbps_p90,
	r.rtt_idle_min, r.rtt_idle_p50, r.rtt_idle_p95, r.rtt_dl_p50, r.rtt_dl_p95, r.rtt_dl_mean,
	r.rtt_ul_p50, r.rtt_ul_p95, r.rtt_ul_mean, r.buffer_delay_pct_dl, r.buffer_delay_pct_ul,
	r.jitter_ms, r.pdv_ms, r.probe_loss_pct, r.tcp_efficiency_pct_dl, r.dl_streams_used, r.ul_streams_used,
	r.browse_ms_median, r.stream_startup_ms, r.stream_stalls, r.stream_stall_ms, r.stream_max_level,
	r.stream_native_hls, r.data_used_mb,
	r.loss_idle_pct, r.loss_dl_pct, r.loss_ul_pct, r.loss_down_pct, r.loss_up_pct, r.pop_rtt_ms, r.access_rtt_ms,
	r.dl_limit_network_pct, r.dl_limit_receiver_pct, r.dl_limit_sender_pct, r.rtt_idle_mean`

func (r *ResultRow) scanTargets() []any {
	return []any{&r.CalcVersion, &r.CcAlgo, &r.IsFullTest, &r.Flags,
		&r.DlMbpsMean, &r.DlMbpsSteady, &r.DlMbpsP10, &r.DlMbpsP90,
		&r.UlMbpsMean, &r.UlMbpsSteady, &r.UlMbpsP10, &r.UlMbpsP90,
		&r.RttIdleMin, &r.RttIdleP50, &r.RttIdleP95, &r.RttDlP50, &r.RttDlP95, &r.RttDlMean,
		&r.RttUlP50, &r.RttUlP95, &r.RttUlMean, &r.BufferDelayPctDl, &r.BufferDelayPctUl,
		&r.JitterMs, &r.PdvMs, &r.ProbeLossPct, &r.TCPEfficiencyPctDl, &r.DlStreamsUsed, &r.UlStreamsUsed,
		&r.BrowseMsMedian, &r.StreamStartupMs, &r.StreamStalls, &r.StreamStallMs, &r.StreamMaxLevel,
		&r.StreamNativeHls, &r.DataUsedMb,
		&r.LossIdlePct, &r.LossDlPct, &r.LossUlPct, &r.LossDownPct, &r.LossUpPct, &r.PopRttMs, &r.AccessRttMs,
		&r.DlLimitNetworkPct, &r.DlLimitReceiverPct, &r.DlLimitSenderPct, &r.RttIdleMean}
}

const viewQuery = `
	SELECT s.id, s.device_id, s.share_id, s.status::text, s.created_at, s.node_id, n.name, n.city, s.mode, s.net_label::text,
		s.province_code, p.name_vi, p.name_en, s.country_code, s.geofeed_country,
		ST_Y(s.location::geometry), ST_X(s.location::geometry), s.loc_accuracy_m, s.loc_source::text,
		s.connection_type, s.purchase_channel, s.client, s.engine_version, s.hide_point, s.pop,
		(SELECT t.id FROM thread t WHERE t.session_id = s.id AND t.hidden_at IS NULL),
		r.session_id IS NOT NULL, ` + resultColumns + `, coalesce(r.series, 'null'::jsonb)
	FROM session s
	JOIN node n ON n.id = s.node_id
	LEFT JOIN province p ON p.code = s.province_code
	LEFT JOIN session_result r ON r.session_id = s.id`

func scanView(row pgx.Row, withSeries bool) (*SessionView, error) {
	v := &SessionView{}
	var hasResult bool
	var series json.RawMessage
	res := &ResultRow{}
	targets := []any{&v.ID, &v.DeviceID, &v.ShareID, &v.Status, &v.CreatedAt, &v.NodeID, &v.NodeName, &v.NodeCity, &v.Mode, &v.NetLabel,
		&v.ProvinceCode, &v.ProvinceNameVi, &v.ProvinceNameEn, &v.CountryCode, &v.GeofeedCountry,
		&v.Lat, &v.Lon, &v.LocAccuracyM, &v.LocSource, &v.ConnectionType, &v.PurchaseChannel, &v.Client, &v.EngineVersion, &v.HidePoint, &v.Pop,
		&v.ThreadID, &hasResult}
	nullRes := nullableResult{}
	targets = append(targets, nullRes.targets()...)
	targets = append(targets, &series)
	if err := row.Scan(targets...); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, err
	}
	if hasResult {
		nullRes.into(res)
		if withSeries {
			res.Series = series
		}
		v.Result = res
	}
	return v, nil
}

type nullableResult struct {
	calcVersion *int
	isFullTest  *bool
	flags       []string
	r           ResultRow
}

func (n *nullableResult) targets() []any {
	t := n.r.scanTargets()
	t[0] = &n.calcVersion
	t[2] = &n.isFullTest
	t[3] = &n.flags
	return t
}

func (n *nullableResult) into(r *ResultRow) {
	*r = n.r
	if n.calcVersion != nil {
		r.CalcVersion = *n.calcVersion
	}
	if n.isFullTest != nil {
		r.IsFullTest = *n.isFullTest
	}
	r.Flags = n.flags
	if r.Flags == nil {
		r.Flags = []string{}
	}
}

func (s *Store) GetSession(ctx context.Context, id string) (*SessionView, error) {
	return scanView(s.pool.QueryRow(ctx, viewQuery+` WHERE s.id = $1 AND s.status <> 'deleted'`, id), true)
}

func (s *Store) GetSessionByShare(ctx context.Context, shareID string) (*SessionView, error) {
	return scanView(s.pool.QueryRow(ctx, viewQuery+` WHERE s.share_id = $1 AND s.status <> 'deleted'`, shareID), true)
}
