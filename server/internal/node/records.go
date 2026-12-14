package node

import (
	"sort"

	"github.com/statelite/statelite/server/internal/protocol"
)

func (sess *Session) records(cfg Config, endReason string) (string, []any) {
	sess.mu.Lock()
	defer sess.mu.Unlock()
	out := make([]any, 0, 2+len(sess.conns)+len(sess.tcp)+len(sess.probes)+len(sess.udpProbes)+2+len(sess.phases)+len(sess.httpRecords)+len(sess.client)+len(sess.clientEvents))
	out = append(out, protocol.Header{
		Type: "header", Format: protocol.SpoolFormat, Protocol: protocol.Version,
		Sid: sess.sid, Nid: cfg.NodeID, NodeVersion: cfg.Version, CcAlgo: sess.ccAlgo,
		T0Wall: sess.t0Wall.Format("2006-01-02T15:04:05.000000000Z07:00"), Prm: sess.prm,
		Mode: sess.claims.Mode, Net: sess.claims.Net,
	})
	end := sess.now()
	for _, dc := range sess.conns {
		tClose := dc.tClose.Load()
		if tClose == 0 {
			tClose = end
		}
		cc := dc.cc
		if cc == "" {
			cc = sess.ccAlgo
		}
		out = append(out, protocol.ConnRecord{Type: "conn", C: dc.id, Role: dc.role, Stream: dc.stream, TOpen: dc.tOpen, TClose: tClose, Mss: dc.mss.Load(), Cc: cc})
	}
	sort.SliceStable(sess.tcp, func(i, j int) bool { return sess.tcp[i].T < sess.tcp[j].T })
	for _, r := range sess.tcp {
		out = append(out, r)
	}
	for _, r := range sess.probes {
		out = append(out, r)
	}
	for _, r := range sess.udpProbes {
		out = append(out, r)
	}
	if sess.udpStatus != nil {
		out = append(out, *sess.udpStatus)
	}
	if sess.udpReport != nil {
		out = append(out, *sess.udpReport)
	}
	for _, r := range sess.hops {
		out = append(out, r)
	}
	if sess.pathStatus != nil {
		out = append(out, *sess.pathStatus)
	}
	for _, r := range sess.phases {
		out = append(out, r)
	}
	for _, r := range sess.httpRecords {
		out = append(out, r)
	}
	for _, r := range sess.client {
		out = append(out, r)
	}
	for _, r := range sess.clientEvents {
		out = append(out, r)
	}
	out = append(out, protocol.EndRecord{Type: "end", Reason: endReason, T: end})
	return sess.sid, out
}
