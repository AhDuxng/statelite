package store

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"github.com/statelite/statelite/server/internal/compute"
)

func (s *Store) SaveResult(ctx context.Context, sid string, r compute.Result) error {
	series, err := json.Marshal(r.Series)
	if err != nil {
		return fmt.Errorf("marshal series: %w", err)
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx) //nolint:errcheck
	_, err = tx.Exec(ctx, `
		INSERT INTO session_result (session_id, calc_version, cc_algo, is_full_test, flags,
			dl_mbps_mean, dl_mbps_steady, dl_mbps_p10, dl_mbps_p90, ul_mbps_mean, ul_mbps_steady, ul_mbps_p10, ul_mbps_p90,
			rtt_idle_min, rtt_idle_p50, rtt_idle_p95, rtt_dl_p50, rtt_dl_p95, rtt_dl_mean, rtt_ul_p50, rtt_ul_p95, rtt_ul_mean,
			buffer_delay_pct_dl, buffer_delay_pct_ul, jitter_ms, pdv_ms, probe_loss_pct, tcp_efficiency_pct_dl,
			dl_streams_used, ul_streams_used, browse_ms_median, stream_startup_ms, stream_stalls, stream_stall_ms,
			stream_max_level, stream_native_hls, data_used_mb, series,
			loss_idle_pct, loss_dl_pct, loss_ul_pct, loss_down_pct, loss_up_pct, pop_rtt_ms, access_rtt_ms,
			dl_limit_network_pct, dl_limit_receiver_pct, dl_limit_sender_pct, rtt_idle_mean, computed_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34,$35,$36,$37,$38,$39,$40,$41,$42,$43,$44,$45,$46,$47,$48,$49, now())
		ON CONFLICT (session_id) DO UPDATE SET calc_version = EXCLUDED.calc_version, cc_algo = EXCLUDED.cc_algo,
			is_full_test = EXCLUDED.is_full_test, flags = EXCLUDED.flags,
			dl_mbps_mean = EXCLUDED.dl_mbps_mean, dl_mbps_steady = EXCLUDED.dl_mbps_steady, dl_mbps_p10 = EXCLUDED.dl_mbps_p10, dl_mbps_p90 = EXCLUDED.dl_mbps_p90,
			ul_mbps_mean = EXCLUDED.ul_mbps_mean, ul_mbps_steady = EXCLUDED.ul_mbps_steady, ul_mbps_p10 = EXCLUDED.ul_mbps_p10, ul_mbps_p90 = EXCLUDED.ul_mbps_p90,
			rtt_idle_min = EXCLUDED.rtt_idle_min, rtt_idle_p50 = EXCLUDED.rtt_idle_p50, rtt_idle_p95 = EXCLUDED.rtt_idle_p95,
			rtt_dl_p50 = EXCLUDED.rtt_dl_p50, rtt_dl_p95 = EXCLUDED.rtt_dl_p95, rtt_dl_mean = EXCLUDED.rtt_dl_mean,
			rtt_ul_p50 = EXCLUDED.rtt_ul_p50, rtt_ul_p95 = EXCLUDED.rtt_ul_p95, rtt_ul_mean = EXCLUDED.rtt_ul_mean,
			buffer_delay_pct_dl = EXCLUDED.buffer_delay_pct_dl, buffer_delay_pct_ul = EXCLUDED.buffer_delay_pct_ul,
			jitter_ms = EXCLUDED.jitter_ms, pdv_ms = EXCLUDED.pdv_ms, probe_loss_pct = EXCLUDED.probe_loss_pct,
			tcp_efficiency_pct_dl = EXCLUDED.tcp_efficiency_pct_dl, dl_streams_used = EXCLUDED.dl_streams_used,
			ul_streams_used = EXCLUDED.ul_streams_used, browse_ms_median = EXCLUDED.browse_ms_median,
			stream_startup_ms = EXCLUDED.stream_startup_ms, stream_stalls = EXCLUDED.stream_stalls,
			stream_stall_ms = EXCLUDED.stream_stall_ms, stream_max_level = EXCLUDED.stream_max_level,
			stream_native_hls = EXCLUDED.stream_native_hls, data_used_mb = EXCLUDED.data_used_mb,
			series = EXCLUDED.series, loss_idle_pct = EXCLUDED.loss_idle_pct, loss_dl_pct = EXCLUDED.loss_dl_pct,
			loss_ul_pct = EXCLUDED.loss_ul_pct, loss_down_pct = EXCLUDED.loss_down_pct, loss_up_pct = EXCLUDED.loss_up_pct,
			pop_rtt_ms = EXCLUDED.pop_rtt_ms, access_rtt_ms = EXCLUDED.access_rtt_ms,
			dl_limit_network_pct = EXCLUDED.dl_limit_network_pct, dl_limit_receiver_pct = EXCLUDED.dl_limit_receiver_pct,
			dl_limit_sender_pct = EXCLUDED.dl_limit_sender_pct, rtt_idle_mean = EXCLUDED.rtt_idle_mean, computed_at = now()`,
		sid, r.CalcVersion, r.CcAlgo, r.IsFullTest, r.Flags,
		r.DlMbpsMean, r.DlMbpsSteady, r.DlMbpsP10, r.DlMbpsP90, r.UlMbpsMean, r.UlMbpsSteady, r.UlMbpsP10, r.UlMbpsP90,
		r.RttIdleMin, r.RttIdleP50, r.RttIdleP95, r.RttDlP50, r.RttDlP95, r.RttDlMean, r.RttUlP50, r.RttUlP95, r.RttUlMean,
		r.BufferDelayPctDl, r.BufferDelayPctUl, r.JitterMs, r.PdvMs, r.ProbeLossPct, r.TCPEfficiencyPctDl,
		r.DlStreamsUsed, r.UlStreamsUsed, r.BrowseMsMedian, r.StreamStartupMs, r.StreamStalls, r.StreamStallMs,
		r.StreamMaxLevel, r.StreamNativeHls, r.DataUsedMb, series,
		r.LossIdlePct, r.LossDlPct, r.LossUlPct, r.LossDownPct, r.LossUpPct, r.PopRttMs, r.AccessRttMs,
		r.DlLimitNetworkPct, r.DlLimitReceiverPct, r.DlLimitSenderPct, r.RttIdleMean)
	if err != nil {
		return fmt.Errorf("insert result: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE session SET status = 'computed', computed_at = now() WHERE id = $1 AND status <> 'deleted'`, sid); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func (s *Store) ExpireIssued(ctx context.Context, olderThan time.Duration) (int64, error) {
	tag, err := s.pool.Exec(ctx, `UPDATE session SET status = 'expired' WHERE status = 'issued' AND created_at < now() - $1::interval`, olderThan.String())
	if err != nil {
		return 0, err
	}
	return tag.RowsAffected(), nil
}

func (s *Store) PurgeDead(ctx context.Context, olderThan time.Duration) (int64, error) {
	tag, err := s.pool.Exec(ctx, `DELETE FROM session WHERE status IN ('expired', 'deleted') AND coalesce(deleted_at, created_at) < now() - $1::interval`, olderThan.String())
	if err != nil {
		return 0, err
	}
	if _, err := s.pool.Exec(ctx, `DELETE FROM device d WHERE d.deleted_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM session s WHERE s.device_id = d.id)`); err != nil {
		return 0, err
	}
	return tag.RowsAffected(), nil
}

func (s *Store) SessionIDsForRecompute(ctx context.Context, calcVersion int) ([]string, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT s.id FROM session s JOIN session_raw r ON r.session_id = s.id
		LEFT JOIN session_result sr ON sr.session_id = s.id
		WHERE s.status IN ('uploaded', 'computed') AND (sr.calc_version IS NULL OR sr.calc_version < $1)`, calcVersion)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var ids []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}
